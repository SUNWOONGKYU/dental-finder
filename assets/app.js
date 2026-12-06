/* 덴탈 파인더 — 화면 동작 (의존성 없음) */
(function () {
  "use strict";

  var KEY = "df_compare";
  var MAX = 3;

  /* 목록 기본 정렬 1순위 — 유효 홈페이지가 있는 치과 먼저 (2026-12-06 사용자 지시)
     유효 = 주소가 있고, 깨진 도메인·접속 실패가 아니고, 인스타·유튜브·예약 링크만 걸린 주소가 아닐 것.
     카드에 data-home(1/0)이 있으면 그 값을 쓰고, 없으면 아래 목록으로 판단한다. */
  var HOME_IDS = "1 2 4 5 6 8 9 11 12 13 14 16 17 18 20 23 24 25 28 29 30 32 34 42 43 44 46 47 48 49 54 57 59 60 62 66 71 73 75 76 78 80 83 86 90 92 93 95 96 98 99 100 103 104 108 109 110 111 112 113 114 115 116 117 118 120 121 122 125 126 127 128 129 130 131 132 135 136 140 143 144 146 148 151 155 156 157 158 159 162 164 165 166 169 171 172 175 177 181 183 184 187 190 191 196 202 204 207 211 212 213 214 222 223 227 230 232 233 234 235 238 239 240 241 242 243 245 246 247 249 252 254 256 257 258 259 265 267 268 269 270 273 274 277 278 279 281 282 283 284 285 286 288 289 294 295 297 298 299 301 302 303 304 308 309 311 314 315 318 321 324 325 327 328 329 330 331 332 333 334 335 339 341 343 345 347 349 351 353 354 355 356 359 360 361 362 363 365 366 367 368 369 371 372 373 375 377 379 380 384 387 388 389 390 391 398 399 401 403 404 405 406 408 410 411 412 416 420 421 428 429 430 432 436 437 439 442 443 448 449 450 451 452 453 454 456 460 461 462 464 467 468 470 474 475 476 478 484 487 491 492 493 494 495 497 498 500 501 502 503 506 507 510 514 516 519 524 525 527 528 533 535 540 541 542 543 544 545 547 548 549 550 551 555 557 561 562 563 567 572 575 576 578 579 581 583 585 586 587 588 589 591 592 593 594 595 597 598 600 602 603 604 606 607 608 611 614 617 627 628 630 632 633 635 636 640 641 644 645 649 651 652 653 657 660 663 665 666 667 669 671 672 673 676 677 682 683 684 685 687 688 690 691 694 695 696 702 703 704 708 709 711 712 713 714 715 716 717 720 721 722 723 724 725 728 729 730 731 733 735 736 737 740 741 742 743 745 748 750 752 753 754 756 757 758 759 760 761 762 765 767 768 769 770 772 774 776 778 780 782 789 790 795 796 799 805 806 807 809 811 820 827 828 833 837 839 841 842 843 844 846 847 848 857 858 860 862 866 868 874 876 878 880 881 883 886 890 892 895 896 905 915 917 921 922 924 925 926 927 929 930 932 935 937 938 942 944 946 948 949 951 953 970 973 974 976 978 979 981 982 989 991 992 993 994 997 998 1000 1002 1003 1005 1006 1008 1011 1012 1015 1016 1017 1019 1022 1024 1027 1029 1030 1035 1036 1038 1040 1045 1048 1051 1052 1054 1056 1057 1058 1059 1061 1066 1067 1068 1069 1072 1075 1076 1077 1079 1081 1084 1085 1086 1087 1088 1089 1090 1093 1094 1096 1098 1105 1111 1120 1122 1123 1124 1129 1134 1136 1137 1142 1146 1148 1150 1157 1158 1161 1163 1164 1168 1171 1173 1178 1189 1200 1201";
  var HOME_OK = {};
  HOME_IDS.split(" ").forEach(function (k) { if (k) HOME_OK[k] = 1; });
  function hasHome(el) {
    if (el.dataset.home === "1") return 1;
    if (el.dataset.home === "0") return 0;
    var a = el.querySelector("h3 a");
    var id = a ? (a.getAttribute("href") || "").split("/")[2] : "";
    return HOME_OK[id] ? 1 : 0;
  }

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

  /* ---------------------------------------------------------------- 목록 필터 · 시간 검색
     설계(2026-12-05): 카드에 심은 data-h(요일별 시작·마감 분)로 시간 조건을 계산한다.
     새 페이지를 만들지 않고, 해석이 갈리는 말은 칩으로 보여 주고 한 번에 바꾸게 한다. */
  var form = document.getElementById("filters");
  if (form) {
    var cards = Array.prototype.slice.call(document.querySelectorAll("#clinic-list .clinic-card"));
    var countEl = document.getElementById("result-count");
    var emptyEl = document.getElementById("empty-state");
    var emptyMsg = document.getElementById("empty-msg");
    var summaryEl = document.getElementById("result-summary");
    var chipsEl = document.getElementById("query-chips");
    var dayEl = form.elements.day, closeEl = form.elements.close;
    var params = new URLSearchParams(location.search);
    var TIME = {}, STN = {};
    try { TIME = JSON.parse((document.getElementById("df-time-counts") || {}).textContent || "{}") || {}; } catch (e) { TIME = {}; }
    try { STN = JSON.parse((document.getElementById("df-stations") || {}).textContent || "{}") || {}; } catch (e) { STN = {}; }

    function spanOf(v) {
      if (!v) return null;
      var a = String(v).split("-"), o = parseInt(a[0], 10), c = parseInt(a[1], 10);
      if (isNaN(o) || isNaN(c) || (!o && !c)) return null;
      return { o: o, c: c };
    }
    /* 카드의 시간 숫자를 한 번만 풀어 둔다 (매 입력마다 문자열을 다시 파싱하지 않게) */
    cards.forEach(function (card) {
      var parts = (card.getAttribute("data-h") || "").split(",");
      card._d = parts.map(spanOf);
      card._sat = card._d[5] ? card._d[5].c : null;
      var wc = null;
      for (var i = 0; i < 5; i++) {
        if (card._d[i] && (wc === null || card._d[i].c > wc)) wc = card._d[i].c;
      }
      card._week = wc;
      card._sun = card.getAttribute("data-sunday") === "1";
      card._lunch = spanOf(card.getAttribute("data-ln"));
    });

    var DAY_LABEL = { week: "평일(월~금)", sat: "토요일", sun: "일요일", weekend: "주말(토·일)" };
    var WD = ["일", "월", "화", "수", "목", "금", "토"];
    var amMode = false;          // ‘3시’를 오전으로 볼지 (칩에서 전환)
    var qDay = "", qClose = 0;   // 검색어가 정한 요일·마감(검색어를 지우면 되돌린다)

    function hhmm(m) { return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); }
    function kst() {                          // 기기 시간대와 무관하게 한국 시간으로 계산
      var d = new Date();
      return new Date(d.getTime() + d.getTimezoneOffset() * 60000 + 9 * 3600000);
    }

    /* 질의 해석 — 요일·시각·역·주말·지금. 남은 말은 기존 부분일치 검색어로 쓴다. */
    function parseQuery(raw) {
      var out = { tokens: [], day: "", mins: 0, now: false, weekend: false, station: "", stationName: "",
                  notes: [], ambig: false };
      var s = " " + String(raw || "").toLowerCase() + " ";
      Object.keys(STN).forEach(function (nm) {
        if (s.indexOf(nm) >= 0) {
          out.station = STN[nm]; out.stationName = nm;
          s = s.split(nm).join(" ");
          out.notes.push({ text: "‘" + nm + "’ 소속 치과(교통편 신고 기준)" });
        }
      });
      if (/주말/.test(s)) { out.weekend = true; s = s.replace(/주말/g, " "); }
      if (/토요일|토욜/.test(s)) { out.day = "sat"; s = s.replace(/토요일|토욜/g, " "); }
      else if (/일요일/.test(s)) { out.day = "sun"; s = s.replace(/일요일/g, " "); }
      else if (/평일/.test(s)) { out.day = "week"; s = s.replace(/평일/g, " "); }
      if (/지금|영업\s*중|영업중|문\s*연|영업하는/.test(s)) {
        out.now = true; s = s.replace(/지금|영업\s*중|영업중|문\s*연|영업하는/g, " ");
      }

      var mm = s.match(/(\d{1,2})\s*(?::|시)\s*(\d{2}|\d{1,2})?\s*분?/);
      if (mm) {
        var h = parseInt(mm[1], 10), mi = mm[2] ? parseInt(mm[2], 10) : 0;
        var before = s.slice(Math.max(0, mm.index - 4), mm.index);
        if (h >= 1 && h <= 11) {
          if (/오전/.test(before) || amMode) { /* 오전 그대로 */ }
          else { h += 12; out.ambig = true; }
        }
        if (h <= 23 && mi <= 59) out.mins = h * 60 + mi;
        s = s.slice(0, mm.index) + " " + s.slice(mm.index + mm[0].length);
        if (out.ambig) out.notes.push({ text: "‘" + mm[1] + "시’를 오후 " + (h - 12) + "시(" + h + "시)로 이해했습니다",
                                        toggle: "am" });
      } else if (/오후/.test(s)) {
        out.mins = 720; s = s.replace(/오후/g, " ");
        out.notes.push({ text: "‘오후’를 12시(정오) 이후로 이해했습니다" });
      } else if (/저녁/.test(s)) {
        out.mins = 1080; s = s.replace(/저녁/g, " ");
        out.notes.push({ text: "‘저녁’을 18시 이후로 이해했습니다" });
      } else if (/밤/.test(s)) {
        out.mins = 1200; s = s.replace(/밤/g, " ");
        out.notes.push({ text: "‘밤’을 20시 이후로 이해했습니다" });
      } else if (/심야/.test(s)) {
        out.mins = 1260; s = s.replace(/심야/g, " ");
        out.notes.push({ text: "‘심야’를 21시 이후로 이해했습니다" });
      } else if (/야간|늦게/.test(s)) {
        out.mins = 1140; s = s.replace(/야간|늦게까지|늦게/g, " ");
        out.notes.push({ text: "‘야간·늦게’를 19시 이후로 이해했습니다" });
      }
      if (!out.day && out.mins) out.day = "sat";     // 시각만 말하면 토요일 기준(설계 4-2)
      if (out.weekend) {
        out.day = "";
        out.notes.push({ text: "‘주말’은 토요일+일요일입니다. 일요일 진료 치과는 모두 토요일도 진료합니다" });
      }
      out.tokens = s.split(/[\s,.·]+/).filter(function (w) {
        return w && !/^(이후|이전|까지|전|에|는|가|이|을|를|도|곳|쯤|분|사이|어디|있나요|있나|없나|있는|여는|문|연|진료|하는|치과|병원|근처|인근|주변|에서|에도|좀|해|주세요|보기|찾기|오전)$/.test(w);
      });
      return out;
    }

    /* 마감 기준 선택지 라벨에 전체 건수 — 사용자가 가능한 시각을 먼저 본다 */
    function relabelClose(day) {
      if (!closeEl) return;
      var table = day === "week" ? TIME.week : (day === "sat" || day === "weekend") ? TIME.sat : null;
      var keep = closeEl.value;
      var html = '<option value="">제한 없음</option>';
      [[12, "12시"], [14, "14시"], [15, "15시"], [16, "16시"], [17, "17시"], [18, "18시"],
       [19, "19시"], [20, "20시"], [21, "21시"]].forEach(function (x) {
        var n = table ? table[String(x[0] * 60)] : null;
        html += '<option value="' + x[0] + '">' + x[1] + ' 이후' + (n !== null && n !== undefined ? " (" + n + ")" : "") + "</option>";
      });
      closeEl.innerHTML = html;
      closeEl.disabled = !table;
      if (!table) {
        closeEl.innerHTML = day === "sun"
          ? '<option value="">일요일 시간은 공개자료에 없음</option>'
          : '<option value="">요일을 먼저 고르세요</option>';
      } else if (keep && /^\d+$/.test(keep)) {
        closeEl.value = keep;
      }
    }

    function chipsHtml(parsed, day, close) {
      var out = [];
      if (parsed.now) {
        var d = kst(), m = d.getHours() * 60 + d.getMinutes();
        out.push('<span class="query-chip">지금(' + WD[d.getDay()] + " " + hhmm(m) + ") 영업 중</span>");
      }
      if (parsed.notes.length) {
        parsed.notes.forEach(function (n) {
          out.push('<span class="query-chip">' + n.text +
            (n.toggle ? '<button type="button" data-ampm="1">' + (amMode ? "오후로 보기" : "오전으로 보기") + "</button>" : "") +
            "</span>");
        });
      }
      if (day && !parsed.day && !parsed.weekend && !parsed.now) {
        out.push('<span class="query-chip">' + DAY_LABEL[day] + " 선택</span>");
      }
      return out.join("");
    }

    function closeKey(day) {
      if (day === "sat") return card_sat;
      if (day === "week") return card_week;
      if (day === "weekend") return Math.max(card_sat, card_week);
      return card_sat;
    }
    function card_sat(c) { return c._sat === null ? -1 : c._sat; }
    function card_week(c) { return c._week === null ? -1 : c._week; }

    function value(name) {
      var el = form.elements[name];
      if (!el) return "";
      return (el.value || "").trim().toLowerCase();
    }

    var pageSize = 40, shown = pageSize;
    var moreBtn = document.getElementById("more-btn");
    if (moreBtn) moreBtn.addEventListener("click", function () { shown += 120; apply(); });

    var logTimer = null, lastLogged = "";
    function logSearch(total, day, close) {
      var payload = { keyword: (form.elements.q ? form.elements.q.value : "").trim(), filters: {}, result_count: total, source: "clinics" };
      var gu = value("gu"), treat = value("treat");
      if (gu) payload.filters.gu = gu;
      if (treat) payload.filters.treat = treat;
      if (day) payload.filters.day = day;
      if (close) payload.filters.close = String(close / 60);
      ["parking", "evening", "saturday", "sunday", "spec", "ct"].forEach(function (n) {
        if (form.elements[n] && form.elements[n].checked) payload.filters[n] = "1";
      });
      if (!payload.keyword && !Object.keys(payload.filters).length) return;
      var sig = JSON.stringify(payload);
      if (sig === lastLogged) return;
      lastLogged = sig;
      try {
        fetch("/api/search-log", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload), keepalive: true
        }).catch(function () {});
      } catch (e) {}
    }
    function scheduleLog(total, day, close) {
      clearTimeout(logTimer);
      logTimer = setTimeout(function () { logSearch(total, day, close); }, 1200);
    }

    var lastSortSig = null;
    function apply() {
      var gu = value("gu"), treat = value("treat"), qv = value("q");
      var parsed = parseQuery(qv);
      var nowInfo = null;
      if (parsed.now) {
        var d = kst(), wd = d.getDay(), mins = d.getHours() * 60 + d.getMinutes();
        nowInfo = { wd: wd, mins: mins };
      }
      /* 검색어가 정한 요일·마감은 검색어를 지우면 같이 풀린다(사용자가 직접 고른 값은 유지). */
      if (!parsed.day && !parsed.mins && !parsed.now && !parsed.weekend) {
        if (dayEl && qDay && dayEl.value === qDay) dayEl.value = "";
        if (closeEl && qClose && closeEl.value === String(qClose / 60)) closeEl.value = "";
        qDay = ""; qClose = 0;
      }
      var day = parsed.weekend ? "weekend" : (parsed.day || (dayEl ? dayEl.value : ""));
      if (nowInfo) day = nowInfo.wd === 0 ? "sun" : (nowInfo.wd === 6 ? "sat" : "week");
      var selClose = (closeEl && !closeEl.disabled && closeEl.value) ? (parseInt(closeEl.value, 10) || 0) * 60 : 0;
      /* 검색어가 정했던 마감값이 콤보에 남아 있으면, 그 검색어가 없는 질의에는 쓰지 않는다. */
      if (qClose && selClose === qClose && !parsed.mins) selClose = 0;
      var close = parsed.mins || selClose;
      if (parsed.day || parsed.mins) { qDay = day; qClose = close; }

      if (dayEl && day && day !== "weekend" && dayEl.value !== day && (parsed.day || parsed.now)) dayEl.value = day;
      if (closeEl) {
        relabelClose(day);
        if (close && close % 60 === 0) closeEl.value = String(close / 60);
      }

      var need = ["parking", "evening", "saturday", "sunday", "spec", "ct"].filter(function (n) {
        return form.elements[n] && form.elements[n].checked;
      });
      var shownTotal = 0, sundayOnly = false;
      cards.forEach(function (card) {
        var ok = true, r = null;
        if (gu && card.dataset.gu !== gu) ok = false;
        if (ok && treat && ("," + card.dataset.treat + ",").indexOf("," + treat + ",") < 0) ok = false;
        if (ok && parsed.station && ("," + (card.getAttribute("data-st") || "") + ",").indexOf("," + parsed.station + ",") < 0) ok = false;
        if (ok && parsed.tokens.length) {
          var hay = (card.dataset.search || "").toLowerCase();
          if (!parsed.tokens.every(function (w) { return hay.indexOf(w) >= 0; })) ok = false;
        }
        need.forEach(function (n) {
          if (!ok) return;
          if (n === "spec") { if (parseInt(card.dataset.spec, 10) < 1) ok = false; }
          else if (card.dataset[n] !== "1") ok = false;
        });
        if (ok && day === "sat") {
          if (card._sat === null) ok = false;
          else if (close && card._sat < close) ok = false;
        } else if (ok && day === "week") {
          if (card._week === null) ok = false;
          else if (close && card._week < close) ok = false;
        } else if (ok && day === "sun") {
          if (!card._sun) ok = false;
        } else if (ok && day === "weekend") {
          var satOk = card._sat !== null && (!close || card._sat >= close);
          if (!satOk && !card._sun) ok = false;
        }
        if (ok && nowInfo) {
          if (nowInfo.wd === 0) {
            ok = card._sun;                       // 일요일은 진료 여부만 (시간 없음)
            sundayOnly = true;
          } else {
            r = card._d[nowInfo.wd - 1];
            ok = !!r && r.o <= nowInfo.mins && nowInfo.mins < r.c &&
                 !(card._lunch && nowInfo.wd <= 5 && card._lunch.o <= nowInfo.mins && nowInfo.mins < card._lunch.c);
          }
        }
        card._ok = ok;
        if (ok) shownTotal++;
        if (ok && r && nowInfo) {
          var rem = r.c - nowInfo.mins;
          if (rem > 0 && rem <= 60) card.setAttribute("data-now", "마감 " + rem + "분 전");
          else card.removeAttribute("data-now");
        } else {
          card.removeAttribute("data-now");
        }
      });

      var sort = value("sort") || "info";
      var sortSig = sort + "|" + day;
      if (sortSig !== lastSortSig) {
        lastSortSig = sortSig;
        var parent = document.getElementById("clinic-list");
        var byName = function (a, b) { return (a.dataset.name || "").localeCompare(b.dataset.name || "", "ko"); };
        var cmp = function (x, y) {
          if (sort === "name") return byName(x, y);
          if (sort === "opened") return (y.dataset.opened || "").localeCompare(x.dataset.opened || "") || byName(x, y);
          if (sort === "parking_n") return ((parseInt(y.dataset.parkingN, 10) || 0) - (parseInt(x.dataset.parkingN, 10) || 0)) || byName(x, y);
          if (sort === "close") return (closeKey(day)(y) - closeKey(day)(x)) || byName(x, y);
          var h = hasHome(y) - hasHome(x);
          if (h) return h;
          return ((parseInt(y.dataset.info, 10) || 0) - (parseInt(x.dataset.info, 10) || 0)) || byName(x, y);
        };
        cards.slice().sort(cmp).forEach(function (c) { parent.appendChild(c); });
        cards = Array.prototype.slice.call(parent.children);   // DOM 순서(정렬 결과)를 다시 기준으로
      }

      /* 자르기는 정렬 뒤에 — 정렬 기준 상위가 먼저 보이게 (2026-12-05) */
      var seen = 0;
      cards.forEach(function (card) {
        if (!card._ok || seen >= shown) { card.hidden = true; return; }
        card.hidden = false;
        seen++;
      });
      if (moreBtn) {
        var rest = Math.max(0, shownTotal - seen);
        moreBtn.hidden = rest === 0;
        moreBtn.textContent = rest ? "더 보기 (" + rest + "곳 남음)" : "더 보기";
      }
      if (countEl) countEl.textContent = String(shownTotal);
      if (emptyEl) emptyEl.hidden = shownTotal !== 0;

      /* 결과 요약 한 줄 — 조건과 전체 건수를 함께 (미확인 제외를 밝힌다) */
      if (summaryEl) {
        var txt = "";
        if (nowInfo && sundayOnly) {
          var kd0 = kst();
          txt = "지금(" + WD[kd0.getDay()] + " " + hhmm(kd0.getHours() * 60 + kd0.getMinutes()) + ") · 일요일 진료가 확인된 치과 "
              + shownTotal + "곳 (일요일 시간은 공개자료에 없어 영업 여부는 알 수 없습니다)";
        } else if (nowInfo) {
          var kd = kst();
          txt = "지금(" + WD[kd.getDay()] + " " + hhmm(kd.getHours() * 60 + kd.getMinutes()) + ") 영업 중 " + shownTotal + "곳";
          if (shownTotal) txt += " · 60분 안에 마감하는 곳은 카드에 표시";
        } else if (day) {
          txt = (DAY_LABEL[day] || "") + (close ? " " + (close / 60) + "시 이후까지 진료하는" : "") + " 치과 " + shownTotal + "곳";
          var all = day === "week" ? (TIME.week || {})[String(close)] : day === "sat" ? (TIME.sat || {})[String(close)] : null;
          if (close && all && all > shownTotal) txt += " · 조건 없는 전체 " + all + "곳";
          if ((day === "sat" || day === "weekend") && TIME.satUnknown) txt += " · 토요일 시간 미확인 " + TIME.satUnknown + "곳은 제외";
          if (day === "sun") txt += " · 일요일 시간은 공개자료에 없음(진료 여부만)";
        } else if (shownTotal !== cards.length) {
          txt = "조건에 맞는 치과 " + shownTotal + "곳";
        }
        summaryEl.textContent = txt;
        summaryEl.hidden = !txt;
      }
      if (emptyMsg && shownTotal === 0) {
        if (nowInfo) {
          var kd2 = kst();
          emptyMsg.textContent = "지금(" + WD[kd2.getDay()] + " " + hhmm(kd2.getHours() * 60 + kd2.getMinutes()) +
            ") 문 연 치과가 조건 안에 없습니다. 요일·마감 시각을 바꾸거나 지역·역 조건을 풀어 보세요.";
        } else {
          var allN = day && close ? ((day === "week" ? TIME.week : TIME.sat) || {})[String(close)] : null;
          emptyMsg.textContent = (day ? (DAY_LABEL[day] || "") + (close ? " " + (close / 60) + "시 이후까지" : "") + " 진료하는 치과는 전체 " + (allN || 0) + "곳입니다. " : "") +
            "선택한 지역·역·검색어를 풀면 더 볼 수 있습니다.";
        }
      }

      if (chipsEl) {
        var ch = chipsHtml(parsed, day, close);
        if (chipsEl._sig !== ch) { chipsEl._sig = ch; chipsEl.innerHTML = ch; }
        chipsEl.hidden = !ch;
      }

      var sp = new URLSearchParams();
      [["gu", value("gu")], ["treat", value("treat")], ["q", value("q")], ["sort", sort],
       ["day", day], ["close", close ? String(close) : ""]].forEach(function (p) {
        if (p[1]) sp.set(p[0], p[1]);
      });
      need.forEach(function (n) { sp.set(n, "1"); });
      try {
        history.replaceState(null, "", location.pathname + (sp.toString() ? "?" + sp.toString() : ""));
      } catch (e) {}
      scheduleLog(shownTotal, day, close);
    }

    /* 입력은 120ms 디바운스 — 한 글자마다 1,202장을 훑지 않는다 */
    var inputTimer = null;
    function applySoon() {
      clearTimeout(inputTimer);
      inputTimer = setTimeout(apply, 120);
    }

    [["gu", "value"], ["treat", "value"], ["sort", "value"], ["day", "value"]].forEach(function (x) {
      var el = form.elements[x[0]];
      if (el && params.has(x[0])) el.value = params.get(x[0]);
    });
    if (closeEl && params.has("close")) {
      var pc = parseInt(params.get("close"), 10) || 0;
      if (pc > 24) pc = Math.floor(pc / 60);            // URL에는 분(900)으로 적힌다
      closeEl.value = String(pc);
    }
    ["parking", "evening", "saturday", "sunday", "spec", "ct"].forEach(function (name) {
      var el = form.elements[name];
      if (el && params.get(name) === "1") el.checked = true;
    });
    if (closeEl && params.has("close") && closeEl.value !== params.get("close")) {
      relabelClose(dayEl ? dayEl.value : "");
      var pc2 = parseInt(params.get("close"), 10) || 0;
      if (pc2 > 24) pc2 = Math.floor(pc2 / 60);
      closeEl.value = String(pc2);
    }

    form.addEventListener("change", function (e) {
      if (e.target === dayEl || e.target === closeEl) { qDay = ""; qClose = 0; }   // 사용자가 직접 고른 값
      apply();
    });
    form.addEventListener("input", function (e) {
      if (e.target.name === "q") applySoon();
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); apply(); });
    if (chipsEl) {
      chipsEl.addEventListener("click", function (e) {
        var b = e.target.closest("[data-ampm]");
        if (!b) return;
        amMode = !amMode;
        apply();
      });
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
    if (dayEl) relabelClose(dayEl.value);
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
