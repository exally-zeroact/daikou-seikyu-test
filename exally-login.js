/* exally-login.js — Exally 共通のログイン画面
 * ==================================================================
 * 全アプリ（売上管理・代行請求・給料明細…）で同じ見た目・同じ言い方にするための部品。
 * 画面の作りも文言もここが一次情報＝各アプリに書き写さない。
 *
 * 使い方:
 *   <script src="exally-login.js"></script>
 *   var LOGIN = ExallyLogin.mount({
 *     app: "売上管理",          // カードに出すアプリ名
 *     brand: "🚗 ダイコメ",     // 製品名（省くと Exally）
 *     brandSub: "",             // 製品名の右の小さい字（省くと エクサリー・空文字なら出さない）
 *     logo: "/icons/logo.png",  // 文字入りのロゴ画像（あれば文字の代わりに出す）
 *     theme: { accent:"#007aff", accentDark:"#0a5fd0", bg:"#f2f7ff" }, // 色（省くと今までの緑）
 *     sb: SB,                   // supabase クライアント
 *     onLogin: function (user) {…}, // ログインできたら呼ばれる
 *   });
 *
 * ★色は hex を直に渡す。CSS変数(var(--…))は使わない★
 *   このrepoの決まり（CLAUDE.md「CSS変数禁止（直接hex値のみ）」）に合わせている。
 *   飲み屋(Castally)の写しは :root の変数で合わせる作りだが、★決まりが逆★なので真似しない。
 *
 * ★この exally-login.js は repo ごとに別のファイル★（2026-08-09 sha照合で確認）
 *   ここを直しても 飲み屋・給与・Exally のログイン画面は1文字も変わらない。
 *   渡さなければ今までどおり Exally の緑なので、このrepoの他の画面も変わらない。
 *   LOGIN.show();  // ログイン画面を出す
 *   LOGIN.hide();  // 閉じる
 *
 * 出す要素のid（テストや他アプリからも触れるよう固定）:
 *   #loginOv / #loginEmail / #loginPass / #loginErr / #btnLogin / #btnSignup
 */
