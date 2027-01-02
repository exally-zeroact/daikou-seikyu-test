// @vitest-environment node
// ============================================================
// ★請求書の 知らせ（B6 2027-01-02）★ 紙＝reports/daikome_kotoba_2027-01-01/sadame_b6_v10.md
//   ★本物の 画面（daikou-seikyu.html）を 丸ごと jsdom で 開き★、保存・消す・足すを 画面の 関数で 動かす。
//   倉庫＝tests/e2e/fake-supabase.js。ダイコメの 3つの 口は この 試験が 答える：
//     fix＝dk-fix-fare（生の fetch）／hazusu＝dk_te_gyou_hazusu／shirase＝dk_seikyu_shirase
//   Jimusho＝事務所の 請求書の 額の 手本（紙の「出来上がり」を 倉庫に 入った 明細から 出す）。
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import { JSDOM, VirtualConsole } from "jsdom";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const FAKE = yomu("tests/e2e/fake-supabase.js");
// 外の 部品（CDN）は 使わない・repo の 部品は 中に 入れる
const HTML = yomu("daikou-seikyu.html").replace(/<script src="([^"]+)"><\/script>/g, (m, src) =>
  /^https?:/.test(src)
    ? ""
    : "<script>" + yomu(src).replace(/<\/script/gi, "<\\/script") + "</script>"
);

const UID = "u1";
const CO = "株式会社 標様本";
const HI = "2026-12-08";
const T0 = Date.parse("2026-12-08T20:00:00+09:00");
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const KAGI = (sub) => b64u({ alg: "HS256" }) + "." + b64u({ sub, role: "authenticated" }) + ".e2e";

const gyou = (id, amount, extra) => ({
  id,
  user_id: UID,
  company: CO,
  date: HI,
  destination: "博多駅",
  amount,
  note: "",
  distance: null,
  people: 1,
  name: "",
  extra: extra || null,
  created_at: "2026-12-08T11:00:00.000Z",
  deleted_at: null,
});
const meter = (id, amount, seq) =>
  gyou(id, amount, { dk_source: "daikome", dk_ref: "dev1:" + T0 + ":" + seq, dk_car: "1466" });
const te = (id, amount, x) => gyou(id, amount, Object.assign({ dk_car: "1466" }, x));
const R12 = () => [meter("r1", 5000, 1), meter("r2", 3000, 2)];

const ok = (data) => ({ data, error: null });
const machi = (ms) => new Promise((r) => setTimeout(r, ms));
async function made(f, na) {
  for (let i = 0; i < 300; i++) {
    if (f()) return;
    await machi(10);
  }
  throw new Error("待っても 来ない：" + na);
}

const mado = [];
afterEach(() => {
  while (mado.length) mado.pop().window.close();
});

