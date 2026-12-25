// ★PWRESET-HITO 2026-12-25★ 再設定の リンクの 本物の 形（# に 券＋type=recovery）を 試験で 作る。
//   券は 字の 形だけ 本物（署名は 偽）。宛先は .invalid ＝ 本物の 倉庫には 決して 届かない。

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** 偽の 倉庫が 自動で 入れる 人（fake-supabase.js の uid("test@example.com") と 同じ） */
export const HITO = "u_testexamplec";

/** 端末に 残っている ログイン（supabase-js の 置き方・sub の 人）を 置く */
export async function nokosu(page, sub = HITO) {
  const v = JSON.stringify({
    access_token: `x.${b64({ sub })}.x`,
    refresh_token: "r",
    expires_at: 1,
  });
  await page.addInitScript((x) => localStorage.setItem("sb-fake-auth-token", x), v);
}

/** sub の 人の リンク（? の 目印から 後ろ全部） */
export function recoveryUrl(sub = HITO, email = "test@example.com") {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const t = [b64({ alg: "HS256", typ: "JWT" }), b64({ sub, email, exp }), "nise"].join(".");
  return `?pwreset=1#access_token=${t}&expires_in=3600&refresh_token=nise&token_type=bearer&type=recovery`;
}

/** パスワードを 変える 口（PUT /auth/v1/user）を 受けて、誰の 券で 来たかを 並べて 返す */
export async function ukePut(page) {
  const puts = [];
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "*",
  };
  await page.route(/\.invalid\/auth\/v1\/user/, (r) => {
    const q = r.request();
    if (q.method() !== "PUT") return r.fulfill({ status: 204, headers });
    const t = String(q.headers().authorization || "").replace(/^Bearer /, "");
    const sub = JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).sub;
    puts.push({ sub, password: q.postDataJSON().password });
    return r.fulfill({ status: 200, headers, json: { id: sub } });
  });
  return puts;
}