(function (root) {
  "use strict";

  var CSS_ID = "exally-login-css";

  // ★今までの色（Exallyの緑）★ 渡されなければこのまま＝他の画面は1色も変わらない
  var GREEN = {
    bg: "#eef7f1", // 画面の背景
    card: "#ffffff", // カードの地
    line: "#d4eae0", // 枠線
    accent: "#52b788", // 製品名の色・入力欄を選んだ時の枠
    accentDark: "#2f8f5b", // ログインボタンの地
    title: "#2f5d45", // アプリ名
    muted: "#7aa08c", // 小さい説明の字
    ink: "#24422f", // 入力した字
    link: "#3d6b53", // 「パスワードを忘れた」
    danger: "#c0392b", // 間違いの字
    shadow: "rgba(30,80,46,.10)",
  };

  // 渡された分だけ差し替える（★hexを直に埋める。var(--…)は使わない★）
  function themeOf(t) {
    var out = {};
    for (var k in GREEN) if (Object.prototype.hasOwnProperty.call(GREEN, k)) out[k] = GREEN[k];
    if (t && typeof t === "object") {
      for (var j in out) {
        if (Object.prototype.hasOwnProperty.call(t, j) && t[j]) out[j] = String(t[j]);
      }
    }
    return out;
  }

  function cssFor(c) {
    return [
      ".login-ov{position:fixed;inset:0;background:" + c.bg + ";z-index:400;display:none;",
      "align-items:center;justify-content:center;overflow:auto;",
      "padding:24px 18px calc(24px + env(safe-area-inset-bottom));}",
      ".login-ov.open{display:flex;}",
      ".login-card{width:100%;max-width:380px;background:" +
        c.card +
        ";border:1px solid " +
        c.line +
        ";",
      "border-radius:20px;box-shadow:0 6px 22px " + c.shadow + ";padding:26px 20px 22px;",
      "text-align:center;box-sizing:border-box;}",
      // ★幅 340 以下の電話では 外の余白と 枠の中の余白を 詰める★ 2026-12-12（司さん 12-07「どんなサイズのスマホでも」）
      //   280 幅で 薄い字「新しいパスワード」等が 欄より長くなる＝Exally 0c323ae と 同じ 数で 詰める
      "@media (max-width:340px){.login-ov{padding-left:10px;padding-right:10px;}",
      ".login-card{padding-left:14px;padding-right:14px;}}",
      ".login-logo{font-family:'DM Mono',ui-monospace,monospace;font-size:27px;letter-spacing:2px;",
      "color:" + c.accent + ";}",
      // ★製品名を渡された時（＝日本語や絵文字が入る）は英字用の書体と字間を当てない★
      //   当てたままだと「ダ イ コ メ」と間が開いて、事務所の見出しと違う物に見える（実際に見た）
      ".login-logo.alt{font-family:inherit;font-weight:800;letter-spacing:normal;}",
      ".login-logo span{font-family:'Noto Sans JP',sans-serif;font-size:11px;letter-spacing:1px;",
      "color:" + c.muted + ";margin-left:6px;}",
      ".login-mark{max-width:190px;height:auto;display:block;margin:0 auto;}",
      ".login-title{font-size:15px;font-weight:700;color:" + c.title + ";margin:10px 0 2px;}",
      ".login-sub{font-size:12px;color:" + c.muted + ";margin-bottom:16px;overflow-wrap:anywhere;}",
      // ★見える高さは 字に合わせる★（2026-11-19 司さん「どのアプリでも何回もゆうてる」）
      //   16px の字の枠→44px（比2.75）・14px の字のボタン→38px（比2.71）。押す所 44px は 見えない ::after で縦に広げる
      ".login-inp{width:100%;box-sizing:border-box;font-size:16px;height:44px;padding:0 14px;",
      "border:1px solid " +
        c.line +
        ";border-radius:12px;background:" +
        c.card +
        ";color:" +
        c.ink +
        ";",
      "margin-bottom:10px;font-family:inherit;outline:none;-webkit-appearance:none;}",
      ".login-inp:focus{border-color:" + c.accent + ";}",
      ".login-err{min-height:18px;font-size:12px;color:" +
        c.danger +
        ";margin-bottom:6px;white-space:pre-wrap;}",
      /* ログインと新規登録の間の案内。近い方（新規登録）に付いて見えるよう上を空けて下は詰める */
      ".login-mid{font-size:11.5px;color:" +
        c.muted +
        ";line-height:1.9;margin:16px 0 7px;word-break:keep-all;}",
      ".login-note{font-size:11px;color:" + c.muted + ";line-height:1.7;margin-top:14px;}",
      ".login-forgot{display:inline-block;margin-top:12px;font-size:11.5px;color:" + c.link + ";",
      "background:none;border:none;padding:4px 6px;text-decoration:underline;cursor:pointer;",
      "font-family:inherit;}",
      ".login-btn{width:100%;box-sizing:border-box;font-family:inherit;font-size:14px;",
      "font-weight:700;padding:8px 16px;line-height:1.4;min-height:38px;position:relative;",
      "border-radius:14px;cursor:pointer;border:1px solid transparent;}",
      /* 押す所は 真ん中から 縦44px（top:-3px は 枠線の内が基準で 42px しか無かった） */
      '.login-btn::after{content:"";position:absolute;left:0;right:0;top:50%;height:44px;min-height:100%;transform:translateY(-50%);}',
      ".login-btn-main{background:" + c.accentDark + ";color:#ffffff;}",
      ".login-btn-sub{background:" +
        c.bg +
        ";color:" +
        c.accentDark +
        ";border-color:" +
        c.line +
        ";}",
      ".login-btn:disabled{opacity:.55;}",
      /* ★N6★ 釦が 縦に 続く 所（再設定の［これにする］→［ログイン画面へ戻る］）は 間を 空ける＝押す所44pxも 重ならない */
      ".login-btn+.login-btn{margin-top:12px;}",
    ].join("");
  }

  // ★色を渡された時は入れ直す★（既に入っている物を残すと 緑と青が混ざる）
  function injectCss(theme) {
    var st = document.getElementById(CSS_ID);
    if (!st) {
      st = document.createElement("style");
      st.id = CSS_ID;
      document.head.appendChild(st);
    }
    st.textContent = cssFor(themeOf(theme));
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // 出す言葉は全アプリ共通。生のエラー文をそのまま見せない。
  function friendly(e) {
    var m = String((e && e.message) || e || "");
    if (/Invalid login credentials/i.test(m)) return "メールかパスワードが違います";
    if (/User already registered/i.test(m))
      return "そのメールはもう登録されています。ログインしてください";
    if (/Password should be at least/i.test(m)) return "パスワードは6文字以上にしてください";
    if (/Email not confirmed/i.test(m))
      return "メールの確認がまだです。届いたメールを開いてください";
    if (/Failed to fetch|NetworkError|fetch failed/i.test(m))
      return "つながりませんでした。電波を確かめてください";
    if (/Auth session missing/i.test(m)) return EXPIRED;
    if (/should be different/i.test(m)) return "前と違うパスワードにしてください";
    return m;
  }

  /* ★メールから戻ってきた人★＝URL の # に リンクの券（access_token）を持っている人。
     目印（pwreset=1）だけで券が無い時は 行き止まりにせず 訳を言ってログインの札を出す。 */
  var RESET_MARK = "pwreset=1";
  /* ★N6 2026-12-13★ 期限切れ・使用済みのリンクで来た人に出す字（行き止まりにしない） */
  var EXPIRED =
    "このリンクは使えません（期限切れか使用済み）。もう一度［パスワードを忘れた］から送ってください";
  var kowareta = false; // リンクが倉庫に断られた（Supabase が # か ? に error を付ける）
  function linkError() {
    return kowareta;
  }
  /* ★PWRESET-HITO 2026-12-25★ 別の人のパスワードを変えない。
     前は「今 入っている人」で送っていた＝札を出したまま 別の人が入ると その人のパスワードが変わった。
     → リンクの券そのものを 読み込みの時に取って置き（部品 supabase-js が # を消す前）、送る時は その券だけを使う。
     ★リンクでは誰もログインさせない★（PWRESET-IREKAWARI 2026-12-25）
     部品に # を読ませると 端末のログインが リンクの人に入れ替わり、使っていた人が押し出された。
     → 部品（createClient）より前に 券を取り、URL の # を消す。使うのは 決める1回だけ。
     ・LINK＝{t: 券, s: リンクの人, m: メール}。このタブだけ（sessionStorage）に置く＝読み直しても続く
     ・目印（pwreset=1）は LINK が在る間は残す＝目印の無い普通の住所で開いた時は 札を出さず捨てる
     ・# の券の期限は見ない（時計のずれた端末でも送って倉庫に判じさせる）。置いてあった券だけ 期限切れなら捨てる
     ・AFTER＝{t: 訳, m: メール}。札の後、だれが入っているか分かるまで残す（読み直しても続く） */
  var LINK = null;
  var LINK_KEY = "exl-link";
  var AFTER = null;
  var AFTER_KEY = "exl-after";
  function claims(t) {
    try {
      var p = String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      while (p.length % 4) p += "=";
      return JSON.parse(atob(p));
    } catch (e) {
      return null;
    }
  }
  function keep(key, v) {
    try {
      if (v) sessionStorage.setItem(key, JSON.stringify(v));
      else sessionStorage.removeItem(key);
    } catch (e) {
      /* 置けない端末＝この画面の間だけ持つ */
    }
  }
  function kept(key) {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "null");
    } catch (e) {
      return null;
    }
  }
  function setAfter(v) {
    AFTER = v;
    keep(AFTER_KEY, v);
  }
  // メールを比べる形（前後の空きを取り 小文字）
  function mailKata(m) {
    return String(m || "")
      .trim()
      .toLowerCase();
  }
  // 端末に残っている この倉庫のログインの人（読むだけ・s＝id・m＝メール）。無い・壊れている＝null
  //   鍵の名は 部品（supabase-js）の付け方＝sb-<倉庫の名>-auth-token。別の倉庫の古い控えは数えない
  function stored(sb) {
    try {
      var na = "sb-" + new URL(sb.supabaseUrl).hostname.split(".")[0] + "-auth-token";
      var v = JSON.parse(localStorage.getItem(na));
      if (v && v.access_token && v.refresh_token && v.expires_at) {
        var c = claims(v.access_token) || {};
        return { s: c.sub || "", m: mailKata((v.user && v.user.email) || c.email) };
      }
    } catch (e) {
      /* 読めない＝部品も使えない */
    }
    return null;
  }
  function readLink() {
    var h = String(location.hash || "") + "&" + String(location.search || "");
    var mark = h.indexOf(RESET_MARK) >= 0;
    var q = new URLSearchParams(String(location.hash || "").slice(1));
    var t = q.get("access_token");
    var kita = mark || q.get("type") === "recovery";
    kowareta = /(^|[#&?])error(_code)?=/.test(h);
    var v = null;
    if (!kowareta && kita) {
      var c = null;
      if (t) {
        c = claims(t);
        if (c && c.sub) v = { t: t, s: c.sub, m: String(c.email || "") };
      } else {
        v = kept(LINK_KEY);
        c = v && claims(v.t);
        if (!c || !c.sub || c.sub !== v.s || (c.exp && c.exp * 1000 < Date.now())) v = null;
      }
    }
    LINK = v;
    keep(LINK_KEY, v);
    AFTER = kept(AFTER_KEY);
    if (v) setAfter(null);
    else if (kowareta || kita) setAfter({ t: EXPIRED, m: "" });
    if (kowareta || kita) cleanUrl(!!v);
  }
  function isRecovery() {
    return !!LINK;
  }
  function dropLink() {
    LINK = null;
    keep(LINK_KEY, null);
    cleanUrl();
  }
  // URL から # と 断りの字と 目印を消す。mark＝目印だけ残す（決め直しの札が続く間）
  function cleanUrl(mark) {
    try {
      var q = String(location.search || "")
        .slice(1)
        .split("&")
        .filter(function (x) {
          return x && x !== RESET_MARK && !/^error(_code|_description)?=/.test(x);
        });
      if (mark === true) q.unshift(RESET_MARK);
      history.replaceState(null, "", location.pathname + (q.length ? "?" + q.join("&") : ""));
    } catch (e) {
      /* 消せなくても 動きは止めない */
    }
  }
  // createClient より前＝部品に # を読ませない（リンクの人をログインさせない）
  readLink();

  function mount(opt) {
    var o = opt || {};
    var sb = o.sb;
    injectCss(o.theme);

    var ov = document.getElementById("loginOv");
    if (!ov) {
      ov = document.createElement("div");
      ov.className = "login-ov";
      ov.id = "loginOv";
      document.body.appendChild(ov);
    }
    function markHTML() {
      return o.logo
        ? '<img class="login-mark" src="' +
            esc(o.logo) +
            '" alt="' +
            esc(o.brand || "Exally") +
            '">'
        : '<div class="login-logo' +
            (o.brand ? " alt" : "") +
            '">' +
            esc(o.brand || "Exally") +
            (o.brandSub === "" ? "" : " <span>" + esc(o.brandSub || "エクサリー") + "</span>") +
            "</div>";
    }
    /* ★送りました／新しいパスワードを決める（2026-08-23）★
       これまでは メールは送れるのに 戻ってきた人の受け皿が無く、
       ★リンクを押すと その場では入れるが パスワードは分からないまま★＝別の端末で また詰まる。 */
    function sentHTML(email) {
      return (
        '<div class="login-card" id="loginResetSent">' +
        markHTML() +
        '<div class="login-title">パスワードの再設定メールを送りました</div>' +
        '<div class="login-sub">' +
        esc(email) +
        "</div>" +
        '<div class="login-mid">このメールに届いた リンクを押すと<br>' +
        "新しいパスワードを決める画面が開きます。</div>" +
        '<button class="login-btn login-btn-sub" type="button" id="btnBackLogin">ログイン画面へ戻る</button>' +
        '<div class="login-note">メールが見つからない時は、迷惑メールの箱も見てください。</div>' +
        "</div>"
      );
    }
    function resetHTML() {
      return (
        '<div class="login-card" id="loginReset">' +
        markHTML() +
        '<div class="login-title">新しいパスワードを決める</div>' +
        '<div class="login-sub">' +
        esc(LINK.m) +
        "<br>6文字以上</div>" +
        '<input class="login-inp" id="loginNew" type="password" ' +
        'autocomplete="new-password" placeholder="新しいパスワード">' +
        '<div class="login-err" id="loginResetErr"></div>' +
        '<button class="login-btn login-btn-main" type="button" id="btnSetPass">これにする</button>' +
        '<button class="login-btn login-btn-sub" type="button" id="btnResetBack">やめる</button>' +
        "</div>"
      );
    }
    // 言うことを言って 釦1つで開き直す札（だれの画面へ行くかは 開き直した後の boot が決める）
    function noticeHTML(title, sub, btn) {
      return (
        '<div class="login-card" id="loginNotice">' +
        markHTML() +
        '<div class="login-title">' +
        esc(title) +
        "</div>" +
        '<div class="login-sub">' +
        esc(sub) +
        "</div>" +
        '<button class="login-btn login-btn-main" type="button" id="btnNotice">' +
        esc(btn) +
        "</button></div>"
      );
    }

    function cardHTML() {
      return (
        "" +
        '<div class="login-card">' +
        // 製品名。渡されなければ今までどおり Exally（このrepoの他の画面は1文字も変わらない）
        markHTML() +
        '<div class="login-title">' +
        esc(o.app || "") +
        "</div>" +
        '<div class="login-sub">メールでログイン</div>' +
        '<input class="login-inp" id="loginEmail" type="email" inputmode="email" ' +
        'autocomplete="email" placeholder="メールアドレス">' +
        '<input class="login-inp" id="loginPass" type="password" ' +
        'autocomplete="current-password" placeholder="パスワード（6文字以上）">' +
        '<div class="login-err" id="loginErr"></div>' +
        '<button class="login-btn login-btn-main" type="button" id="btnLogin">ログイン</button>' +
        // 折り返しの位置は自分で決める（機種任せだと語の途中で割れる）
        '<div class="login-mid">はじめての方は、メールとパスワードを<br>' +
        "入力してから新規登録ボタンを押して下さい</div>" +
        '<button class="login-btn login-btn-sub" type="button" id="btnSignup">新規登録</button>' +
        // パスワードを忘れた人の逃げ道（これが無いと、その店は自分の売上に二度と入れない）
        (sb && sb.auth && sb.auth.resetPasswordForEmail
          ? '<div><button class="login-forgot" type="button" id="btnForgot">パスワードを忘れた</button></div>'
          : "") +
        '<div class="login-note">' +
        esc(o.note || "一度ログインすれば、次からは自動で入れます。") +
        "</div>" +
        "</div>"
      );
    }

    var $ = function (id) {
      return document.getElementById(id);
    };
    /* ★札(カード)を差し替える作りになったので、今 出ていない部品を触りに行かない★
       （再設定の札には loginErr も loginPass も無い＝素で触ると そこで止まる） */
    function err(msg) {
      var e = $("loginErr");
      if (e) e.textContent = msg || "";
    }
    function busy(on) {
      ["btnLogin", "btnSignup", "btnForgot"].forEach(function (id) {
        var b = $(id);
        if (b) b.disabled = on;
      });
    }
    function ok(user) {
      err("");
      var p = $("loginPass");
      if (p) p.value = "";
      hide();
      if (o.onLogin) o.onLogin(user);
    }
    function open() {
      ov.classList.add("open");
    }
    /* ログインの札を出した時に この端末に入っていた人（id・居なければ null）。
       送る直前に見直し、待つ間に 別の画面で違う人が入っていたら 入れずに知らせる
       （入れると その人が押し出され、打ちかけが消える）。
       今入っている人のメールが 打ったメールと同じ＝本人の入り直し＝そのまま入れる */
    var mita = dare();
    function dare() {
      var h = stored(sb);
      return h ? h.s : null;
    }
    function betsu(email) {
      var h = stored(sb);
      if (!h || h.s === mita) return false;
      if (h.m && h.m === mailKata(email)) return false;
      showNotice("別の画面で違う人が入っています", "", "開き直す");
      return true;
    }
    function show() {
      /* リンクの札の後に、端末にログインが残っているのに だれか確かめられない＝「だれも居ない」と扱わない
         （ログインの札を出すと 別の人が入って 使っていた人のログインを上書きする） */
      if (AFTER && stored(sb)) {
        showNotice(
          "この端末に入っている人を確かめられませんでした",
          "電波を確かめてください",
          "開き直す"
        );
        return;
      }
      if (AFTER) tsugeru();
      if (!ov.classList.contains("open")) mita = dare(); // もう出ている札は 出した時の人のまま
      open();
    }
    // ログインの札に 訳とメールを1回だけ書く
    function tsugeru() {
      err(AFTER.t);
      if ($("loginEmail") && !$("loginEmail").value) $("loginEmail").value = AFTER.m;
      setAfter(null);
    }
    function hide() {
      ov.classList.remove("open");
      setAfter(null); // 入った人が分かった
    }

    async function login() {
      var email = $("loginEmail").value.trim();
      var pass = $("loginPass").value;
      if (!email || !pass) {
        err("メールとパスワードを入れてください");
        return;
      }
      if (betsu(email)) return;
      err("");
      busy(true);
      var r = await sb.auth.signInWithPassword({ email: email, password: pass });
      busy(false);
      if (r.error) {
        err(friendly(r.error));
        return;
      }
      ok(r.data.user);
    }

    async function signup() {
      var email = $("loginEmail").value.trim();
      var pass = $("loginPass").value;
      if (!email || pass.length < 6) {
        err("メールと、6文字以上のパスワードを入れてください");
        return;
      }
      if (betsu(email)) return;
      err("");
      busy(true);
      var r = await sb.auth.signUp({ email: email, password: pass });
      if (r.error) {
        busy(false);
        err(friendly(r.error));
        return;
      }
      // メール確認オフのときは、登録の直後にそのまま入れる
      if (r.data.session) {
        busy(false);
        ok(r.data.user);
        return;
      }
      if (betsu(email)) return;
      var li = await sb.auth.signInWithPassword({ email: email, password: pass });
      busy(false);
      if (li.error) {
        err("登録できました。そのままログインしてください");
        return;
      }
      ok(li.data.user);
    }

    async function forgot() {
      var email = $("loginEmail").value.trim();
      if (!email) {
        err("メールアドレスを入れてから押してください");
        return;
      }
      err("");
      busy(true);
      /* ★戻り先に自分の目印を付ける★＝Supabase の付け方（# か ? か type=recovery）が
         版で変わっても、こちらで拾える。★このURLは倉庫の「戻ってよい一覧」に入っている事★ */
      var r = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + location.pathname + "?" + RESET_MARK,
      });
      busy(false);
      if (r && r.error) {
        err(friendly(r.error));
        return;
      }
      showResetSent(email);
    }

    var sending = false;
    var lostPw = null; // 返りが届かなかった時の字（押し直しで「前と同じ」と断られたら 前の1回が届いていた）
    // リンクの券で送る。返り＝{st: 0（つながらない）か 倉庫の番号, body}
    async function putPass(pw, token) {
      if (!sb || !sb.supabaseUrl || !sb.supabaseKey) return { st: 0, body: null };
      var ac = new AbortController();
      var tm = setTimeout(function () {
        ac.abort();
      }, 30000);
      try {
        var r = await fetch(sb.supabaseUrl + "/auth/v1/user", {
          method: "PUT",
          headers: {
            apikey: sb.supabaseKey,
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ password: pw }),
          signal: ac.signal,
        });
        var j = null;
        try {
          j = await r.json();
        } catch (e) {
          j = null;
        }
        return { st: r.status, body: j };
      } catch (e) {
        return { st: 0, body: null };
      } finally {
        clearTimeout(tm);
      }
    }
    async function setNewPass() {
      if (sending || !LINK) return;
      var pw = $("loginNew").value;
      if (!pw || pw.length < 6) {
        $("loginResetErr").textContent = "6文字以上で決めてください";
        return;
      }
      var link = LINK;
      $("loginResetErr").textContent = "";
      sending = true;
      $("btnSetPass").disabled = true;
      $("btnResetBack").disabled = true; // 送っている間に戻ると 変わったのに何も言えない
      try {
        var r = await putPass(pw, link.t);
        var b = r.body || {};
        var msg = b.msg || b.message || b.error_description || "";
        var same = b.error_code === "same_password" || /should be different/i.test(msg);
        if (r.st === 200 || (same && lostPw === pw)) {
          owari("パスワードを変えました", link, true);
          return;
        }
        if (r.st === 401 || r.st === 403) {
          owari(EXPIRED, link, false);
          return;
        }
        if (!r.st || r.st === 429 || r.st >= 500) {
          if (r.st !== 429) lostPw = pw;
          $("loginResetErr").textContent = friendly("Failed to fetch");
          return;
        }
        $("loginResetErr").textContent = friendly({
          message: msg || "変えられませんでした。もう一度押してください",
        });
      } finally {
        sending = false;
        if ($("btnSetPass")) $("btnSetPass").disabled = false;
        if ($("btnResetBack")) $("btnResetBack").disabled = false;
      }
    }

    function bindCard() {
      $("btnLogin").onclick = login;
      $("btnSignup").onclick = signup;
      if ($("btnForgot")) $("btnForgot").onclick = forgot;
      $("loginPass").onkeydown = function (ev) {
        if (ev.key === "Enter") login();
      };
    }
    function bindReset() {
      $("btnSetPass").onclick = setNewPass;
      $("btnResetBack").onclick = function () {
        dropLink();
        setAfter({ t: "", m: "" });
        location.reload(); // 使っていた人が居れば その人の画面へ・居なければログインの札
      };
      $("loginNew").onkeydown = function (ev) {
        if (ev.key === "Enter") setNewPass();
      };
    }
    function showLoginForm() {
      ov.innerHTML = cardHTML();
      bindCard();
    }
    function showResetSent(email) {
      ov.innerHTML = sentHTML(email);
      $("btnBackLogin").onclick = showLoginForm;
    }
    function showResetForm() {
      ov.innerHTML = resetHTML();
      bindReset();
      open();
    }
    function showNotice(title, sub, btn) {
      ov.innerHTML = noticeHTML(title, sub, btn);
      $("btnNotice").onclick = function () {
        location.reload();
      };
      open();
    }
    /* 決め直しの札の終わり。端末にログインが残っていれば 知らせだけ（ログインの札は出さない）。
       変えた本人のログインなら ログインの札＝倉庫が 変えた人の前のログインを切るので 入り直す */
    function owari(t, link, kawatta) {
      dropLink();
      setAfter({ t: kawatta ? t + "。新しいパスワードで入ってください" : t, m: link.m });
      var h = stored(sb);
      if (h && !(kawatta && h.s === link.s)) {
        showNotice(t, link.m, "とじる");
        return;
      }
      showLoginForm();
      mita = h ? h.s : null;
      tsugeru();
      open();
    }
    // 前の版の html が呼ぶ口：券を持っていれば決め直しの札のまま・無ければ訳を言う
    function expired() {
      if (LINK) {
        open();
        return;
      }
      cleanUrl();
      showLoginForm();
      if (!AFTER) setAfter({ t: EXPIRED, m: "" });
      show();
    }

    if (LINK) showResetForm();
    else showLoginForm();

    return {
      show: show,
      hide: hide,
      error: err,
      el: ov,
      isRecovery: isRecovery,
      expired: expired,
    };
  }

  root.ExallyLogin = {
    mount: mount,
    friendly: friendly,
    isRecovery: isRecovery,
    linkError: linkError,
    cleanUrl: cleanUrl,
  };
})(typeof window !== "undefined" ? window : this);