// 画面を 開く。storage を 渡す＝読み直し（同じ 端末の 控えの まま）
async function hiraku({ rows, storage, uid = UID, matsu = 300, kotae = {} } = {}) {
  const yobi = []; // 呼んだ 順 [名, 渡した 物]
  const html = HTML.replace(/var TE_GYOU_MATSU_MS = \d+;/, "var TE_GYOU_MATSU_MS = " + matsu + ";");
  const dom = new JSDOM(html, {
    url: "http://localhost/daikou-seikyu.html",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
    beforeParse(w) {
      w.fetch = async (u, o) => {
        if (!/\/functions\/v1\/dk-fix-fare$/.test(String(u))) throw new Error("知らない 口 " + u);
        const a = JSON.parse(o.body);
        yobi.push(["fix", a]);
        const r = kotae.fix
          ? await kotae.fix(a, yobi.filter((x) => x[0] === "fix").length)
          : { ok: true, updated: 1 };
        const status = r.status || 200;
        return { status, ok: status < 300, json: async () => r.body || r };
      };
      w.scrollTo = () => {};
      w.matchMedia = () => ({ matches: false, addListener() {}, addEventListener() {} });
      const db = {
        users: {},
        session: { user: { id: uid, email: "t@x.com" }, access_token: KAGI(uid) },
        tables: {
          meisai: rows || [],
          companies: [
            {
              id: "c0",
              user_id: uid,
              name: CO,
              items: ["日付", "行き先", "金額", "名前"],
              config: {},
              created_at: "2026-05-01T00:00:00.000Z",
              deleted_at: null,
            },
          ],
          issuer: [],
          payments: [],
          invoices: [],
          invoice_no: [],
        },
      };
      if (storage) for (const k of Object.keys(storage)) w.localStorage.setItem(k, storage[k]);
      if (!storage || uid !== UID) w.localStorage.setItem("__fake_supa_db__", JSON.stringify(db));
      w.eval(FAKE);
      w.__FAKE_HAZUSU__ = (a) => {
        yobi.push(["hazusu", a]);
        return kotae.hazusu ? kotae.hazusu(a) : ok({ ok: true, n: 0, n0: 0 });
      };
      w.__FAKE_SHIRASE__ =
        kotae.shirase === "nashi"
          ? "nashi"
          : (a) => {
              yobi.push(["shirase", a]);
              return kotae.shirase
                ? kotae.shirase(a, yobi.filter((x) => x[0] === "shirase").length)
                : ok({ ok: true, n: 0, n0: 0 });
            };
    },
  });
  mado.push(dom);
  const w = dom.window;
  await made(() => w.eval("_appReady"), "起動");
  w.showScreen("list"); // 帯は 一覧の 頭に 出る
  const t = {
    w,
    yobi,
    na: () => yobi.map((x) => x[0]),
    kazu: (n) => yobi.filter((x) => x[0] === n).length,
    db: () => JSON.parse(w.localStorage.getItem("__fake_supa_db__")).tables.meisai,
    storage: () => {
      const o = {};
      for (let i = 0; i < w.localStorage.length; i++)
        o[w.localStorage.key(i)] = w.localStorage.getItem(w.localStorage.key(i));
      return o;
    },
    obi: () =>
      [...w.document.querySelectorAll("#dkFixObi .dkfix-obi")].map((d) =>
        d.querySelector(".dkfix-ji").textContent.trim()
      ),
    seikyuObi: () => t.obi().filter((x) => x.startsWith("請求書を外しました")),
    obiNo: (ji) =>
      [...w.document.querySelectorAll("#dkFixObi .dkfix-obi")].find((d) =>
        d.textContent.includes(ji)
      ),
    // 一覧で 直す（待たない＝返事の 前に 次を 走らせられる）
    naosu(id, v) {
      w.openEdit(id);
      for (const k of Object.keys(v)) w.document.getElementById("ed_" + k).value = String(v[k]);
      return w.saveEdit(id);
    },
    kesu: (id) => w.deleteRow(id),
    tasu(list) {
      const sel = w.document.getElementById("inputCompany");
      sel.value = CO;
      w.__ROWS__ = list;
      w.eval("entryRows = __ROWS__.map(function (x) { return Object.assign(blankEntry(), x); })");
      return w.saveEntriesHontai();
    },
    // 知らせの 口が n回 答え終わって 帯が 落ち着くまで
    async shirase(n) {
      await made(() => t.kazu("shirase") >= n, "知らせ " + n + "回");
      await machi(40);
    },
  };
  return t;
}

// 事務所の 手本：請求書に 打った 額（utta）は、その日の ダイコメに つながる 明細の 額・日付・行が 変わったら 負ける（1度だけ 知らせる）
//   日付は 手の 行だけ 効く。駐車場代は 入らない。
function Jimusho(t, utta, { zero } = {}) {
  const aru = () =>
    t
      .db()
      .filter(
        (r) =>
          !r.deleted_at && r.date === HI && (r.extra || {}).dk_car && r.destination !== "駐車場代"
      );
  const katachi = () => JSON.stringify(aru().map((r) => [r.id, r.amount]));
  let mae = katachi();
  let gaku = utta;
  const miru = () => {
    if (katachi() === mae) return 0;
    mae = katachi();
    const n = gaku == null ? 0 : 1;
    gaku = null;
    return n;
  };
  return {
    toru: () => {
      const n = miru();
      return { n, n0: zero ? n : 0 };
    },
    seikyu: () => {
      miru();
      return gaku == null ? aru().reduce((a, r) => a + Number(r.amount), 0) : gaku;
    },
  };
}
// 手本が 3つの 口の どれにも 答える 画面
async function jimushoTsuki(rows, utta, x = {}) {
  let j;
  const t = await hiraku({
    rows,
    kotae: Object.assign(
      {
        fix: async () => {
          const r = j.toru();
          return {
            ok: true,
            updated: 1,
            uriage_hazushita: x.uriage || 0,
            seikyu_hazushita: r.n,
            seikyu_zero_hazushita: r.n0,
          };
        },
        hazusu: () => ok({ ok: true, ...j.toru() }),
        shirase: () => ok({ ok: true, ...j.toru() }),
      },
      x.kotae ? x.kotae(() => j) : {}
    ),
  });
  j = Jimusho(t, utta, x);
  return Object.assign(t, { seikyu: () => j.seikyu() });
}

