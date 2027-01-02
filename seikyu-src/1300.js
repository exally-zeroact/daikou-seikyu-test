      function _dkFixUriageJi(n) {
        return (
          "事務所が 給料の 画面で 直していた 売上を、この 直しで 外しました（" +
          n +
          "件）。事務所の 売上は この 直しを 入れた 合計に なりました。"
        );
      }
      // 行に 結んだ 売上の 知らせを、行が 消える・次の 返事で 上書きする 前に 行に 結ばない 鍵へ 移す（B6）
      function _dkFixUriageNokosu(m, id) {
        var x = m[id];
        var ji = x && (x.shirase ? x.ji : x.uriageJi);
        if (ji) m[_shiraseKagi()] = { shirase: true, ji: ji, na: x.na, at: x.at };
      }
      function _dkFixNa(ato) {
        return [
          ato.日付 || "",
          ato.会社名 || "",
          ato.金額 === "" || ato.金額 == null ? "" : "¥" + Number(ato.金額).toLocaleString(),
        ]
          .filter(Boolean)
          .join(" ");
      }
      function _dkFixObi() {
        var box = document.getElementById("dkFixObi");
        if (!box) return;
        var m = _dkFixKiroku();
        var ids = Object.keys(m).filter(function (id) {
          return !(m[id] && (m[id].n || m[id].mi)); // 請求書の 知らせ＝下の _shiraseObi が 1つに まとめる
        });
        box.innerHTML = ids
          .map(function (id) {
            var x = m[id] || {};
            return (
              '<div class="dkfix-obi' +
              (x.shirase ? " dkfix-shirase" : "") +
              '" data-dkfix="' +
              esc(id) +
              '"><div class="dkfix-na">' +
              esc(x.na || "") +
              '</div><div class="dkfix-ji">' +
              esc(x.ji || "") +
              "</div>" +
              (x.okuru
                ? '<button class="btn btn-sm dkfix-okuru" data-dkfix-okuru="' +
                  esc(id) +
                  '"' +
                  (_dkFixOkuruChu[id] ? " disabled" : "") + // 送り中は 描き直しても 押せない
                  ">もう一度 事務所へ 送る</button>"
                : "") +
              '<button class="dkfix-x" data-dkfix-x="' +
              esc(id) +
              '" aria-label="閉じる">×</button></div>'
            );
          })
          .join("");
        Array.prototype.forEach.call(box.querySelectorAll("[data-dkfix-x]"), function (b) {
          b.onclick = function () {
            var m2 = _dkFixKiroku();
            delete m2[b.getAttribute("data-dkfix-x")];
            _dkFixKaku(m2);
            _dkFixObi();
          };
        });
        Array.prototype.forEach.call(box.querySelectorAll("[data-dkfix-okuru]"), function (b) {
          b.onclick = function () {
            var id2 = b.getAttribute("data-dkfix-okuru");
            var r2 = DB.filter(function (x) {
              return x.id === id2;
            })[0];
            if (!r2) {
              toast("この 行は もう 一覧に 在りません。× で 閉じてください。");
              return;
            }
            b.disabled = true;
            _dkFixOkuruSai(r2);
          };
        });
        _shiraseObi(box, m);
      }
      // ★請求書の 知らせ★ 2027-01-02 B6（紙 reports/daikome_kotoba_2027-01-01/sadame_b6_v10.md）
      //   直しで 外れた 請求書の 額の 数を、3つの 口（dk-fix-fare・dk_te_gyou_hazusu・dk_seikyu_shirase）の 返りから
      //   1つの 入れ物へ 足す。★行の id に 結ばない★＝行が 消えても・次の 直しが 走っても 残る。[×] まで 残る。
      //   入れ物＝_dkFixKiroku の 鍵「shirase:通し」。{n,n0}＝外した 数・{mi:true,ids}＝確かめられなかった 行。
      var _shiraseBan = 0;
      function _shiraseKagi() {
        return "shirase:" + Date.now() + ":" + (_shiraseBan += 1);
      }
      function _shiraseTasu(n, n0) {
        n = Number(n) || 0;
        if (!(n > 0)) return;
        var m = _dkFixKiroku();
        m[_shiraseKagi()] = { n: n, n0: Number(n0) || 0 };
        _dkFixKaku(m);
        _dkFixObi();
      }
      // 倉庫の 生の extra でも 手元の 行でも 同じ（ダイコメを 使わない 客の 行＝どちらも 無い＝呼ばない）
      function _dkTsunagari(x) {
        return !!(
          x &&
          (String(x.dk_ref == null ? "" : x.dk_ref).trim() ||
            String(x.dk_car == null ? "" : x.dk_car).trim())
        );
      }
      // 額を 消す 口（matsu）が 終わってから 1回 訊く。口が 転んでも 訊く
      function _seikyuShiraseAto(matsu, ids) {
        var yobu = function () {
          return _seikyuShirase(ids);
        };
        return Promise.resolve(matsu).then(yobu, yobu);
      }
      // ★知らせるだけの 口★（額は 何も 消さない）。moto＝［もう一度 確かめる］の 時の 前の 鍵
      async function _seikyuShirase(ids, moto) {
        var k = await _dkRpc("dk_seikyu_shirase", { p_ids: ids });
        var j = k.kind === "henji" && k.j && typeof k.j === "object" ? k.j : null;
        var ok = !!j && j.ok === true;
        var m = _dkFixKiroku();
        if (ok)
          (moto || []).forEach(function (x) {
            delete m[x];
          });
        else if (!moto) m[_shiraseKagi()] = { mi: true, ids: ids };
        _dkFixKaku(m);
        if (ok) _shiraseTasu(j.n, j.n0);
        else if (window.console && console.warn)
          console.warn("[dk_seikyu_shirase]", k.kind, j && j.reason, k.err);
        _dkFixObi();
      }
      var _shiraseSaiChu = false; // ［もう一度 確かめる］の 返事待ち
      function _shiraseObi(box, m) {
        var kazu = [];
        var mi = [];
        var n = 0;
        var n0 = 0;
        var ids = [];
        Object.keys(m).forEach(function (x) {
          if (m[x] && m[x].n) {
            kazu.push(x);
            n += m[x].n;
            n0 += m[x].n0 || 0;
          } else if (m[x] && m[x].mi) {
            mi.push(x);
            (m[x].ids || []).forEach(function (id) {
              if (ids.indexOf(id) < 0) ids.push(id);
            });
          }
        });
        function dasu(cls, ji, kagi) {
          var d = document.createElement("div");
          d.className = "dkfix-obi" + cls;
          d.innerHTML =
            '<div class="dkfix-ji">' +
            esc(ji) +
            '</div><button class="dkfix-x" aria-label="閉じる">×</button>';
          // 消すのは この 帯に 出ていた 分だけ（別の 画面が 後から 足した 分は 残す）
          d.querySelector(".dkfix-x").onclick = function () {
            var m2 = _dkFixKiroku();
            kagi.forEach(function (x) {
              delete m2[x];
            });
            _dkFixKaku(m2);
            _dkFixObi();
          };
          box.appendChild(d);
          return d;
        }
        if (n)
          dasu(
            " dkfix-shirase",
            "請求書を外しました（" + n + "件" + (n0 ? "・うち0円 " + n0 + "件" : "") + "）",
            kazu
          );
        if (mi.length) {
          var d = dasu("", "請求書の額が変わったか確かめられませんでした", mi);
          var b = document.createElement("button");
          b.className = "btn btn-sm dkfix-okuru";
          b.textContent = "もう一度 確かめる";
          b.disabled = _shiraseSaiChu;
          b.onclick = async function () {
            if (_shiraseSaiChu) return;
            _shiraseSaiChu = true;
            b.disabled = true;
            try {
              await _seikyuShirase(ids, mi);
            } finally {
              _shiraseSaiChu = false;
              _dkFixObi();
            }
          };
          d.insertBefore(b, d.querySelector(".dkfix-x"));
        }
      }
      async function deleteRow(id) {
        // 手で 足した 車つきの 行か（消す 前の 姿で 決める・TEGYOU）
        var teGyou =
          DB.filter(function (x) {
            return x.id === id && _teGyouKa(x);
          })[0] || null;
        // ダイコメに つながる 行か（消す 前の 姿・B6 の 知らせ）
        var tsunagari = DB.some(function (x) {
          return x.id === id && _dkTsunagari(x);
        });
        // ソフト削除（deleted_atを立てる＝後で復活可能）
        var d = await SB.from("meisai")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id);
        if (d.error) {
          cloudErr("明細削除", d.error);
          return;
        }
        DB = DB.filter(function (x) {
          return x.id !== id;
        });
        // 消した 行の 帯は 消す（押しても 何も 起きない 帯を 残さない）2026-10-14
        var mDk = _dkFixKiroku();
        if (mDk[id]) {
          _dkFixUriageNokosu(mDk, id); // 売上の 知らせは 残す（B6）
          delete mDk[id];
          _dkFixKaku(mDk);
        }
        closeModal();
        renderList();
        updatePayBadge();
        toast("削除しました");
        var teMatsu = teGyou ? _teGyouHazusu([id], [], [_teKagi(teGyou)]) : null;
        if (tsunagari) _seikyuShiraseAto(teMatsu, [id]);
      }
      // ★手で 足した 車つきの 行 → 事務所の 車ごとの 請求書★ 2026-12-13 TEGYOU v5.1（2歩目）
      //   司さん「代行請求書アプリの方を編集してもダイコメの事務所の方に反映されんど」。
      //   手の 行（dk_source・dk_ref 無し・dk_car 在り）を 足す・直す（金額/日付/車・戻す）・消す 時、保存が 済んだ 後に
      //   倉庫の rpc dk_te_gyou_hazusu を 呼び、その 車×日に 事務所が 入力で 打っていた 請求書の 額（seikyu_yen）を
      //   外す（最後に 直した 方が 勝つ）。結べる 業務が 無い・打っていない＝{ok:true,n:0}＝何も 出さない。
      //   ★黙らない★ 失敗は 全部 1つの 受け口（_teGyouKotae）で 読み、一覧の 頭に 1回の 呼びにつき 帯 1本
      //   （行の id に 結ばない＝行を 消しても 帯は 残る・読み込み直しても 残る・× で 閉じる）。
      var TE_GYOU_MATSU_MS = 20000;
      // ★駐車場代の 行か★（6番 2026-12-14・倉庫の daikome.dk_chusha と 同じ 決まり）
      //   司さん「建て替えて客に後から請求するから売上から引く必要はないやろ」＝立替＝事務所の 請求書の 額に 入らない。
      //   行き先が「駐車場代」ちょうど（前後の ★半角空白だけ★ 外す＝PG の btrim と 同じ。JS の trim は 全角も 外すので 使わない）
      function _teChushaJi(dest) {
        return String(dest == null ? "" : dest).replace(/^ +| +$/g, "") === "駐車場代";
      }
      function _teGyouKa(row) {
        return !!(
          row &&
          !row.dk_source &&
          !row.dk_ref &&
          String(row.dk_car == null ? "" : row.dk_car).trim() !== "" &&
          !_teChushaJi(row.行き先) // 駐車場代の 行は 請求書の 額に 入らない＝外さない（6番）
        );
      }
      // 帯に 出す 車×日（倉庫の 値 または 手元の 行）
      function _teKagi(row) {
        return {
          car: String(row.dk_car == null ? "" : row.dk_car).trim(),
          date: String(row.日付 || "").slice(0, 10),
        };
      }
