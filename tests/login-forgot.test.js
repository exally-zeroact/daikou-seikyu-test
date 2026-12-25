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
//     ・戻ってきた人には「新しいパスワードを決める」札 → リンクの券で決める → ログインの札
//       ★リンクでは誰もログインさせない★（PWRESET-IREKAWARI 2026-12-25・使っていた人が押し出された）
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
    b({ alg: "HS256" }) +
    "." +
    b({ sub, email: sub + "@example.com", exp: Math.floor(Date.now() / 1000) + 3600 }) +
    ".c2ln"
  );
};
const LINK_KEN = ken("hito-a");
const LINK_URL = "/daikou-seikyu.html?pwreset=1#access_token=" + LINK_KEN + "&type=recovery";
// 端末に残っているログイン（supabase-js の置き方）
const NOKORI = "sb-souko-auth-token";
const nokosu = (sub) =>
  localStorage.setItem(
    NOKORI,
    JSON.stringify({ access_token: ken(sub), refresh_token: "r", expires_at: 1 })
  );
// 決め直しの送り先（fetch の PUT）を数える
function okuri(sb, status, body) {
  const puts = [];
  sb.supabaseUrl = "https://souko.invalid";
  sb.supabaseKey = "kagi";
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
  localStorage.clear();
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
  return { calls, auth, supabaseUrl: "https://souko.invalid" };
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

  it("★券は 部品より前に 取って URL から消す★（消さないと リンクの人が ログインする）", () => {
    for (const href of [LINK_URL, "/daikou-seikyu.html#type=recovery&access_token=" + LINK_KEN]) {
      sessionStorage.clear();
      setUrl(href);
      const L = load(); // mount より前＝createClient より前
      expect(window.location.hash).toBe("");
      expect(window.location.search).toBe("?pwreset=1");
      expect(L.isRecovery()).toBe(true);
      expect(load().isRecovery(), "読み直しても 札が続く").toBe(true);
    }
    setUrl("/daikou-seikyu.html"); // 目印の無い 普通の住所＝札を出さず 捨てる
    expect(load().isRecovery()).toBe(false);
    expect(sessionStorage.getItem("exl-link")).toBeNull();
  });
  it("登録の確認リンク（type=signup）には 触らない＝部品が今まで通り読む", () => {
    setUrl("/daikou-seikyu.html#access_token=" + LINK_KEN + "&type=signup");
    expect(load().isRecovery()).toBe(false);
    expect(window.location.hash).toContain("type=signup");
  });
  it("置いた券の期限が切れたら 読み直した時に 捨てて訳を言う", () => {
    setUrl(LINK_URL);
    load();
    const v = JSON.parse(sessionStorage.getItem("exl-link"));
    const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    v.t = "x." + b({ sub: v.s, exp: Math.floor(Date.now() / 1000) - 5 }) + ".x";
    sessionStorage.setItem("exl-link", JSON.stringify(v));
    const { api } = mountWith({ app: "代行請求" }, makeSb({}));
    api.show();
    expect($("loginNew")).toBeNull();
    expect($("loginErr").textContent).toContain("このリンクは使えません");
  });
  it("断られた リンクで 開いたら 前に 置いた 別の リンクの券も 捨てる", () => {
    setUrl(LINK_URL);
    load();
    setUrl("/daikou-seikyu.html?pwreset=1#error=access_denied&error_code=otp_expired");
    expect(load().isRecovery()).toBe(false);
    expect(sessionStorage.getItem("exl-link")).toBeNull();
  });
  it("だれのパスワードを決めるのか（券のメール）を 札に出す", () => {
    setUrl(LINK_URL);
    const { ov } = mountWith({ app: "代行請求" }, makeSb({}));
    expect(ov.textContent).toContain("hito-a@example.com");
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

  for (const na of ["誰も居ない", "変えた本人の前のログインが残る"]) {
    it(`決めたら ★リンクの人の券で★ 1回だけ送る／ログインの札で言う／入れない（${na}）`, async () => {
      if (na !== "誰も居ない") nokosu("hito-a");
      const mae = localStorage.getItem(NOKORI);
      const sb = makeSb({});
      const r = await kimeru(sb, okuri(sb, 200, {}));
      expect(r.puts).toEqual([
        {
          u: "https://souko.invalid/auth/v1/user",
          ken: "Bearer " + LINK_KEN,
          pw: "newpass1",
          method: "PUT",
        },
      ]);
      expect(sb.calls.update, "★今の控えの人で送っている★").toBe(0);
      expect(r.hito, "★リンクで ログインさせている★").toBe("まだ");
      expect($("loginErr").textContent).toContain("パスワードを変えました");
      expect($("loginEmail").value).toBe("hito-a@example.com");
      expect(window.location.search + window.location.hash).toBe("");
      expect(sessionStorage.getItem("exl-link")).toBeNull();
      expect(localStorage.getItem(NOKORI)).toBe(mae);
    });
  }
  for (const [st, ji] of [
    [200, "パスワードを変えました"],
    [403, "このリンクは使えません"],
  ]) {
    it(`別の人が入っている（${st}）＝知らせだけ・★ログインの札を出さない★・その人のログインは触らない`, async () => {
      nokosu("hito-b");
      const mae = localStorage.getItem(NOKORI);
      const sb = makeSb({});
      const r = await kimeru(sb, okuri(sb, st, {}));
      expect(r.puts.length).toBe(1);
      expect($("loginNotice").textContent).toContain(ji);
      expect($("btnNotice").textContent).toBe("とじる");
      expect($("loginEmail")).toBeNull();
      expect(localStorage.getItem(NOKORI)).toBe(mae);
      expect(sessionStorage.getItem("exl-after"), "開き直した後の守りが続かない").not.toBeNull();
    });
  }
  it("札の後に 端末のログインが残るのに 確かめられない＝ログインの札を出さない・入れたら終わる", () => {
    nokosu("hito-b");
    setUrl("/daikou-seikyu.html?pwreset=1#error=access_denied&error_code=otp_expired");
    mountWith({ app: "代行請求" }, makeSb({})).api.show();
    expect($("loginNotice").textContent).toContain("確かめられませんでした");
    expect($("loginEmail")).toBeNull();
    const { api } = mountWith({ app: "代行請求" }, makeSb({})); // 開き直しても 続く
    api.show();
    expect($("loginNotice")).not.toBeNull();
    api.hide(); // 入っている人が 分かった
    mountWith({ app: "代行請求" }, makeSb({})).api.show();
    expect($("loginEmail"), "普通の起動まで 止めている").not.toBeNull();
  });
  it("別の倉庫の 古い控えは 数えない（確かめられない の札で 行き止まりに しない）", () => {
    nokosu("hito-b");
    localStorage.setItem("sb-furui-auth-token", localStorage.getItem(NOKORI));
    localStorage.removeItem(NOKORI);
    setUrl("/daikou-seikyu.html?pwreset=1");
    mountWith({ app: "代行請求" }, makeSb({})).api.show();
    expect($("loginEmail")).not.toBeNull();
  });
  it("壊れた ログインの控え＝誰も居ない扱い（確かめられない の札で 行き止まりに しない）", () => {
    for (const v of ["{", "null", '{"access_token":"x"}']) {
      localStorage.setItem(NOKORI, v);
      setUrl("/daikou-seikyu.html?pwreset=1");
      mountWith({ app: "代行請求" }, makeSb({})).api.show();
      expect($("loginEmail")).not.toBeNull();
    }
  });
  for (const [na, okuru] of [
    ["つながらない", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["429", () => Promise.resolve({ status: 429, json: () => Promise.resolve({}) })],
    ["500", () => Promise.resolve({ status: 500, json: () => Promise.resolve({}) })],
  ]) {
    it(`${na}＝変えたと言わない・札と券は残る`, async () => {
      const sb = makeSb({});
      okuri(sb, 200, {});
      vi.stubGlobal("fetch", okuru);
      await kimeru(sb, []);
      expect($("loginResetErr").textContent).toContain("つながりません");
      expect($("btnSetPass").disabled).toBe(false);
      expect(sessionStorage.getItem("exl-link")).not.toBeNull();
    });
  }
  it("返事が来ない＝30秒で諦める・送る間は どの釦も 効かない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const sb = makeSb({});
      okuri(sb, 200, {});
      vi.stubGlobal(
        "fetch",
        (u, o) =>
          new Promise((_, no) => o.signal.addEventListener("abort", () => no(new Error("abort"))))
      );
      const p = kimeru(sb, []);
      await vi.advanceTimersByTimeAsync(29000);
      await p;
      expect($("btnSetPass").disabled).toBe(true);
      expect($("btnResetBack").disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(1500);
      expect($("btnSetPass").disabled).toBe(false);
      expect($("loginResetErr").textContent).toContain("つながりません");
    } finally {
      vi.useRealTimers();
    }
  });
  it("返事だけ失われた後の 押し直し（前と同じ と断られる）＝変えたと言う", async () => {
    const sb = makeSb({});
    okuri(sb, 200, {});
    let n = 0;
    vi.stubGlobal("fetch", () =>
      n++
        ? Promise.resolve({
            status: 422,
            json: () => Promise.resolve({ error_code: "same_password" }),
          })
        : Promise.reject(new TypeError("Failed to fetch"))
    );
    await kimeru(sb, []);
    await clickAsync("btnSetPass");
    expect(n).toBe(2);
    expect($("loginErr").textContent).toContain("パスワードを変えました");
  });

  it("決めるのに失敗したら 入れない・言葉で返す・札は残る", async () => {
    const sb = makeSb({});
    const no = { msg: "New password should be different from the old password." };
    const r = await kimeru(sb, okuri(sb, 422, no));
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

  describe("ログインの札が出ている間に 別の画面で違う人が入った", () => {
    const na = "sb-seikyu-test-auth-token";
    const hito = (id, mail, kenMail) =>
      localStorage.setItem(
        na,
        JSON.stringify({
          user: mail ? { email: mail } : undefined,
          access_token: "h." + btoa(JSON.stringify({ sub: id, email: kenMail })) + ".s",
          refresh_token: "r",
          expires_at: 9999999999,
        })
      );
    const dasu = () => {
      let kai = 0;
      const sb = makeSb({});
      sb.supabaseUrl = "https://seikyu-test.example";
      for (const k of ["signInWithPassword", "signUp"]) {
        sb.auth[k] = async () => {
          kai++;
          return { data: { session: {}, user: { email: "a@b.com" } }, error: null };
        };
      }
      const ui = mountWith({ app: "代行請求" }, sb).api;
      ui.show();
      return { ui, kai: () => kai };
    };
    const osu = async (id) => {
      $("loginEmail").value = "a@b.com";
      $("loginPass").value = "secret1";
      await clickAsync(id);
    };
    afterEach(() => localStorage.removeItem(na));

    it.each(["btnLogin", "btnSignup"])("%s＝倉庫へ送らずに知らせる", async (id) => {
      const d = dasu();
      hito("hito-b");
      d.ui.show(); // もう出ている札を また出しても 覚えた人は替わらない
      await osu(id);
      expect(d.kai()).toBe(0);
      expect($("btnNotice")).toBeTruthy();
      expect(document.body.textContent).toContain("別の画面で違う人が入っています");
    });

    it.each([
      ["控えのメールが違う", "x@b.com", undefined],
      ["券のメールが違う", undefined, "x@b.com"],
      ["控えのメールが先（券だけ同じ）", "x@b.com", "a@b.com"],
    ])("%s＝送らない", async (_n, mail, kenMail) => {
      const d = dasu();
      hito("hito-b", mail, kenMail);
      await osu("btnLogin");
      expect(d.kai()).toBe(0);
      expect($("btnNotice")).toBeTruthy();
    });

    it.each([
      ["btnLogin", "控え", " A@B.com ", undefined],
      ["btnSignup", "控え", "a@b.com", undefined],
      ["btnLogin", "券", undefined, "A@b.com"],
    ])("%s・後から本人が入った（%sのメールが同じ）＝送る", async (id, _n, mail, kenMail) => {
      const d = dasu();
      hito("hito-a", mail, kenMail);
      await osu(id);
      expect(d.kai()).toBe(1);
      expect($("btnNotice")).toBeFalsy();
    });

    it("出した時から居た人のままなら 今まで通り送る", async () => {
      hito("hito-a");
      const d = dasu();
      await osu("btnLogin");
      expect(d.kai()).toBe(1);
      expect($("btnNotice")).toBeFalsy();
    });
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

  it("再設定の 札の［やめる］＝券と 目印を 捨てて 開き直す", () => {
    setUrl(LINK_URL);
    mountWith({ app: "代行請求" }, makeSb({}));
    expect($("btnResetBack"), "★戻る 道が 無い＝行き止まり★").not.toBeNull();
    $("btnResetBack").onclick();
    expect(sessionStorage.getItem("exl-link")).toBeNull();
    expect(window.location.search).not.toContain("pwreset");
    mountWith({ app: "代行請求" }, makeSb({})).api.show();
    expect($("btnLogin")).not.toBeNull();
    expect($("loginErr").textContent).toBe("");
  });

  it("倉庫が 券を 断った（403）＝入れない・訳の 字・送るのは 1回", async () => {
    const sb = makeSb({});
    const r = await kimeru(sb, okuri(sb, 403, { msg: "invalid JWT" }));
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