describe("紙「どの操作が何をするか」＝額を 消す 口は 今の まま・知らせは 1回・後", () => {
  const HYOU = [
    [
      "手の行を 足す",
      [],
      (t) => t.tasu([{ 日付: HI, 行き先: "A", 金額: "1000", dk_car: "1466" }]),
      ["hazusu", "shirase"],
    ],
    ["手の行を 消す", [te("a", 1000)], (t) => t.kesu("a"), ["hazusu", "shirase"]],
    ["手の行の 額", [te("a", 1000)], (t) => t.naosu("a", { 金額: 1200 }), ["hazusu", "shirase"]],
    [
      "手の行の 日",
      [te("a", 1000)],
      (t) => t.naosu("a", { 日付: "2026-12-09" }),
      ["hazusu", "shirase"],
    ],
    [
      "手の行の 車を 外す（後に 車なし・前に 在る）",
      [te("a", 1000)],
      async (t) => {
        t.w.eval('KURUMA_FUDA = [{ label: "1466", no: 1 }]');
        t.w.openEdit("a");
        t.w.document.getElementById("ed__car").value = "";
        await t.w.saveEdit("a");
        expect(t.db()[0].extra.dk_car).toBeUndefined();
      },
      ["hazusu", "shirase"],
    ],
    [
      "車なしの行に 車を 付ける（前に 車なし・後に 在る）",
      [gyou("a", 1000)],
      async (t) => {
        t.w.eval('KURUMA_FUDA = [{ label: "1466", no: 1 }]');
        t.w.openEdit("a");
        t.w.document.getElementById("ed__car").value = "0";
        await t.w.saveEdit("a");
        expect(t.db()[0].extra.dk_car).toBe("1466");
      },
      ["hazusu", "shirase"],
    ],
    ["手の行の 名前だけ", [te("a", 1000)], (t) => t.naosu("a", { 名前: "B" }), ["shirase"]],
    ["手の行の 行き先だけ", [te("a", 1000)], (t) => t.naosu("a", { 行き先: "B" }), ["shirase"]],
    ["メーターの行の 額", R12(), (t) => t.naosu("r1", { 金額: 6000 }), ["fix", "shirase"]],
    ["メーターの行を 消す", R12(), (t) => t.kesu("r1"), ["shirase"]],
    ["メーターの行の 日付だけ", R12(), (t) => t.naosu("r1", { 日付: "2026-12-09" }), ["shirase"]],
    ["メーターの行の 名前だけ", R12(), (t) => t.naosu("r1", { 名前: "B" }), ["shirase"]],
    [
      "車つきの 駐車場代の 額",
      [te("a", 1000, {})].map((r) => ({ ...r, destination: "駐車場代" })),
      (t) => t.naosu("a", { 金額: 900 }),
      ["shirase"],
    ],
    [
      "車つきの 駐車場代を 足す",
      [],
      (t) => t.tasu([{ 日付: HI, 行き先: "駐車場代", 金額: "500", dk_car: "1466" }]),
      ["shirase"],
    ],
    [
      "車なしの行（ダイコメを 使わない 客）の 額",
      [gyou("a", 1000)],
      (t) => t.naosu("a", { 金額: 900 }),
      [],
    ],
    ["車なしの行を 消す", [gyou("a", 1000)], (t) => t.kesu("a"), []],
    ["車なしの行を 足す", [], (t) => t.tasu([{ 日付: HI, 行き先: "A", 金額: "1000" }]), []],
    ["何も 変えずに 保存（倉庫に 書いていない）", R12(), (t) => t.naosu("r1", {}), []],
  ];
  for (const [na, rows, suru, machiNa] of HYOU)
    it(na + " ⇒ " + (machiNa.join("→") || "呼ばない"), async () => {
      const t = await hiraku({ rows });
      await suru(t);
      if (machiNa.includes("shirase")) await t.shirase(1);
      else await machi(80);
      expect(t.na()).toEqual(machiNa);
      expect(t.obi()).toEqual([]); // 全部 0件＝帯なし
      for (const [n, a] of t.yobi) if (n === "shirase") expect(Object.keys(a)).toEqual(["p_ids"]);
    });

  it("渡す 物：知らせ＝その 行の id・額を 消す 口＝今の まま（p_ids・前の 車×日）", async () => {
    const t = await hiraku({ rows: [te("a", 1000)] });
    await t.naosu("a", { 日付: "2026-12-09" });
    await t.shirase(1);
    expect(t.yobi).toEqual([
      ["hazusu", { p_ids: ["a"], p_mae: [{ car: "1466", date: HI }] }],
      ["shirase", { p_ids: ["a"] }],
    ]);
    const t2 = await hiraku({ rows: R12() });
    await t2.naosu("r1", { 金額: 6000 });
    await t2.shirase(1);
    expect(t2.yobi[0]).toEqual(["fix", { meisai_id: "r1" }]);
  });

  it("複数の 足しは ids を 1回で・車なしの 行は 入れない・駐車場代は 知らせだけに 入る", async () => {
    const t = await hiraku({ rows: [] });
    await t.tasu([
      { 日付: HI, 行き先: "A", 金額: "1000", dk_car: "1466" },
      { 日付: HI, 行き先: "駐車場代", 金額: "500", dk_car: "1466" },
      { 日付: HI, 行き先: "C", 金額: "700" },
    ]);
    await t.shirase(1);
    const id = Object.fromEntries(t.db().map((r) => [r.destination, r.id]));
    expect(t.yobi.map(([n, a]) => [n, a.p_ids])).toEqual([
      ["hazusu", [id.A]],
      ["shirase", [id.A, id.駐車場代]],
    ]);
  });

  it("会社の 名前の 一括直しは 呼ばない", async () => {
    const t = await hiraku({ rows: R12() });
    t.w.confirm = () => true;
    await t.w.renameCompany(CO, "新しい名前");
    await machi(80);
    expect(t.db().every((r) => r.company === "新しい名前")).toBe(true);
    expect(t.na()).toEqual([]);
  });

  it("倉庫に 書けなかった 保存では 呼ばない", async () => {
    const t = await hiraku({ rows: R12() });
    t.w.eval(
      'var f0 = SB.from; SB.from = function (x) { var q = f0(x); q.update = function () { var e = { eq: function () { return e; }, select: function () { return e; }, then: function (r) { return Promise.resolve({ data: null, error: { message: "x" } }).then(r); } }; return e; }; return q; };'
    );
    await t.naosu("r1", { 金額: 6000 });
    await t.kesu("r2");
    await machi(80);
    expect(t.na()).toEqual([]);
  });

  it("足す：500件の 2組目で 止まっても、書けた 1組目の 分は 訊く", async () => {
    const t = await hiraku({ rows: [] });
    t.w.eval(
      'var f0 = SB.from, kai = 0; SB.from = function (x) { var q = f0(x); var i0 = q.insert; q.insert = function (r) { kai++; if (kai < 2) return i0(r); return { select: function () { return Promise.resolve({ data: null, error: { message: "x" } }); } }; }; return q; };'
    );
    await t.tasu(
      Array.from({ length: 501 }, () => ({ 日付: HI, 行き先: "A", 金額: "1", dk_car: "1466" }))
    );
    await t.shirase(1);
    expect(t.na()).toEqual(["shirase"]);
    expect(t.yobi[0][1].p_ids.length).toBe(500);
  });
});

