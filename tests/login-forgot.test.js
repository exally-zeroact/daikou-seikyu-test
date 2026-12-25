// @vitest-environment jsdom
// ============================================================
// ★パスワードを忘れた人の「その先」★ 2026-08-23
//
//   ★見つけた事（実測）★
//     この画面には「パスワードを忘れた」は在り、メールも送れていた。
//     ★ところが 戻ってきた人に「新しいパスワードを決める」画面が無かった★
//     （updateUser の呼び出しが repo 全体で 0件）。
//     Supabase のリンクを押すと その場では入れる（セッションが張られる）が、
//     ★パスワードは分からないまま★＝別の端末・別のブラウザで また詰まる。
//     2026-08-22 に独自SMTPを入れて ★メールが本当に届くようになった★ので、
//     今日から実際に人が押す＝行き止まりが表に出る。
//
//   ★入れた物★
//     ・送ったら「送りました」の札（★その住所が登録されているかは言わない★＝当てられてしまう）
//     ・戻ってきた人には「新しいパスワードを決める」札 → updateUser → そのまま入れる
//     ・戻ってきた人の見分け方を ★3通り★（目印 pwreset=1 ／ type=recovery ／ 合図 PASSWORD_RECOVERY）
//       1通りだけだと Supabase の付け方が変わった日に ★黙って行き止まり★ になる
//     ・戻り先に ★自分の目印★ を付ける。★倉庫の「戻ってよい一覧」に入っている事が前提★
//
//   ★見た目は この repo のまま★（theme / brand / logo は1文字も変えない）
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "exally-login.js"), "utf8");

function load() {
  const fake = {};
  new Function("window", SRC + "\nreturn window.ExallyLogin;")(fake);
  return fake.ExallyLogin;
}

// 本物の形のリンク（# に その人の券）。PWRESET-HITO 2026-12-25：札を出すのは 券が在る時だけ
const ken = (sub) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return (
    b({ alg: "HS256" }) + "." + b({ sub, exp: Math.floor(Date.now() / 1000) + 3600 }) + ".c2ln"
  );
};
const LINK_KEN = ken("hito-a");
const LINK_URL = "/daikou-seikyu.html?pwreset=1#access_token=" + LINK_KEN + "&type=recovery";
// 決め直しの送り先（fetch の PUT）を数える。hito＝今の控えの人（null＝誰も居ない）
function okuri(sb, status, body, hito) {
  const puts = [];
  sb.supabaseUrl = "https://souko.invalid";
  sb.supabaseKey = "kagi";
  sb.auth.getSession = () => Promise.resolve({ data: { session: hito ? { user: hito } : null } });
  vi.stubGlobal("fetch", (u, o) => {
    puts.push({
      u,
      ken: o.headers.Authorization,
      pw: JSON.parse(o.body).password,
      method: o.method,
    });
    return Promise.resolve({ status, json: () => Promise.resolve(body || {}) });
  });
  return puts;
}
// 決め直しの札を開いて newpass1 で決める（二度押し）。返り＝入った人・送った物
async function kimeru(sb, puts) {
  setUrl(LINK_URL);
  const r = { hito: "まだ", puts };
  mountWith({ app: "代行請求" }, sb, (u) => {
    r.hito = u;
  });
  $("loginNew").value = "newpass1";
  $("btnSetPass").onclick();
  $("btnSetPass").onclick();
  await new Promise((z) => setTimeout(z, 20));
  return r;
}
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

// 倉庫の代わり。呼ばれた回数と 渡された中身を控える。
function makeSb(opt) {
  const o = opt || {};
  const calls = { reset: 0, update: 0, resetArgs: null, updateArgs: null, onAuth: null };
  const auth = {
    signInWithPassword: () => Promise.resolve(o.signIn || { data: { user: { email: "a@b.com" } } }),
    signUp: () =>
      Promise.resolve(o.signUp || { data: { user: {}, session: { access_token: "t" } } }),
    updateUser: (a) => {
      calls.update++;
      calls.updateArgs = a;
      return Promise.resolve(o.update || { data: { user: { email: "a@b.com" } } });
    },
    onAuthStateChange: (cb) => {
      calls.onAuth = cb;
      return { data: { subscription: { unsubscribe() {} } } };
    },
  };
  if (!o.noReset) {
    auth.resetPasswordForEmail = (email, a) => {
      calls.reset++;
      calls.resetArgs = [email, a];
      return Promise.resolve(o.reset || {});
    };
  }
  return { calls, auth };
}

