      // 倉庫の 生の 行（extra）から 前の 車×日（p_mae）を 取る＝手元の 一覧の 値は 使わない（v5.1 X2）
      function _teKuraMae(kura) {
        var ex = kura && kura.extra && typeof kura.extra === "object" ? kura.extra : {};
        if (ex.dk_source || ex.dk_ref) return null;
        if (_teChushaJi(kura.destination)) return null; // 前が 駐車場代＝前の 車×日の 請求書の 額に 入っていなかった（6番）
        var car = String(ex.dk_car == null ? "" : ex.dk_car).trim();
        var date = String(kura.date || "").slice(0, 10);
        if (!car || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
        return { car: car, date: date };
      }
      function _teGyouNa(kagi) {
        var mita = {};
        return kagi
          .filter(function (k) {
            if (!k || !k.car) return false;
            var s = k.car + "|" + k.date;
            if (mita[s]) return false;
            mita[s] = true;
            return true;
          })
          .map(function (k) {
            return k.car + " " + (k.date ? mdShort(k.date) : "");
          })
          .join("・");
      }
      var _teGyouBan = 0;
      async function _teGyouHazusu(ids, mae, kagi) {
        var na = _teGyouNa((kagi || []).concat(mae || []));
        var yobi = "te:" + Date.now() + ":" + (_teGyouBan += 1); // 呼び 1回に 帯 1本
        return _teGyouKotae(
          yobi,
          na,
          await _dkRpc("dk_te_gyou_hazusu", { p_ids: ids, p_mae: mae || [] })
        );
      }
      // ダイコメの 倉庫の 口を 1回 呼び、結果を {kind, j, err} で 返す（投げない）
      async function _dkRpc(name, args) {
        try {
          if (!SB || typeof SB.rpc !== "function") return { kind: "buhin" };
          var ses = await SB.auth.getSession(); // 鍵は 毎回 取り直す
          var tok = ses && ses.data && ses.data.session && ses.data.session.access_token;
          if (!tok || !kagiMon(tok)) {
            if (!tok && LOGGED_IN_ID) kagiKireta();
            return { kind: "login" };
          }
          var ctl = typeof AbortController === "function" ? new AbortController() : null;
          var q = SB.rpc(name, args);
          if (ctl && q && typeof q.abortSignal === "function") q = q.abortSignal(ctl.signal);
          var tm;
          var r = await Promise.race([
            Promise.resolve(q),
            new Promise(function (res) {
              tm = setTimeout(function () {
                if (ctl) ctl.abort();
                res({ _matta: true });
              }, TE_GYOU_MATSU_MS);
            }),
          ]);
          clearTimeout(tm);
          if (!r || r._matta) return { kind: "todoku" };
          if (r.error) return { kind: "todoku", err: r.error.message };
          return { kind: "henji", j: r.data };
        } catch (e) {
          return { kind: "todoku", err: e && e.message };
        }
      }
      // ★受け口★ 成功は j.ok===true の 時だけ（知らない 形は 全部 失敗の 側）
      function _teGyouYomu(k) {
        var KAKUNIN =
          "この 車・日に 事務所が 請求書の 額を 打っていたら、ダイコメの「入力」で 請求書の 欄を 確かめてください。";
        var HAZUSENU = "事務所が 入力の 画面で 打っていた 請求書の 額を 外せませんでした";
        if (k.kind === "buhin")
          return {
            dame: true,
            ji:
              HAZUSENU + "（画面の 部品が 読めません）。画面を 読み込み直してください。" + KAKUNIN,
          };
        if (k.kind === "login")
          return {
            dame: true,
            ji: HAZUSENU + "（ログインが 切れていました）。ログインし直してください。" + KAKUNIN,
          };
        if (k.kind === "todoku")
          return {
            dame: true,
            ji:
              "事務所に 届いたか 分かりません（通信が 切れたか 返事が 来ませんでした）。" + KAKUNIN,
          };
        var j = k.j && typeof k.j === "object" ? k.j : null;
        var r = j && typeof j.reason === "string" ? j.reason : "";
        var n = Number(j && j.n) || 0;
        var n0 = Number(j && j.n0) || 0;
        if (j && j.ok === true) return { dame: false, n: n, n0: n0 };
        if (r === "old_name")
          return {
            dame: true,
            n: n,
            n0: n0,
            ji: "車の名前が変わっています。請求書アプリを開き直して車を選び直してください",
          };
        if (r === "off")
          return { dame: true, ji: HAZUSENU + "（ダイコメの 会社が 止まっています）。" + KAKUNIN };
        if (r === "no_company" || r === "no_user")
          return { dame: true, ji: HAZUSENU + "（ダイコメの 会社が 見つかりません）。" + KAKUNIN };
        if (r === "error")
          return {
            dame: true,
            ji: HAZUSENU + "（事務所で 失敗しました・何も 変わっていません）。" + KAKUNIN,
          };
        return { dame: true, ji: "事務所から 分からない 返事が 来ました。" + KAKUNIN };
      }
      function _teGyouKotae(yobi, na, k) {
        var y = _teGyouYomu(k);
        // 外した 時は 知らせる（11-15 司さん：黙って 現金を 変えない・0円は 字で 分ける）＝1つの 入れ物へ（B6）
        _shiraseTasu(y.n, y.n0);
        if (!y.dame) return y;
        var m = _dkFixKiroku();
        m[yobi] = {
          shirase: false,
          ji: y.ji,
          na: na,
          at: new Date().toISOString(),
        };
        _dkFixKaku(m);
        _dkFixObi();
        if (window.console && console.warn)
          console.warn("[dk_te_gyou_hazusu]", na, k && k.kind, k && k.j && k.j.reason, k && k.err);
        return y;
      }

      /* ===================================================================
      会社マスタ（チェック / ドラッグ / 幅）
      =================================================================== */
      function renderMaster() {
        refreshCompanySelects();
        var box = document.getElementById("masterBody");
        var names = Object.keys(MASTER).filter(function (n) {
          return MASTER[n].account_id === CURRENT_ACCOUNT;
        });
        box.innerHTML = names
          .map(function (co) {
            return masterCardHTML(co);
          })
          .join("");
        attachSwipeHandlers();
        attachDndTouch();
      }
      // タッチ並べ替え（Exallyのseikyusyo/mitsumoriyoと同じ方式：取っ手touchstart→指の下の項目を
      // ハイライト→touchendでその位置に差し込む）。HTML5 draggableはPCのみ動くのでスマホ用にこれを併設。
      // タッチ並べ替え（Exally給料明細 kyuuryoumeisai と同じ「見せ方」に統一）：
      // 取っ手⠿をつかむと半透明＋少し縮小、ドラッグ中は他の項目がリアルタイムでズレて着地点が見える
      // （DOMを実際に動かしてライブプレビュー）。指を離した順番で確定。ドラッグ中はページスクロールを固定。
      function attachDndTouch() {
        document.querySelectorAll("#scr-settings .dnd-list").forEach(function (list) {
          if (list._dndWired) return; // 再描画ごとにlistは作り直されるので毎回新規配線
          list._dndWired = true;
          var co = list.getAttribute("data-co");
          var dragEl = null;
          function itemUnder(y) {
            var found = null;
            list.querySelectorAll(".dnd-item").forEach(function (el) {
              var r = el.getBoundingClientRect();
              if (y >= r.top && y <= r.bottom) found = el;
            });
            return found;
          }
          list.addEventListener(
            "touchstart",
            function (e) {
              var grip = e.target.closest(".dnd-grip");
              if (!grip) return;
              dragEl = grip.closest(".dnd-item");
              if (!dragEl) return;
              dragEl.classList.add("dragging");
              document.body.style.overflow = "hidden"; // ドラッグ中はページを動かさない
              e.stopPropagation(); // 親のスワイプ削除を発火させない
            },
            { passive: true }
          );
          list.addEventListener(
            "touchmove",
            function (e) {
              if (!dragEl) return;
              e.preventDefault();
              var y = e.touches[0].clientY;
              var target = itemUnder(y);
              if (target && target !== dragEl) {
                var r = target.getBoundingClientRect();
                // 指が対象の上半分なら前へ、下半分なら後ろへ＝つかんだ項目をその場に差し込む（ライブ移動）
                if (y < r.top + r.height / 2) list.insertBefore(dragEl, target);
                else list.insertBefore(dragEl, target.nextSibling);
              }
            },
            { passive: false }
          );
          function end() {
            if (!dragEl) return;
            dragEl.classList.remove("dragging");
            document.body.style.overflow = "";
            dragEl = null;
            // 画面上の並びをそのまま確定
            var keys = [];
            list.querySelectorAll(".dnd-item").forEach(function (el) {
              keys.push(el.dataset.key);
            });
            MASTER[co].items = keys;
            saveMaster();
            reopen(co);
          }
          list.addEventListener("touchend", end);
          list.addEventListener("touchcancel", end);
        });
      }
      // iOSメール式：会社の行を左スワイプ → 赤い「削除」を表示 → タップで削除
      function attachSwipeHandlers() {
        var OPEN = -86,
          TH = -42;
        // 会社マスタ・一覧の両方（.swipe-content を持つもの全部）にスワイプ削除を付与
        document.querySelectorAll(".swipe-content").forEach(function (content) {
          if (content._sw) return;
          content._sw = true;
          var startX = 0,
            startY = 0,
            dx = 0,
            dragging = false,
            decided = false,
            horiz = false;
          function opened() {
            return content.classList.contains("swipe-open");
          }
          function setX(x) {
            content.style.transform = "translateX(" + x + "px)";
          }
          function closeOthers() {
            document.querySelectorAll(".swipe-content.swipe-open").forEach(function (c) {
              if (c !== content) {
                c.classList.remove("swipe-open");
                c.style.transform = "translateX(0)";
              }
            });
          }
          content.addEventListener(
            "touchstart",
            function (e) {
              if (e.touches.length > 1) {
                dragging = false;
                return;
              }
              // 会社マスタは「開いて編集中」のときはスワイプ削除を無効化（編集の邪魔をしない）。
              // 閉じている（会社名だけ）ときだけ左スワイプ削除を有効にする。
              if (content.querySelector(".master-co-body.open")) {
                dragging = false;
                return;
              }
              // フォーム部品・チップ・ドラッグ項目の操作は妨げない
              if (e.target.closest("input,select,textarea,button,.dnd-item,.chip")) {
                dragging = false;
                return;
              }
              startX = e.touches[0].clientX;
              startY = e.touches[0].clientY;
              dx = opened() ? OPEN : 0;
              dragging = true;
              decided = false;
              horiz = false;
              content.classList.add("swiping");
            },
            { passive: true }
          );
          content.addEventListener(
            "touchmove",
            function (e) {
              if (!dragging) return;
              var ddx = e.touches[0].clientX - startX;
              var ddy = e.touches[0].clientY - startY;
              if (!decided && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) {
                decided = true;
                horiz = Math.abs(ddx) > Math.abs(ddy);
                if (horiz) closeOthers();
              }
              if (decided && horiz) {
                e.preventDefault();
                var base = opened() ? OPEN : 0;
                dx = Math.max(OPEN, Math.min(0, base + ddx));
                setX(dx);
              }
            },
            { passive: false }
          );
          function end() {
            if (!dragging) return;
            dragging = false;
            content.classList.remove("swiping");
            if (!horiz) return;
            if (dx < TH) {
              content.classList.add("swipe-open");
              setX(OPEN);
            } else {
              content.classList.remove("swipe-open");
              setX(0);
            }
          }
          content.addEventListener("touchend", end);
          content.addEventListener("touchcancel", end);
          // 開いた状態でタップ → 展開させずに閉じる
          content.addEventListener(
            "click",
            function (e) {
              if (opened()) {
                e.stopPropagation();
                e.preventDefault();
                content.classList.remove("swipe-open");
                setX(0);
              }
            },
            true
          );
        });
      }