describe("紙「出来上がり」（r1=5,000 r2=3,000・請求書に 7,500）", () => {
  const ICHI = "請求書を外しました（1件）";
  it("r2 を 消す ⇒ 5,000・1件", async () => {
    const t = await jimushoTsuki(R12(), 7500);
    await t.kesu("r2");
    await t.shirase(1);
    expect([t.seikyu(), t.obi()]).toEqual([5000, [ICHI]]);
  });
  it("r2 の 日付だけ 次の日へ ⇒ 5,000・1件", async () => {
    const t = await jimushoTsuki(R12(), 7500);
    await t.naosu("r2", { 日付: "2026-12-09" });
    await t.shirase(1);
    expect([t.seikyu(), t.obi()]).toEqual([5000, [ICHI]]);
  });
  it("r1 を 6,000 ⇒ 9,000・計1件（fix-fare と 知らせで 2に しない）", async () => {
    const t = await jimushoTsuki(R12(), 7500);
    await t.naosu("r1", { 金額: 6000 });
    await t.shirase(1);
    expect([t.seikyu(), t.obi()]).toEqual([9000, [ICHI]]);
  });
  // 返事の 前に 次が 走る：数は 1回目の fix-fare の 返事が 持つ（後の 口は 0）＝捨てる 道でも 足す
  const okure = () => {
    let aku;
    const mon = new Promise((r) => (aku = r));
    return {
      aku: () => aku(),
      kotae: () => ({
        fix: async (a, kai) => {
          if (kai > 1) return { ok: true, updated: 1, seikyu_hazushita: 0 };
          await mon;
          return { ok: true, updated: 1, seikyu_hazushita: 1, seikyu_zero_hazushita: 0 };
        },
        shirase: () => ok({ ok: true, n: 0, n0: 0 }),
      }),
    };
  };
  it("r1 を 6,000、返事の 前に 6,500 ⇒ 9,500・1件の 帯が 残る", async () => {
    const o = okure();
    const t = await jimushoTsuki(R12(), 7500, { kotae: o.kotae });
    const p1 = t.naosu("r1", { 金額: 6000 });
    await made(() => t.kazu("fix") === 1, "1回目");
    await t.naosu("r1", { 金額: 6500 });
    o.aku();
    await p1;
    await made(() => t.kazu("fix") === 2, "送り直し");
    await t.shirase(2);
    expect([t.seikyu(), t.obi()]).toEqual([9500, [ICHI]]);
  });
  it("r1 を 6,000、返事の 前に r1 を 消す ⇒ 3,000・1件の 帯が 残る", async () => {
    const o = okure();
    const t = await jimushoTsuki(R12(), 7500, { kotae: o.kotae });
    const p1 = t.naosu("r1", { 金額: 6000 });
    await made(() => t.kazu("fix") === 1, "1回目");
    await t.kesu("r1");
    o.aku();
    await p1;
    await t.shirase(2);
    expect([t.seikyu(), t.obi()]).toEqual([3000, [ICHI]]);
  });
  it("お客さんの 名前だけ ⇒ 7,500・0件", async () => {
    const t = await jimushoTsuki(R12(), 7500);
    await t.naosu("r1", { 名前: "B" });
    await t.shirase(1);
    expect([t.seikyu(), t.obi()]).toEqual([7500, []]);
  });
  it("手の行 1,000 を 足す→消す ⇒ 9,000→8,000・1件→0件", async () => {
    const t = await jimushoTsuki(R12(), 7500);
    await t.tasu([{ 日付: HI, 行き先: "A", 金額: "1000", dk_car: "1466" }]);
    await t.shirase(1);
    expect([t.seikyu(), t.obi()]).toEqual([9000, [ICHI]]);
    t.obiNo("請求書を外しました").querySelector(".dkfix-x").onclick();
    await t.kesu(t.db().find((r) => r.destination === "A").id);
    await t.shirase(2);
    expect([t.seikyu(), t.obi()]).toEqual([8000, []]);
  });
  it("売上も 請求書も 打った日の r1 を 6,000 ⇒ 9,000・売上の 文1つ＋請求書1件（両方 残る）", async () => {
    const t = await jimushoTsuki(R12(), 7500, { uriage: 1 });
    await t.naosu("r1", { 金額: 6000 });
    await t.shirase(1);
    expect(t.seikyu()).toBe(9000);
    const b = t.obi();
    expect(b).toHaveLength(2);
    expect(b[0]).toBe(
      "事務所が 給料の 画面で 直していた 売上を、この 直しで 外しました（1件）。事務所の 売上は この 直しを 入れた 合計に なりました。"
    );
    expect(b[1]).toBe(ICHI);
  });
  it("止めた 会社で dk_ref の 行の 名前だけ（返り＝ok・0件）⇒ 帯なし", async () => {
    const t = await hiraku({ rows: R12() });
    await t.naosu("r1", { 名前: "B" });
    await t.shirase(1);
    expect(t.obi()).toEqual([]);
  });
  it("請求書 0 の日 ⇒ うち0円 1件", async () => {
    const t = await jimushoTsuki(R12(), 0, { zero: true });
    await t.naosu("r1", { 金額: 6000 });
    await t.shirase(1);
    expect([t.seikyu(), t.obi()]).toEqual([9000, ["請求書を外しました（1件・うち0円 1件）"]]);
  });
});