function mountWith(opts, sb, onLogin) {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  const L = load();
  const api = L.mount(Object.assign({ sb, onLogin: onLogin || function () {} }, opts));
  return { api, ov: document.getElementById("loginOv") };
}
const $ = (id) => document.getElementById(id);
const clickAsync = (id) => Promise.resolve($(id).onclick());

// jsdom の URL を差し替える（メールから戻ってきた状態を作る）
function setUrl(href) {
  window.history.replaceState(null, "", href);
}

describe("★パスワードを忘れた（送るところまで）★", () => {
  beforeEach(() => {
    setUrl("/daikou-seikyu.html");
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("倉庫が再設定を持たない版では ★ボタンを見せない★（出来ない物のボタンを出さない）", () => {
    mountWith({ app: "代行請求" }, makeSb({ noReset: true }));
    expect($("btnForgot"), "出来ないのにボタンが在る").toBeNull();
    expect($("btnLogin")).not.toBeNull();
  });

  it("持っている版では ボタンが出る", () => {
    mountWith({ app: "代行請求" }, makeSb({}));
    expect($("btnForgot")).not.toBeNull();
    expect($("btnForgot").textContent).toBe("パスワードを忘れた");
  });

  it("メール未入力で押したら ★1通も送らない★・言葉で返す", async () => {
    const sb = makeSb({});
    mountWith({ app: "代行請求" }, sb);
    $("loginEmail").value = "   ";
    await clickAsync("btnForgot");
    expect(sb.calls.reset, "★空のまま送っている★").toBe(0);
    expect($("loginErr").textContent).toContain("メールアドレスを入れて");
  });

  it("送ったら「送りました」の札／★登録されているかは言わない★", async () => {
    const sb = makeSb({});
    const { ov } = mountWith({ app: "代行請求" }, sb);
    $("loginEmail").value = "z@b.com";
    await clickAsync("btnForgot");
    expect(sb.calls.reset).toBe(1);
    expect($("loginResetSent"), "★送りましたの札が出ない★").not.toBeNull();
    expect(ov.textContent).toContain("z@b.com");
    expect(ov.textContent, "★住所が有るか無いかを言っている＝当てられてしまう★").not.toMatch(
      /登録されて|見つかりません|ありません/
    );
  });

  it("戻り先に ★自分の目印 pwreset=1★ が付いている／★自分のページに戻す★", async () => {
    const sb = makeSb({});
    mountWith({ app: "代行請求" }, sb);
    $("loginEmail").value = "z@b.com";
    await clickAsync("btnForgot");
    const [email, arg] = sb.calls.resetArgs;
    expect(email).toBe("z@b.com");
    expect(arg && typeof arg.redirectTo).toBe("string");
    expect(arg.redirectTo, "★目印が無いと 戻ってきた人を見分けられない★").toMatch(/\?pwreset=1$/);
    expect(arg.redirectTo, "★他アプリへ飛ばしていないか★").toContain("/daikou-seikyu.html");
  });

  it("送信が失敗したら 札を出さず 言葉で返す", async () => {
    const sb = makeSb({ reset: { error: { message: "Failed to fetch" } } });
    mountWith({ app: "代行請求" }, sb);
    $("loginEmail").value = "z@b.com";
    await clickAsync("btnForgot");
    expect($("loginResetSent")).toBeNull();
    expect($("loginErr").textContent).toContain("つながりません");
  });

  it("「送りました」から戻るで ログイン画面に復帰する", async () => {
    mountWith({ app: "代行請求" }, makeSb({}));
    $("loginEmail").value = "z@b.com";
    await clickAsync("btnForgot");
    $("btnBackLogin").onclick();
    expect($("btnLogin")).not.toBeNull();
    expect($("btnSignup")).not.toBeNull();
    expect($("loginResetSent")).toBeNull();
  });
});

describe("★戻ってきた人の「その先」（これが無かった）★", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  for (const [name, href] of [
    ["自分の目印 ?pwreset=1 と券", LINK_URL],
    ["Supabase の #type=recovery", "/daikou-seikyu.html#type=recovery&access_token=" + LINK_KEN],
  ]) {
    it(`メールから戻ってきた人（${name}）は ★新しいパスワードの札★ が最初に出る`, () => {
      setUrl(href);
      mountWith({ app: "代行請求" }, makeSb({}));
      expect($("loginReset"), "★行き止まり＝ログイン画面のまま★").not.toBeNull();
      expect($("loginNew")).not.toBeNull();
      expect($("btnLogin"), "★決める前にログイン画面を見せている★").toBeNull();
    });
  }

  it("合図 PASSWORD_RECOVERY だけでは 札を出さない（合図は 全部のタブに来る＝別の人の物が変わる）", () => {
    setUrl("/daikou-seikyu.html");
    const sb = makeSb({});
    mountWith({ app: "代行請求" }, sb);
    sb.calls.onAuth("PASSWORD_RECOVERY");
    expect($("loginNew")).toBeNull();
    expect($("btnLogin")).not.toBeNull();
  });
  it("目印だけ（券なし）＝決め直しの 札は 出さず、見せた時に 訳を言う", () => {
    setUrl("/daikou-seikyu.html?pwreset=1");
    const { api } = mountWith({ app: "代行請求" }, makeSb({}));
    api.show();
    expect($("loginNew")).toBeNull();
    expect($("loginErr").textContent).toContain("このリンクは使えません");
  });

  it("6文字未満は ★倉庫を呼ばない★・言葉で返す", async () => {
    setUrl(LINK_URL);
    const sb = makeSb({});
    mountWith({ app: "代行請求" }, sb);
    $("loginNew").value = "12345";
    await clickAsync("btnSetPass");
    expect(sb.calls.update, "★短いまま倉庫へ投げている★").toBe(0);
    expect($("loginResetErr").textContent).toContain("6文字以上");
  });

  it("決めたら ★リンクの人の券で★ 1回だけ送る／そのまま入れる／★目印がURLから消える★", async () => {
    const sb = makeSb({});
    const r = await kimeru(sb, okuri(sb, 200, {}, { id: "hito-a", email: "a@b.com" }));
    expect(r.puts).toEqual([
      {
        u: "https://souko.invalid/auth/v1/user",
        ken: "Bearer " + LINK_KEN,
        pw: "newpass1",
        method: "PUT",
      },
    ]);
    expect(sb.calls.update, "★今の控えの人で送っている★").toBe(0);
    expect(r.hito && r.hito.email).toBe("a@b.com");
    expect(window.location.search + window.location.hash).toBe("");
    expect(sessionStorage.getItem("exl-link")).toBeNull();
  });

  it("決めるのに失敗したら 入れない・言葉で返す・札は残る", async () => {
    const sb = makeSb({});
    const no = { msg: "New password should be different from the old password." };
    const r = await kimeru(sb, okuri(sb, 422, no, { id: "hito-a" }));
    expect(r.hito).toBe("まだ");
    expect($("loginResetErr").textContent).toContain("前と違うパスワード");
    expect($("btnSetPass").disabled).toBe(false);
  });
});

describe("★見た目と 前からの動きを壊していないか（回帰）★", () => {
  beforeEach(() => {
    setUrl("/daikou-seikyu.html");
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("製品名（brand / brandSub）は前のまま", () => {
    const { ov } = mountWith({ app: "代行請求", brand: "🚗 ダイコメ", brandSub: "" }, makeSb({}));
    expect(ov.textContent).toContain("ダイコメ");
    expect(ov.textContent).not.toContain("Exally");
  });

  it("★渡した色（theme）が 新しい札にも効いている★（この repo は CSS 変数禁止＝直hex）", async () => {
    mountWith(
      { app: "代行請求", brand: "🚗 ダイコメ", brandSub: "", theme: { accentDark: "#0a5fd0" } },
      makeSb({})
    );
    $("loginEmail").value = "z@b.com";
    await clickAsync("btnForgot");
    const css = document.getElementById("exally-login-css").textContent;
    expect(css, "★渡した色が当たっていない★").toContain("#0a5fd0");
    expect(css, "★var() を使っている（この repo は禁止）★").not.toContain("var(--");
  });

  it("ふつうのログインは前のまま", async () => {
    let loggedIn = null;
    mountWith({ app: "代行請求" }, makeSb({}), (u) => {
      loggedIn = u;
    });
    $("loginEmail").value = "a@b.com";
    $("loginPass").value = "secret1";
    await clickAsync("btnLogin");
    expect(loggedIn && loggedIn.email).toBe("a@b.com");
  });
});

// ★N6 2026-12-13 行き止まりを 作らない★（定め daikome_n6_pwreset_sadame v2・部品だけ／boot の 門は e2e の pwreset-n6）
describe("★N6 使えない リンク・戻る道・人が 分からない時★", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });
  const EXPIRED = "このリンクは使えません（期限切れか使用済み）";

  for (const [href, want] of [
    ["/daikou-seikyu.html?pwreset=1#error=access_denied&error_code=otp_expired", true],
    ["/daikou-seikyu.html?pwreset=1&error_code=otp_expired", true],
    ["/daikou-seikyu.html?pwreset=1#error=access_denied", true],
    ["/daikou-seikyu.html?pwreset=1", false],
    ["/daikou-seikyu.html?pwreset=1#type=recovery&access_token=x", false],
    ["/daikou-seikyu.html?myerror_code=1", false],
  ]) {
    it(`linkError() ${href} → ${want}`, () => {
      setUrl(href);
      expect(load().linkError()).toBe(want);
    });
  }

  it("断られた リンク（目印つき）で 開いたら 再設定の 札は 出さず ログインの 札", () => {
    setUrl("/daikou-seikyu.html?pwreset=1#error=access_denied&error_code=otp_expired");
    mountWith({ app: "代行請求" }, makeSb({}));
    expect(
      $("loginNew"),
      "★使えない リンクで 再設定の 札＝決めても 失敗して 行き止まり★"
    ).toBeNull();
    expect($("btnLogin")).not.toBeNull();
  });

  it("expired()＝ログインの 札＋訳の 字＋目印が 消える", () => {
    setUrl("/daikou-seikyu.html?pwreset=1");
    const { api, ov } = mountWith({ app: "代行請求" }, makeSb({}));
    api.expired();
    expect(ov.className).toContain("open");
    expect($("loginNew")).toBeNull();
    expect($("btnLogin")).not.toBeNull();
    expect($("loginErr").textContent).toContain(EXPIRED);
    expect(window.location.search).not.toContain("pwreset");
  });

  it("再設定の 札に［ログイン画面へ戻る］が 在り、押すと ログインの 札へ（目印も 消える）", () => {
    setUrl(LINK_URL);
    mountWith({ app: "代行請求" }, makeSb({}));
    expect($("btnResetBack"), "★戻る 道が 無い＝行き止まり★").not.toBeNull();
    $("btnResetBack").onclick();
    expect($("loginNew")).toBeNull();
    expect($("btnLogin")).not.toBeNull();
    expect(window.location.search).not.toContain("pwreset");
  });

  it("決めたが 誰も入っていない＝入れない（白い画面に しない）・変えた事を 言う", async () => {
    const sb = makeSb({});
    const r = await kimeru(sb, okuri(sb, 200, {}, null));
    expect(r.hito, "★人が 分からないまま onLogin(null)★").toBe("まだ");
    expect($("btnLogin")).not.toBeNull();
    expect($("loginErr").textContent).toContain("パスワードを変えました");
  });

  it("変えた後に 控えの確かめが返らない＝5秒で区切り 変えた事を言う（固まらない）", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const sb = makeSb({});
      const puts = okuri(sb, 200, {}, null);
      sb.auth.getSession = () => new Promise(() => {}); // 永遠に返らない
      const p = kimeru(sb, puts);
      await vi.advanceTimersByTimeAsync(20);
      const r = await p;
      expect($("btnSetPass").disabled, "まだ待っている").toBe(true);
      await vi.advanceTimersByTimeAsync(5000);
      expect(r.puts.length).toBe(1);
      expect(r.hito).toBe("まだ");
      expect($("btnSetPass"), "★札が固まったまま★").toBeNull();
      expect($("loginErr").textContent).toContain("パスワードを変えました");
      expect($("btnLogin").disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("倉庫が 券を 断った（403）＝入れない・訳の 字・送るのは 1回", async () => {
    const sb = makeSb({});
    const r = await kimeru(sb, okuri(sb, 403, { msg: "invalid JWT" }, { id: "hito-b" }));
    expect(r.puts.length).toBe(1);
    expect(r.hito).toBe("まだ");
    expect($("loginErr").textContent).toContain(EXPIRED);
  });

  it("friendly(): 鍵なし→使えない リンクの 字／同じ パスワード→違う物に", () => {
    const L = load();
    expect(L.friendly("Auth session missing!")).toContain(EXPIRED);
    expect(L.friendly("New password should be different from the old password.")).toBe(
      "前と違うパスワードにしてください"
    );
  });
});
