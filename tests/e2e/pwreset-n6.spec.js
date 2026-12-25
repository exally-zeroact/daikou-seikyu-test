import { test, expect } from "@playwright/test";
import { HITO, nokosu, recoveryUrl, ukePut } from "./pwreset-link.js";

// ★N6 2026-12-13 パスワード再設定のリンクで 行き止まりに しない★（定め daikome_n6_pwreset_sadame v2）
//   前は リンクが 先に 鍵を 作る＝boot が そのまま 入れて 再設定の 窓が 開いた 直後に 閉じた。
//   使用済みの リンクは 再設定の 札が 出て「これにする」が 失敗し 戻る 道が 無かった。
//   ★PWRESET-HITO 2026-12-25★ 札を 出すのは リンクの 券が 在る 時だけ・変えるのは 必ず リンクの 人（今 入っている 人では ない）。
//   ★PWRESET-IREKAWARI 2026-12-25★ リンクでは 誰も ログインさせない＝決めた 後は ログインの 札／使っていた 人が 居れば 知らせだけで その人の 画面へ。
//   わざと壊す：boot の「正しい リンク＝窓だけ」を 外す ⇒ ① が 赤／部品の「残っているのに 確かめられない」を 外す ⇒ ⑥ が 赤。

const URL0 = "/daikou-seikyu.html";
const EXPIRED = "このリンクは使えません（期限切れか使用済み）";

async function hiraku(page, path, { kagi }) {
  await page.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  if (!kagi) await page.addInitScript(() => (window.__FAKE_NO_SESSION__ = true));
  await page.addInitScript({ path: "tests/e2e/fake-supabase.js" });
  // 偽の 倉庫を 空から（前の 試験の 鍵を 持ち越さない）
  await page.goto(URL0 + "?n6=junbi", { waitUntil: "load" });
  await page.evaluate(() => localStorage.clear());
  // 準備の 頁で 読み込み中の 物（pdf.js 等）が 頁を 移る 時に 切れて 出す 失敗は 数えない（CI の WebKit で 出た）＝
  // 空の 頁を 挟んでから 数え始める。数えるのは 試す 頁の 物だけ
  await page.goto("about:blank");
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(path, { waitUntil: "load" });
  return errors;
}
const haitta = (page) => expect(page.locator("#acctLine")).toContainText("ログイン中");

test("① 正しい リンク＋本人の 鍵あり＝再設定の 窓が 残り、決めると ログインの 札で 言う", async ({
  page,
}) => {
  const puts = await ukePut(page);
  const errors = await hiraku(page, URL0 + recoveryUrl(), { kagi: true });
  // 0.5・1.5・3秒（足した 時間）で 見る＝後から 閉じる 道も 拾う
  for (const [ms, matsu] of [
    [500, 500],
    [1500, 1000],
    [3000, 1500],
  ]) {
    await page.waitForTimeout(matsu);
    await expect(page.locator("#loginOv"), `★${ms}ms で 窓が 閉じた★`).toHaveClass(/open/);
    await expect(page.locator("#loginNew")).toBeVisible();
  }
  await expect(page.locator("#acctLine"), "★決める 前に 入って しまった★").not.toContainText(
    "ログイン中"
  );
  await page.locator("#loginNew").fill("atarashii99");
  expect(page.url()).not.toContain("access_token");
  await page.locator("#btnSetPass").click();
  await expect(page.locator("#loginErr")).toContainText("パスワードを変えました");
  await expect(page.locator("#loginEmail")).toHaveValue("test@example.com");
  await expect(page.locator("#acctLine")).not.toContainText("ログイン中");
  expect(page.url()).not.toContain("pwreset");
  expect(puts).toEqual([{ sub: HITO, password: "atarashii99" }]);
  // 読み直しで 切れる 物を 拾わない よう、読み直す 前に 見る
  expect(errors).toEqual([]);
  await page.reload({ waitUntil: "load" });
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
});

test("①b 別の 人の リンク＝変わるのは リンクの 人だけ・今の 人の 画面へ 戻る", async ({ page }) => {
  await nokosu(page);
  const puts = await ukePut(page);
  const errors = await hiraku(page, URL0 + recoveryUrl("u_betsunohito"), { kagi: true });
  await page.locator("#loginNew").fill("atarashii99");
  await page.locator("#btnSetPass").click();
  await expect(page.locator("#loginNotice")).toContainText("パスワードを変えました");
  await expect(page.locator("#loginEmail"), "★ログインの 札＝今の 人を 上書きする★").toHaveCount(0);
  await page.locator("#btnNotice").click();
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  expect(page.url()).not.toContain("pwreset");
  expect(puts).toEqual([{ sub: "u_betsunohito", password: "atarashii99" }]);
  // 今 入っている 人の パスワードは 倉庫で 変わって いない（読み直しの 後でも 残る 所で 見る）
  const kura = await page.evaluate(() => Object.values(localStorage).join("\n"));
  expect(kura).toContain("test1234");
  expect(kura).not.toContain("atarashii99");
  expect(errors).toEqual([]);
});