describe("帯の 残り方", () => {
  const ICHI_N = (n, n0) => () => ok({ ok: true, n, n0 });
  it("3つの 口の 数を 1つの 帯に 足す・読み直しても 残る・[×] で 消え、読み直しても 出ない", async () => {
    const t = await hiraku({
      rows: [...R12(), te("a", 1000)],
      kotae: {
        fix: async () => ({ ok: true, updated: 1, seikyu_hazushita: 1, seikyu_zero_hazushita: 1 }),
        hazusu: ICHI_N(1, 0),
        shirase: ICHI_N(1, 1),
      },
    });
    await t.naosu("r1", { 金額: 6000 }); // 1+1
    await t.shirase(1);
    await t.naosu("a", { 金額: 1100 }); // 1+1
    await t.shirase(2);
    const JI = ["請求書を外しました（4件・うち0円 3件）"];
    expect(t.obi()).toEqual(JI);
    const t2 = await hiraku({ storage: t.storage() });
    expect(t2.obi()).toEqual(JI);
    await t2.kesu("r1"); // 行を 消しても 残る（知らせは 既定の 0）
    await t2.shirase(1);
    expect(t2.obi()).toEqual(JI);
    t2.obiNo("請求書を外しました").querySelector(".dkfix-x").onclick();
    expect(t2.obi()).toEqual([]);
    expect((await hiraku({ storage: t2.storage() })).obi()).toEqual([]);
  });
  it("[×] は 出ていた 分だけ 消す（別の 画面が 後から 足した 分は 残る）", async () => {
    const t = await hiraku({ rows: R12(), kotae: { shirase: ICHI_N(1, 0) } });
    await t.kesu("r1");
    await t.shirase(1);
    const x = t.obiNo("請求書を外しました").querySelector(".dkfix-x");
    const k = "dkFixSorowanai:" + UID;
    const m = JSON.parse(t.w.localStorage.getItem(k));
    m["shirase:betsu:1"] = { n: 2, n0: 0 };
    t.w.localStorage.setItem(k, JSON.stringify(m));
    x.onclick();
    expect(t.obi()).toEqual(["請求書を外しました（2件）"]);
  });
  it("会社を 切り替えたら 他の 会社の 帯は 出ない・戻ると 出る（同じ 端末・確かめられない 帯も）", async () => {
    let kai = 0;
    const t = await hiraku({
      rows: R12(),
      kotae: {
        shirase: () =>
          ++kai === 1 ? ok({ ok: true, n: 1, n0: 0 }) : ok({ ok: false, reason: "error" }),
      },
    });
    await t.kesu("r1");
    await t.shirase(1);
    await t.kesu("r2");
    await t.shirase(2);
    expect(t.obi()).toHaveLength(2);
    const t2 = await hiraku({ storage: t.storage(), uid: "u2" });
    expect(t2.obi()).toEqual([]);
    const s = t.storage();
    const t3 = await hiraku({ storage: s });
    expect(t3.obi()).toHaveLength(2);
  });
});

