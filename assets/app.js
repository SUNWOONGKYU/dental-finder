/* 덴탈 파인더 — 화면 동작 (의존성 없음) */
(function () {
  "use strict";

  var KEY = "df_compare";
  var MAX = 3;

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }).slice(0, MAX) : [];
    } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
    paint();
  }
  function toggle(id) {
    var list = read();
    var i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else {
      if (list.length >= MAX) list.shift();
      list.push(id);
    }
    save(list);
  }

  function paint() {
    var list = read();
    document.querySelectorAll(".js-compare-count").forEach(function (el) {
      el.textContent = String(list.length);
    });
    document.querySelectorAll(".js-compare").forEach(function (btn) {
      var on = list.indexOf(btn.getAttribute("data-id")) >= 0;
      btn.classList.toggle("is-on", on);
      if (btn.dataset.label === undefined) btn.dataset.label = btn.textContent.trim();
      btn.textContent = on ? "관심 ✓" : btn.dataset.label;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var bar = document.querySelector("[data-compare-bar]");
    // 관심 치과 페이지에서는 같은 바로가기를 다시 보여 주지 않는다 (2026-12-05 검증)
    var onCompare = !!document.getElementById("df-data");
    if (bar) bar.hidden = list.length === 0 || onCompare;
    document.body.classList.toggle("has-compare", list.length > 0);
  }

  /* ---------------------------------------------------------------- 메뉴 */
  var menuBtn = document.querySelector("[data-menu]");
  var menuPanel = document.querySelector("[data-menu-panel]");
  if (menuBtn && menuPanel) {
    var setMenu = function (open) {
      menuPanel.hidden = !open;
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      menuBtn.textContent = open ? "✕" : "☰";
    };
    menuBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      setMenu(menuPanel.hidden);
    });
    // 메뉴 바깥 탭·ESC·다른 항목 이동이면 닫는다 (2026-12-05 검증)
    document.addEventListener("click", function (e) {
      if (menuPanel.hidden) return;
      if (e.target.closest("[data-menu-panel]") || e.target.closest("[data-menu]")) return;
      setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menuPanel.hidden) { setMenu(false); menuBtn.focus(); }
    });
    menuPanel.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 1020) setMenu(false);
    });
  }

  /* ---------------------------------------------------------------- 비교 버튼 */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest(".js-compare");
    if (btn) {
      e.preventDefault();
      toggle(btn.getAttribute("data-id"));
      return;
    }
    var copy = e.target.closest("[data-copy]");
    if (copy) {
      var url = location.href;
      var done = function () {
        var old = copy.dataset.label || copy.textContent;
        copy.dataset.label = old;
        copy.textContent = "복사됨 ✓";
        setTimeout(function () { copy.textContent = old; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () {});
      } else {
        done();
      }
    }
  });

  /* ---------------------------------------------------------------- 목록 필터 */
  var form = document.getElementById("filters");
  if (form) {
    var cards = Array.prototype.slice.call(document.querySelectorAll("#clinic-list .clinic-card"));
    var countEl = document.getElementById("result-count");
    var emptyEl = document.getElementById("empty-state");
    var params = new URLSearchParams(location.search);

    ["gu", "treat", "q", "sort"].forEach(function (name) {
      var el = form.elements[name];
      if (el && params.has(name)) el.value = params.get(name);
    });
    ["parking", "evening", "saturday", "sunday", "spec", "ct"].forEach(function (name) {
      var el = form.elements[name];
      if (el && params.get(name) === "1") el.checked = true;
    });

    function value(name) {
      var el = form.elements[name];
      if (!el) return "";
      return (el.value || "").trim().toLowerCase();
    }
    /* 목록이 길어 처음에는 40곳만 보이고 '더 보기'로 펼친다 */
    var pageSize = 40, shown = pageSize;
    var moreBtn = document.getElementById("more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("click", function () { shown += 120; apply(); });
    }

    /* 사이트 내 검색 기록 — 운영자 대시보드 전용. IP·쿠키는 보내지 않는다.
       타이핑이 멈춘 뒤 1.2초에 한 번만, 같은 검색은 다시 보내지 않는다. */
    var logTimer = null, lastLogged = "";
    function logSearch(total) {
      var payload = { keyword: (form.elements.q ? form.elements.q.value : "").trim(), filters: {}, result_count: total, source: "clinics" };
      var gu = value("gu"), treat = value("treat");
      if (gu) payload.filters.gu = gu;
      if (treat) payload.filters.treat = treat;
      ["parking", "evening", "saturday", "sunday", "spec", "ct"].forEach(function (n) {
        if (form.elements[n] && form.elements[n].checked) payload.filters[n] = "1";
      });
      if (!payload.keyword && !Object.keys(payload.filters).length) return;
      var sig = JSON.stringify(payload);
      if (sig === lastLogged) return;
      lastLogged = sig;
      try {
        fetch("/api/search-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          keepalive: true
        }).catch(function () {});
      } catch (e) {}
    }
    function scheduleLog(total) {
      clearTimeout(logTimer);
      logTimer = setTimeout(function () { logSearch(total); }, 1200);
    }

    function apply() {
      var gu = value("gu"), treat = value("treat"), q = value("q");
      var need = ["parking", "evening", "saturday", "sunday", "spec", "ct"].filter(function (n) {
        return form.elements[n] && form.elements[n].checked;
      });
      var shownTotal = 0;
      cards.forEach(function (card) {
        var ok = true;
        if (gu && card.dataset.gu !== gu) ok = false;
        if (ok && treat && ("," + card.dataset.treat + ",").indexOf("," + treat + ",") < 0) ok = false;
        if (ok && q) {
          // 카드에 보이는 글자가 아니라 그 치과에 실제로 해당하는 말만 (주차·예약·일요일·야간진료 등)
          var hay = (card.dataset.search || "").toLowerCase();
          if (!q.split(/\s+/).every(function (w) { return !w || hay.indexOf(w) >= 0; })) ok = false;
        }
        need.forEach(function (n) {
          if (!ok) return;
          if (n === "spec") { if (parseInt(card.dataset.spec, 10) < 1) ok = false; }
          else if (card.dataset[n] !== "1") ok = false;
        });
        card.hidden = !ok;
        if (ok) shownTotal++;
      });
      var limit = shown, shownEl;
      cards.forEach(function (card) {
        if (card.hidden) return;
        if (shownEl === undefined) shownEl = 0;
        if (shownEl >= limit) { card.hidden = true; return; }
        shownEl++;
      });
      if (moreBtn) {
        var rest = Math.max(0, shownTotal - limit);
        moreBtn.hidden = rest === 0;
        moreBtn.textContent = rest ? "더 보기 (" + rest + "곳 남음)" : "더 보기";
      }
      if (countEl) countEl.textContent = String(shownTotal);
      if (emptyEl) emptyEl.hidden = shownTotal !== 0;

      var sort = value("sort") || "info";
      if (sort) {
        var parent = document.getElementById("clinic-list");
        var byName = function (a, b) { return (a.dataset.name || "").localeCompare(b.dataset.name || "", "ko"); };
        cards.slice().sort(function (a, b) {
          if (sort === "name") return byName(a, b);
          if (sort === "opened") return (b.dataset.opened || "").localeCompare(a.dataset.opened || "") || byName(a, b);
          if (sort === "opened_asc") return (a.dataset.opened || "").localeCompare(b.dataset.opened || "") || byName(a, b);
          if (sort === "parking_n") return ((parseInt(b.dataset.parkingN, 10) || 0) - (parseInt(a.dataset.parkingN, 10) || 0)) || byName(a, b);
          if (sort === "info") return ((parseInt(b.dataset.info, 10) || 0) - (parseInt(a.dataset.info, 10) || 0)) || byName(a, b);
          return ((parseInt(b.dataset[sort], 10) || 0) - (parseInt(a.dataset[sort], 10) || 0)) || byName(a, b);
        }).forEach(function (c) { parent.appendChild(c); });
      }

      var sp = new URLSearchParams();
      [["gu", value("gu")], ["treat", value("treat")], ["q", value("q")], ["sort", sort]].forEach(function (p) {
        if (p[1]) sp.set(p[0], p[1]);
      });
      need.forEach(function (n) { sp.set(n, "1"); });
      try {
        history.replaceState(null, "", location.pathname + (sp.toString() ? "?" + sp.toString() : ""));
      } catch (e) {}
      scheduleLog(shownTotal);
    }

    var advBtn = document.querySelector("[data-adv]");
    var toggles = form.querySelector(".toggles");
    if (advBtn && toggles && window.matchMedia("(max-width: 520px)").matches) {
      toggles.classList.add("is-collapsed");
      advBtn.setAttribute("aria-expanded", "false");
      advBtn.innerHTML = '상세 필터 <span aria-hidden="true">▾</span>';
      advBtn.addEventListener("click", function () {
        var open = toggles.classList.toggle("is-collapsed");
        advBtn.setAttribute("aria-expanded", open ? "false" : "true");
        advBtn.innerHTML = '상세 필터 <span aria-hidden="true">' + (open ? "▾" : "▴") + "</span>";
      });
    }
    form.addEventListener("change", apply);
    form.addEventListener("input", function (e) {
      if (e.target.name === "q") apply();
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); apply(); });
    apply();
  }

  /* ---------------------------------------------------------------- 치과 상세 · 공식 브리핑 섹션
     승인된 브리핑이 있는 치과에서만 섹션이 나타난다(없으면 조용히 숨김). */
  var bpSlot = document.querySelector("[data-briefing-slot]");
  if (bpSlot) {
    (function () {
      var cid = bpSlot.getAttribute("data-clinic-id");
      var cname = bpSlot.getAttribute("data-clinic-name") || "이 치과";
      function esc(s) {
        return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
      }
      fetch("/api/briefings?clinic_id=" + encodeURIComponent(cid) + "&limit=20")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var rows = (d && d.rows) || [];
          if (!rows.length) return;
          bpSlot.innerHTML = "<h2>공식 브리핑</h2>" +
            '<p class="srcline">' + esc(cname) + "이 직접 올리고 운영자가 팩트 심사를 통과한 글입니다. 근거 출처와 확인일을 함께 표시합니다.</p>" +
            rows.map(function (b) {
              return '<article class="bp-card bp-in-clinic">' +
                '<div class="bp-head"><span class="bst st-approved">팩트 심사 통과 · 확인일 ' + esc(String(b.verified_on || "").slice(0, 10)) + "</span>" +
                '<span class="bp-dist">' + esc(b.author_name || "") + (b.author_title ? " · " + esc(b.author_title) : "") + "</span></div>" +
                "<h3>" + esc(b.title) + "</h3>" +
                '<div class="bp-body">' + esc(b.body).replace(/\n/g, "<br>") + "</div>" +
                '<div class="bp-foot"><span class="bp-src">출처 <a href="' + esc(b.source_url || "#") + '" target="_blank" rel="noopener nofollow">' +
                esc(String(b.source_url || "").replace(/^https?:\/\//, "").slice(0, 48)) + "</a></span>" +
                '<a class="bp-clinic" href="/briefings/">공식 브리핑 전체 보기 →</a></div></article>';
            }).join("");
          bpSlot.hidden = false;
        })
        .catch(function () {});
    })();
  }

  /* ---------------------------------------------------------------- 비교 페이지 */
  var dataEl = document.getElementById("df-data");
  if (dataEl) {
    var DATA = {};
    try { JSON.parse(dataEl.textContent).forEach(function (c) { DATA[c.id] = c; }); } catch (e) {}

    var ROWS = [
      ["지역", function (c) { return c.gu + " " + c.dong; }],
      ["종별", function (c) { return c.type; }],
      ["주소", function (c) { return c.addr; }],
      ["전화", function (c) { return c.phone; }],
      ["평일 진료", function (c) { return c.weekday || c.hours; }],
      ["토요일", function (c) { return dayOf(c, "토"); }],
      ["일요일", function (c) { return c.sun || "미제공"; }],
      ["공휴일", function (c) { return c.holi || "미제공"; }],
      ["점심시간", function (c) { return c.lunch; }],
      ["휴진일", function (c) { return c.closed; }],
      ["의사 수", function (c) { return c.doctors + "명"; }],
      ["전문의", function (c) { return c.spec + "명"; }],
      ["보유 장비", function (c) { return c.equipment; }],
      ["주차", function (c) { return c.parking; }],
      ["가까운 역", function (c) { return c.transit; }],
      ["진료과목", function (c) { return c.treats; }],
      ["정보 기준일", function (c) { return c.asof; }]
    ];
    function dayOf(c, label) {
      for (var i = 0; i < c.week.length; i++) if (c.week[i][0] === label) return c.week[i][1];
      return "아직 정보 없음";
    }

    function render() {
      var ids = read().filter(function (id) { return DATA[id]; });
      var picks = document.getElementById("compare-picks");
      var empty = document.getElementById("compare-empty");
      var wrap = document.getElementById("compare-table-wrap");
      var head = document.getElementById("compare-head");
      var bodyEl = document.getElementById("compare-body");
      if (!picks) return;

      picks.innerHTML = ids.map(function (id) {
        return '<span class="pick">' + DATA[id].name +
          '<button type="button" data-remove="' + id + '" aria-label="' + DATA[id].name + ' 빼기">✕</button></span>';
      }).join("");

      if (!ids.length) {
        empty.hidden = false;
        wrap.hidden = true;
        return;
      }
      empty.hidden = true;
      wrap.hidden = false;

      var h = '<tr><th scope="col">항목</th>';
      ids.forEach(function (id) {
        h += '<th scope="col"><a href="/clinic/' + id + '/">' + DATA[id].name + "</a></th>";
      });
      h += "</tr>";
      head.innerHTML = h;

      bodyEl.innerHTML = ROWS.map(function (row) {
        return "<tr><th scope='row'>" + row[0] + "</th>" + ids.map(function (id) {
          var v = row[1](DATA[id]);
          return "<td>" + escapeHtml(String(v)) + "</td>";
        }).join("") + "</tr>";
      }).join("");

      // 표를 채운 뒤 넘침을 재야 한다 (2026-12-05: 비어 있을 때 재서 힌트가 늘 숨겨지던 문제)
      var hint = document.querySelector("[data-compare-hint]");
      if (hint) hint.hidden = wrap.scrollWidth <= wrap.clientWidth + 4;
    }
    function escapeHtml(s) {
      return s.replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    }
    document.addEventListener("click", function (e) {
      var rm = e.target.closest("[data-remove]");
      if (rm) {
        e.preventDefault();
        var list = read().filter(function (x) { return x !== rm.getAttribute("data-remove"); });
        save(list);
        render();
      }
    });
    render();
  }

  /* ---------------------------------------------------------------- 탭바 */
  var path = location.pathname;
  var tabKey = path === "/" ? "home"
    : path.indexOf("/clinic") === 0 || path.indexOf("/area") === 0 ? "clinics"
    : path.indexOf("/treatments") === 0 ? "treatments"
    : path.indexOf("/qna") === 0 || path.indexOf("/guide") === 0 || path.indexOf("/community") === 0 ? "qna"
    : path.indexOf("/compare") === 0 ? "compare" : "";
  document.querySelectorAll(".tabbar a").forEach(function (a) {
    if (a.dataset.tab === tabKey) a.classList.add("is-active");
  });

  paint();
})();