test("①c 目印だけ＋鍵あり＝再設定の 札を 出さず 普通に 入る", async ({ page }) => {
  const errors = await hiraku(page, URL0 + "?pwreset=1", { kagi: true });
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  expect(page.url()).not.toContain("pwreset");
  expect(errors).toEqual([]);
});

test("② ふつうに 開く＋鍵あり＝そのまま 入る（窓は 出ない）", async ({ page }) => {
  const errors = await hiraku(page, URL0, { kagi: true });
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("③ 使用済みの リンク＋鍵あり＝印を 消して 普通に 入る（字は 出さない）", async ({ page }) => {
  const errors = await hiraku(
    page,
    URL0 + "?pwreset=1#error=access_denied&error_code=otp_expired&error_description=x",
    {
      kagi: true,
    }
  );
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  expect(page.url()).not.toContain("pwreset");
  expect(page.url()).not.toContain("error_code");
  expect(errors).toEqual([]);
});

for (const [na, path] of [
  ["使用済みの リンク", URL0 + "?pwreset=1#error=access_denied&error_code=otp_expired"],
  ["印だけ（鍵が 切れた 後の 履歴など）", URL0 + "?pwreset=1"],
]) {
  test(`④ ${na}＋鍵なし＝ログインの 札で 訳を 言う（再設定の 札は 出さない）`, async ({ page }) => {
    const errors = await hiraku(page, path, { kagi: false });
    await expect(page.locator("#loginOv")).toHaveClass(/open/);
    await expect(page.locator("#loginErr")).toContainText(EXPIRED);
    await expect(page.locator("#loginNew")).toHaveCount(0);
    await expect(page.locator("#loginEmail")).toBeVisible();
    expect(page.url()).not.toContain("pwreset");
    expect(errors).toEqual([]);
  });
}

test("⑤ 再設定の 札の［やめる］＝入っている 人の 画面へ", async ({ page }) => {
  await hiraku(page, URL0 + recoveryUrl("u_betsunohito"), { kagi: true });
  await expect(page.locator("#btnResetBack")).toBeVisible();
  // 釦の 間（くっつけない・押す所44pxも 重ねない）
  const a = await page.locator("#btnSetPass").boundingBox();
  const b = await page.locator("#btnResetBack").boundingBox();
  expect(b.y - (a.y + a.height), "★釦が くっついている★").toBeGreaterThanOrEqual(8);
  await page.locator("#btnResetBack").click();
  await haitta(page);
  await expect(page.locator("#loginNew")).toHaveCount(0);
  expect(page.url()).not.toContain("pwreset");
});

test("⑤b 誰も 居ない 端末の［やめる］＝ログインの 札（訳の 字は 出さない）", async ({ page }) => {
  await hiraku(page, URL0 + recoveryUrl(), { kagi: false });
  await page.locator("#btnResetBack").click();
  await expect(page.locator("#loginEmail")).toBeVisible();
  await expect(page.locator("#loginErr")).toHaveText("");
});

test("⑥ 端末に ログインが 残るのに 確かめられない＝ログインの 札を 出さない", async ({ page }) => {
  await nokosu(page);
  await hiraku(page, URL0 + "?pwreset=1#error=access_denied&error_code=otp_expired", {
    kagi: false,
  });
  await expect(page.locator("#loginNotice")).toContainText("確かめられませんでした");
  await expect(page.locator("#loginEmail")).toHaveCount(0);
});

test("⑦ 決めた 後の ログインの 札が 残る 間に 別の 画面で 違う 人が 入った＝入れずに 知らせる", async ({
  page,
}) => {
  await ukePut(page);
  let okutta = 0;
  await page.route("**/auth/v1/token?grant_type=password*", (r) => {
    okutta++;
    return r.abort();
  });
  await hiraku(page, URL0 + recoveryUrl("u_betsunohito"), { kagi: false });
  await page.locator("#loginNew").fill("atarashii99");
  await page.locator("#btnSetPass").click();
  await expect(page.locator("#loginEmail")).toBeVisible();
  // 別の 画面で 違う 人が 入った 形
  await page.evaluate(() => {
    const kagi = `x.${btoa(JSON.stringify({ sub: "u_atokara" }))}.x`;
    const v = { access_token: kagi, refresh_token: "r", expires_at: 9999999999 };
    localStorage.setItem("sb-fake-auth-token", JSON.stringify(v));
  });
  await page.locator("#loginPass").fill("atarashii99");
  await page.locator("#btnLogin").click();
  await expect(page.locator("#loginNotice")).toContainText("別の画面で違う人が入っています");
  await expect(page.locator("#loginEmail")).toHaveCount(0);
  expect(okutta).toBe(0);
});