describe("売上の 知らせは 無くさない（行が 消える・次の 直し・次の 返事の 上書き）", () => {
  const URIAGE = "給料の 画面で 直していた 売上を、この 直しで 外しました（1件）";
  const fix = (o) => ({ ok: true, updated: 1, uriage_hazushita: 1, ...o });
  it("次の 直しが 走っている 時の 返事 ⇒ 後の 返事（0件）でも 残る", async () => {
    let aku;
    const mon = new Promise((r) => (aku = r));
    const t = await hiraku({
      rows: R12(),
      kotae: {
        fix: async (a, kai) => (kai === 1 ? (await mon, fix()) : fix({ uriage_hazushita: 0 })),
      },
    });
    const p1 = t.naosu("r1", { 金額: 6000 });
    await made(() => t.kazu("fix") === 1, "1回目");
    await t.naosu("r1", { 金額: 6500 });
    aku();
    await p1;
    await made(() => t.kazu("fix") === 2, "送り直し");
    await t.shirase(2);
    expect(t.obi()).toHaveLength(1);
    expect(t.obi()[0]).toContain(URIAGE);
  });
  it("返事の 前に 行を 消した・返事の 後に 行を 消した ⇒ どちらも 残る", async () => {
    let aku;
    const mon = new Promise((r) => (aku = r));
    const t = await hiraku({ rows: R12(), kotae: { fix: async () => (await mon, fix()) } });
    const p1 = t.naosu("r1", { 金額: 6000 });
    await made(() => t.kazu("fix") === 1, "1回目");
    await t.kesu("r1");
    aku();
    await p1;
    await t.shirase(2);
    expect(t.obi()).toHaveLength(1);
    expect(t.obi()[0]).toContain(URIAGE);
    const t2 = await hiraku({ rows: R12(), kotae: { fix: async () => fix() } });
    await t2.naosu("r1", { 金額: 6000 });
    await t2.kesu("r1");
    await t2.shirase(2);
    expect(t2.obi()).toHaveLength(1);
    expect(t2.obi()[0]).toContain(URIAGE);
  });
  it("売上を 外した 後 合計で 転んだ 返事の 次に 直っても、外した 知らせは 残る", async () => {
    const t = await hiraku({
      rows: R12(),
      kotae: {
        fix: async (a, kai) =>
          kai === 1
            ? {
                status: 500,
                body: { ok: false, reason: "seikyu_reset_failed", uriage_hazushita: 1 },
              }
            : fix({ uriage_hazushita: 0 }),
      },
    });
    await t.naosu("r1", { 金額: 6000 });
    await t.naosu("r1", { 金額: 6500 });
    await t.shirase(2);
    expect(t.obi()).toHaveLength(1);
    expect(t.obi()[0]).toContain(URIAGE);
  });
});

describe("口が 転ぶ・届かない・ログイン切れ＝明細は 保存済み・確かめられない 帯＋もう一度", () => {
  const MI = "請求書の額が変わったか確かめられませんでした";
  for (const [na, kotae] of [
    ["転んだ（reason error）", () => ok({ ok: false, reason: "error" })],
    ["no_user", () => ok({ ok: false, reason: "no_user" })],
    ["倉庫の 失敗", () => ({ data: null, error: { message: "x" } })],
    ["投げた（通信）", () => Promise.reject(new Error("net"))],
    ["返事が 来ない", () => new Promise(() => {})],
    ["知らない 形", () => ok(null)],
    ["★倉庫に まだ 口が 無い（先に 出た 時）★", "nashi"],
  ]) {
    it(na, async () => {
      const t = await hiraku({ rows: [...R12(), te("a", 1000)], kotae: { shirase: kotae } });
      await t.naosu("r1", { 金額: 6000 });
      await t.naosu("a", { 金額: 1100 });
      await t.kesu("r2");
      await t.tasu([{ 日付: HI, 行き先: "N", 金額: "700", dk_car: "1466" }]);
      await made(
        () => Object.keys(JSON.parse(t.storage()["dkFixSorowanai:" + UID] || "{}")).length === 4,
        "4つの 控え"
      );
      // 明細の 保存は 4つとも 通っている
      const v = Object.fromEntries(t.db().map((r) => [r.destination === "N" ? "N" : r.id, r]));
      expect([v.r1.amount, v.a.amount, !!v.r2.deleted_at, v.N.amount]).toEqual([
        6000,
        1100,
        true,
        700,
      ]);
      expect(t.w.eval("DB.length")).toBe(3);
      // 帯は 1つ・「外せませんでした」とは 言わない・額を 消す 口は 今まで 通り 呼んだ
      expect(t.obi()).toEqual([MI]);
      expect(t.w.document.getElementById("dkFixObi").textContent).not.toContain("外せませんでした");
      expect(t.kazu("fix")).toBe(1);
      expect(t.kazu("hazusu")).toBe(2);
      expect(t.obiNo(MI).querySelector(".dkfix-okuru").textContent).toBe("もう一度 確かめる");
    });
  }
  it("ログイン切れ＝口は 呼ばず 帯・保存は 残る", async () => {
    const t = await hiraku({ rows: R12() });
    t.w.eval(
      "var g0 = SB.auth.getSession, u0 = SB.from; SB.from = function (x) { var q = u0(x); var up = q.update; q.update = function (v) { SB.auth.getSession = function () { return Promise.resolve({ data: { session: null } }); }; return up(v); }; return q; };"
    );
    await t.kesu("r2");
    await made(() => t.obi().length, "帯");
    expect(t.obi()).toEqual([MI]);
    expect(t.kazu("shirase")).toBe(0);
    expect(!!t.db().find((r) => r.id === "r2").deleted_at).toBe(true);
  });
  it("［もう一度 確かめる］＝読み直しの 後でも 同じ p_ids・また 転べば 帯は 1つの まま・通れば 件数の 帯に 替わる", async () => {
    const t = await hiraku({
      rows: R12(),
      kotae: { shirase: () => ok({ ok: false, reason: "error" }) },
    });
    await t.kesu("r2");
    await t.shirase(1);
    let n = 0;
    const t2 = await hiraku({
      storage: t.storage(),
      kotae: {
        shirase: () =>
          ++n === 1 ? ok({ ok: false, reason: "error" }) : ok({ ok: true, n: 1, n0: 0 }),
      },
    });
    expect(t2.obi()).toEqual([MI]);
    const osu = () => t2.obiNo(MI).querySelector(".dkfix-okuru").onclick();
    await osu();
    expect(t2.obi()).toEqual([MI]);
    expect(t2.obiNo(MI).querySelector(".dkfix-okuru").disabled).toBe(false);
    const p = osu();
    osu(); // 2度押し
    await p;
    await machi(40);
    expect(t2.yobi).toEqual([
      ["shirase", { p_ids: ["r2"] }],
      ["shirase", { p_ids: ["r2"] }],
    ]);
    expect(t2.obi()).toEqual(["請求書を外しました（1件）"]);
  });
  it("確かめたら 0件 ⇒ 帯は 消える・[×] でも 消える", async () => {
    let n = 0;
    const t = await hiraku({
      rows: R12(),
      kotae: { shirase: () => (++n === 2 ? ok({ ok: true, n: 0, n0: 0 }) : ok({ ok: false })) },
    });
    await t.kesu("r2");
    await t.shirase(1);
    await t.obiNo(MI).querySelector(".dkfix-okuru").onclick();
    expect(t.obi()).toEqual([]);
    await t.kesu("r1");
    await t.shirase(3);
    t.obiNo(MI).querySelector(".dkfix-x").onclick();
    expect(t.obi()).toEqual([]);
  });
  it("額を 消す 口が 転んでも 知らせは 訊く（fix-fare 500・hazusu error・返事なし）", async () => {
    const t = await hiraku({
      rows: [...R12(), te("a", 1000)],
      kotae: {
        fix: async () => ({ status: 500, body: { ok: false, reason: "trip_update_failed" } }),
        hazusu: () => new Promise(() => {}),
        shirase: () => ok({ ok: true, n: 1, n0: 0 }),
      },
    });
    await t.naosu("r1", { 金額: 6000 });
    await t.shirase(1);
    await t.naosu("a", { 金額: 1100 });
    await t.shirase(2);
    expect(t.na()).toEqual(["fix", "shirase", "hazusu", "shirase"]);
    expect(t.seikyuObi()).toEqual(["請求書を外しました（2件）"]);
    expect(t.obi()).toHaveLength(3); // 今まで 通りの 失敗の 帯 2つ ＋ 知らせ
  });
});

describe("shirase_ochi（料金直しは 済み・知らせだけ 取れなかった）", () => {
  const OCHI = { ok: true, updated: 1, seikyu_hazushita: 0, shirase_ochi: true };
  it("保存の 道：後の 知らせの 口が 同じ 行で 取る＝口は 1回・件数の 帯だけ", async () => {
    const t = await hiraku({
      rows: R12(),
      kotae: { fix: async () => OCHI, shirase: () => ok({ ok: true, n: 1, n0: 0 }) },
    });
    await t.naosu("r1", { 金額: 6000 });
    await t.shirase(1);
    await machi(60);
    expect(t.na()).toEqual(["fix", "shirase"]);
    expect(t.obi()).toEqual(["請求書を外しました（1件）"]);
  });
  it("送り直しの 道（後に 口を 呼ぶ 人が いない）：そこで 訊く", async () => {
    let aku;
    const mon = new Promise((r) => (aku = r));
    const t = await hiraku({
      rows: R12(),
      kotae: {
        fix: async (a, kai) => (kai === 1 ? (await mon, { ok: true, updated: 1 }) : OCHI),
        shirase: (a, kai) => ok({ ok: true, n: kai === 3 ? 1 : 0, n0: 0 }),
      },
    });
    const p1 = t.naosu("r1", { 金額: 6000 });
    await made(() => t.kazu("fix") === 1, "1回目");
    await t.naosu("r1", { 金額: 6500 });
    aku();
    await p1;
    await t.shirase(3);
    expect(t.kazu("fix")).toBe(2);
    expect(t.obi()).toEqual(["請求書を外しました（1件）"]);
  });
  it("［もう一度 事務所へ 送る］の 道も 訊く・それも 転べば 確かめられない 帯", async () => {
    const t = await hiraku({
      rows: R12(),
      kotae: {
        fix: async (a, kai) =>
          kai === 1 ? { status: 500, body: { ok: false, reason: "trip_update_failed" } } : OCHI,
        shirase: (a, kai) =>
          ok(kai === 1 ? { ok: true, n: 0, n0: 0 } : { ok: false, reason: "error" }),
      },
    });
    await t.naosu("r1", { 金額: 6000 });
    await t.shirase(1);
    t.w.document.querySelector("[data-dkfix-okuru]").onclick();
    await t.shirase(2);
    expect(t.obi()).toEqual(["請求書の額が変わったか確かめられませんでした"]);
    expect(t.yobi[t.yobi.length - 1]).toEqual(["shirase", { p_ids: ["r1"] }]);
  });
});
