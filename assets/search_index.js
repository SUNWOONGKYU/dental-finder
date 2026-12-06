/* 검색 최적화 지수 — 회원 전용 화면 (2026-12-05, 12-06 명칭 변경)
 *
 * 로그인 세션은 공식 브리핑 화면과 같은 키(df_portal_session)를 쓴다.
 * 데이터는 로그인 토큰으로만 portal_search_index_member / portal_search_index_answers 를 부른다.
 * 질문 문구는 서버가 내려주지 않는다(문항 번호·묶음만). 표기는 모두 ‘건/항목 수’다.
 */
(function () {
  "use strict";
  var SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
  var ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";
  var PORTAL = "dental-finder";
  var SESSION_KEY = "df_portal_session";
  var GROUPS = {
    region: "지역·역세권", treatment: "핵심 진료", condition: "시간·상황",
    specialist: "전문의·신뢰", cost: "비용·안전·응급"
  };
  var COLORS = ["#0E6B5F", "#3B4C9A", "#B4532A", "#7A4B8C", "#2C7C8A"];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function readSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      return s && s.access_token ? s : null;
    } catch (e) { return null; }
  }
  function writeSession(s) {
    try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }
  function headers(token) {
    return { apikey: ANON_KEY, Authorization: "Bearer " + (token || ANON_KEY), "Content-Type": "application/json" };
  }
  function refresh(s) {
    if (!s || !s.refresh_token) return Promise.reject(new Error("expired"));
    return fetch(SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: headers(), body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.access_token) { writeSession(null); throw new Error("expired"); }
      var n = { access_token: j.access_token, refresh_token: j.refresh_token || s.refresh_token,
        expires_at: Date.now() + ((j.expires_in || 3600) * 1000),
        email: (j.user && j.user.email) || s.email, user_id: j.user && j.user.id };
      writeSession(n);
      return n;
    });
  }
  function freshToken() {
    var s = readSession();
    if (!s) return Promise.resolve(null);
    if (s.expires_at && s.expires_at - 60000 > Date.now()) return Promise.resolve(s.access_token);
    return refresh(s).then(function (n) { return n.access_token; }).catch(function () { return null; });
  }
  function rpc(fn, args, token) {
    return fetch(SUPABASE_URL + "/rest/v1/rpc/" + fn, {
      method: "POST", headers: headers(token), body: JSON.stringify(args || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = { message: t }; }
        if (!r.ok) throw new Error((j && (j.message || j.hint)) || ("오류 " + r.status));
        return j;
      });
    });
  }
  function shortModel(m) { return ((m.display_name || m.model_key || "").split("(")[0] || m.model_key || "").trim(); }
  function modelMap(models) {
    var o = {}; (models || []).forEach(function (m) { o[m.model_key] = m; }); return o;
  }
  function gate(msg) {
    var g = $("[data-si-gate]");
    if (!g) return;
    g.hidden = false;
    if (msg) {
      var p = $("p", g);
      if (p) p.innerHTML = esc(msg);
    }
    $("[data-si-app]").hidden = true;
    $("[data-si-sum]").hidden = true;
    $("[data-si-state]").hidden = true;
  }

  function charts(runs, models, clinics) {
    var chron = runs.slice().reverse();
    if (!chron.length) return "";

    function label(k) {
      var m = models.filter(function (x) { return x.model_key === k; })[0];
      return m ? shortModel(m) : k;
    }

    function lineChart(field, denom, title, cap) {
      var latest = chron[chron.length - 1] || {};
      var N = latest.model_count || models.length || 2;
      var max = denom * N;
      var leaders = (latest[field] || []).slice(0, 5);
      var byRun = {};
      chron.forEach(function (r) {
        var o = {};
        (r[field] || []).forEach(function (x) { o[x.clinic_id] = x.count; });
        byRun[r.run_no] = o;
      });
      var W = 720, H = 230, L = 46, R = 12, T = 16, B = 34, iw = W - L - R, ih = H - T - B;
      var n = chron.length;
      function px(i) { return L + (n > 1 ? iw * (i + 0.5) / n : iw / 2); }
      function py(v) { return T + ih - (ih * v / max); }
      var grid = "", lines = "", legend = "";
      for (var k = 0; k <= 4; k++) {
        var v = max * k / 4, y = py(v);
        grid += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1) + '" stroke="#EDF2F0"/>';
        grid += '<text x="' + (L - 5) + '" y="' + (y + 3).toFixed(1) + '" font-size="9" text-anchor="end" fill="#888">' + Math.round(v) + '</text>';
      }
      leaders.forEach(function (c, ci) {
        var pts = [];
        chron.forEach(function (r, i) {
          var val = byRun[r.run_no][c.clinic_id];
          if (typeof val === "number") pts.push([px(i), py(val)]);
        });
        if (!pts.length) return;
        if (pts.length > 1) {
          lines += '<polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") +
            '" fill="none" stroke="' + COLORS[ci % COLORS.length] + '" stroke-width="2.2"/>';
        }
        pts.forEach(function (p) {
          lines += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.4" fill="' + COLORS[ci % COLORS.length] +
            '"><title>' + esc(c.clinic_name) + ' ' + (byRun[chron[0].run_no][c.clinic_id] || 0) + '건</title></circle>';
        });
        legend += '<span><i style="background:' + COLORS[ci % COLORS.length] + '"></i>' + esc(c.clinic_name) + '</span>';
      });
      var xlab = chron.map(function (r, i) {
        return '<text x="' + px(i).toFixed(1) + '" y="' + (H - 14) + '" font-size="10" text-anchor="middle" fill="#666">' + r.run_no + '회</text>';
      }).join("");
      return '<div class="si-chart"><h3>' + title + '</h3><p class="cap">' + cap + '</p>' +
        '<div class="si-legend">' + legend + '</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + title + '">' +
        grid + lines + xlab + '</svg></div>';
    }

    // 모델별 답변 언급 건수 — 진단용(전체 50문 중 이름이 나온 답변 수)
    var keys = models.map(function (m) { return m.model_key; });
    chron.forEach(function (r) {
      Object.keys(r.model_totals || {}).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    });
    var W = 720, H = 210, L = 46, R = 12, T = 16, B = 34, iw = W - L - R, ih = H - T - B;
    var n = chron.length;
    function px(i) { return L + (n > 1 ? iw * (i + 0.5) / n : iw / 2); }
    function py(v) { return T + ih - (ih * v / 50); }
    var gw = iw / n, bw = Math.min(30, (gw * 0.72) / Math.max(1, keys.length));
    var bars = "", grid = "";
    for (var k = 0; k <= 4; k++) {
      var v = 50 * k / 4, y = py(v);
      grid += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1) + '" stroke="#EDF2F0"/>';
      grid += '<text x="' + (L - 5) + '" y="' + (y + 3).toFixed(1) + '" font-size="9" text-anchor="end" fill="#888">' + v + '</text>';
    }
    chron.forEach(function (r, gi) {
      keys.forEach(function (key, mi) {
        var c = (r.model_totals && r.model_totals[key]) || 0;
        var x = L + gw * gi + gw / 2 - (bw * keys.length) / 2 + mi * bw;
        var y = py(c);
        bars += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (bw - 2).toFixed(1) +
          '" height="' + (T + ih - y).toFixed(1) + '" rx="3" fill="' + COLORS[mi % COLORS.length] + '"><title>' +
          esc(label(key)) + ' ' + c + '건</title></rect>';
        bars += '<text x="' + (x + (bw - 2) / 2).toFixed(1) + '" y="' + (y - 3).toFixed(1) + '" font-size="9" text-anchor="middle" fill="#555">' + c + '</text>';
      });
    });
    var xlab = chron.map(function (r, i) {
      return '<text x="' + px(i).toFixed(1) + '" y="' + (H - 14) + '" font-size="10" text-anchor="middle" fill="#666">' + r.run_no + '회</text>';
    }).join("");
    var legend = keys.map(function (k, i) {
      return '<span><i style="background:' + COLORS[i % COLORS.length] + '"></i>' + esc(label(k)) + '</span>';
    }).join("");
    var modelBars = '<div class="si-chart"><h3>모델별 답변 언급 건수</h3>' +
      '<p class="cap">회차마다 각 모델 50문 중 치과 이름이 나온 답변 수(진단용, 최대 50건).</p>' +
      '<div class="si-legend">' + legend + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="모델별 답변 언급 건수">' +
      grid + bars + xlab + '</svg></div>';

    // SEO — 1층 12건 중 충족 건수(최신 회차 상위 5곳, 총 30건 기준)
    var top = (clinics || []).slice().sort(function (a, b) { return b.seo_checked - a.seo_checked; }).slice(0, 5);
    var seoBars = '<div class="si-chart"><h3>SEO 1층 충족 건수</h3>' +
      '<p class="cap">최신 회차 상위 5곳 · 1층 12건 중 <b>조건을 충족한</b> 건수 (총 30건 기준 · 2·3층 18건 크롤러 연동 대기)</p>' +
      top.map(function (c) {
        var pc = Math.round(100 * c.seo_checked / 12);
        return '<div class="si-seobar"><span>' + esc(c.clinic_name) + '</span>' +
          '<div class="si-hbar"><i style="width:' + pc + '%"></i></div>' +
          '<b>' + c.seo_checked + '/12건 충족</b></div>';
      }).join("") + '</div>';

    return lineChart("geo_leaders", 35, "GEO 언급 건수 추이",
             "추천형 35문 × 모델 N건 중 이름이 나온 건수. 상위 5곳.") +
           lineChart("aeo_leaders", 15, "AEO 언급 건수 추이",
             "질문형 15문 × 모델 N건 중 이름이 나온 건수. 상위 5곳.") +
           seoBars + modelBars;
  }

  function renderTable(data) {
    var models = data.models || [];
    var clinics = data.clinics || [];
    var N = (data.latest && data.latest.model_count) || models.length || 2;
    var head = "<tr><th class=\"num\">순위</th><th>치과</th>" +
      "<th class=\"num\">SEO<br><small>30건 중</small></th>" +
      "<th class=\"num\">AEO<br><small>" + (15 * N) + "건 중</small></th>" +
      "<th class=\"num\">GEO<br><small>" + (35 * N) + "건 중</small></th>" +
      "<th class=\"num\">AEO 전주</th><th class=\"num\">GEO 전주</th></tr>";
    $("[data-si-head]").innerHTML = head;
    $("[data-si-rows]").innerHTML = clinics.map(function (c, i) {
      function delta(v) {
        if (v == null) return '<span class="si-delta flat">—</span>';
        if (v === 0) return '<span class="si-delta flat">0건</span>';
        return '<span class="si-delta ' + (v > 0 ? "up" : "dn") + '">' + (v > 0 ? "+" : "") + v + '건</span>';
      }
      return '<tr data-name="' + esc(c.clinic_name) + '"><td class="num">' + (i + 1) + '</td>' +
        '<td class="name">' + esc(c.clinic_name) + '<br><small style="color:var(--muted)">' + esc(c.district || "") + '</small></td>' +
        '<td class="num">' + (c.seo_total || 30) + '건 중 <b>' + c.seo_checked + '</b>건 충족<br><small style="color:var(--muted)">1층 ' + c.seo_checked + '/12 충족</small></td>' +
        '<td class="num">' + c.aeo_possible + '건 중 <b>' + c.aeo_count + '</b>건</td>' +
        '<td class="num">' + c.geo_possible + '건 중 <b>' + c.geo_count + '</b>건</td>' +
        '<td class="num">' + delta(c.aeo_delta) + '</td>' +
        '<td class="num">' + delta(c.geo_delta) + '</td></tr>';
    }).join("") || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">아직 언급된 치과가 없습니다.</td></tr>';
    var q = $("#si-rank-q");
    if (q) q.oninput = function () {
      var v = q.value.trim();
      $all("[data-si-rows] tr").forEach(function (tr) {
        var n = tr.getAttribute("data-name") || "";
        tr.style.display = (!v || n.indexOf(v) >= 0) ? "" : "none";
      });
    };
    $("[data-si-count]").textContent = "GEO 건수 순 · 이름이 나온 치과 " + clinics.length + "곳";
  }

  function renderAnswers(rows, data) {
    var models = data.models || [];
    var mm = modelMap(models);
    var byNo = {};
    rows.forEach(function (r) { (byNo[r.question_no] = byNo[r.question_no] || []).push(r); });
    var groups = Object.keys(GROUPS);
    var counts = {};
    rows.forEach(function (r) { counts[r.question_group] = (counts[r.question_group] || 0) + 1; });
    var nums = Object.keys(byNo).sort(function (a, b) { return (+a) - (+b); });
    $("#si-qfilter").innerHTML = '<button type="button" class="on" data-g="">전체 ' + nums.length + '문항</button>' +
      groups.filter(function (g) { return counts[g]; }).map(function (g) {
        return '<button type="button" data-g="' + g + '">' + esc(GROUPS[g]) + ' ' + (counts[g] || 0) + '</button>';
      }).join("") +
      '<input type="search" id="si-qsearch" placeholder="치과 이름으로 찾기" aria-label="답변에서 치과 찾기">';

    function item(no) {
      var rs = byNo[no];
      var g = rs[0].question_group, kind = rs[0].question_kind;
      var body = rs.map(function (r) {
        var m = mm[r.model_key] || { display_name: r.model_key, model_id: "" };
        if (r.error) return '<div class="si-a"><div class="who">' + esc(shortModel(m)) + '</div>' +
          '<div class="err">답변을 받지 못했습니다: ' + esc(r.error) + '</div></div>';
        var tags = (r.mentioned || []).map(function (x) { return '<span>' + esc(x.clinic_name) + '</span>'; }).join("");
        return '<div class="si-a"><div class="who">' + esc(shortModel(m)) + ' · ' + esc(m.model_id || "") + '</div>' +
          '<div class="txt">' + esc(r.answer_public || "표시할 답변이 없습니다.") + '</div>' +
          '<div class="tags si-tags">' + (tags || '<span>이 답변에서 확인된 치과 이름 없음</span>') + '</div></div>';
      }).join("");
      return '<details class="si-q" data-g="' + esc(g) + '"><summary><span>문항 #' + no + '</span>' +
        '<span class="si-badge">' + esc(GROUPS[g] || g) + '</span>' +
        '<span class="si-badge ' + (kind === "GEO" ? "geo" : "aeo") + '">' + esc(kind) + '</span></summary>' +
        '<div class="qbody">' + body + '</div></details>';
    }
    var box = $("[data-si-qlist]");
    box.innerHTML = nums.map(item).join("");
    var g = "", inp = null;
    function apply() {
      var v = inp ? inp.value.trim() : "";
      $all(".si-q", box).forEach(function (el) {
        var okg = !g || el.getAttribute("data-g") === g;
        var okv = !v || el.textContent.indexOf(v) >= 0;
        el.hidden = !(okg && okv);
      });
    }
    $all("#si-qfilter button").forEach(function (b) {
      b.onclick = function () {
        $all("#si-qfilter button").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); g = b.getAttribute("data-g") || ""; apply();
      };
    });
    inp = $("#si-qsearch");
    if (inp) inp.oninput = apply;
    $("[data-si-answers-note]").textContent = "답변 " + rows.length + "건 · 질문 문구는 비공개이며, 답변에서 질문을 그대로 되풀이한 부분은 지웠습니다.";
  }

  function show(data) {
    var g = $("[data-si-gate]"); if (g) g.hidden = true;
    var app = $("[data-si-app]"), sum = $("[data-si-sum]"), state = $("[data-si-state]");
    $all("[data-si-member-only]").forEach(function (e) { e.hidden = false; });
    app.hidden = false;
    if (!data.latest) {
      sum.hidden = true; state.hidden = false;
      state.className = "si-state empty";
      state.innerHTML = "<b>아직 1회차 측정 전입니다</b> · 질문 50개는 비공개로 준비되어 있고, 첫 측정 뒤 이 화면에 건수가 채워집니다.";
      $("[data-si-latest]").textContent = "측정 전";
      $("[data-si-models]").innerHTML = "";
      $("[data-si-trend]").innerHTML = '<div class="si-empty"><b>주간 추이는 1회차 측정 뒤 시작됩니다</b><p>측정이 쌓이면 모델별 건수와 상위 치과 추이를 이 자리에 그립니다.</p></div>';
      renderTable({ models: data.models || [], clinics: [], latest: null });
      $("[data-si-qlist]").innerHTML = '<div class="si-empty"><b>문항별 답변은 측정 뒤 공개됩니다</b><p>문항 #1~#50의 답변과 언급된 치과가 이 자리에 표시됩니다.</p></div>';
      $("#si-qfilter").innerHTML = "";
      $("[data-si-answers-note]").textContent = "";
      return;
    }
    var l = data.latest, N = l.model_count || (data.models || []).length;
    state.hidden = false;
    state.className = "si-state";
    state.innerHTML = "<b>제" + l.run_no + "회 측정 완료</b> · " + esc(String(l.measured_at || "").slice(0, 10)) +
      " · AEO " + (15 * N) + "건 · GEO " + (35 * N) + "건 기준";
    sum.hidden = false;
    sum.innerHTML =
      '<div class="si-card"><b>' + l.question_count + '</b><span>질문</span><small>문구 비공개</small></div>' +
      '<div class="si-card"><b>' + N + '</b><span>측정 모델</span><small>' + esc((data.models || []).map(shortModel).join(" · ")) + '</small></div>' +
      '<div class="si-card"><b>' + (15 * N) + '</b><span>AEO 기준</span><small>15문 × 모델 ' + N + '</small></div>' +
      '<div class="si-card"><b>' + (35 * N) + '</b><span>GEO 기준</span><small>35문 × 모델 ' + N + '</small></div>';
    $("[data-si-latest]").innerHTML = "제" + l.run_no + "회 · " + esc(String(l.measured_at || "").slice(0, 10)) +
      " · AEO " + (15 * N) + "건 · GEO " + (35 * N) + "건으로 각각 셉니다.";
    $("[data-si-models]").innerHTML = (data.models || []).filter(function (m) { return m.is_active; }).map(function (m) {
      return '<span>' + esc(shortModel(m)) + ' <b>' + esc(m.model_id) + '</b> · 웹 검색 ' + (m.use_web_search ? "켬" : "끔") + '</span>';
    }).join("");
    $("[data-si-trend]").innerHTML = charts(data.runs || [], data.models || [], data.clinics || []);
    renderTable(data);
    rpc("portal_search_index_answers", { p_portal_key: PORTAL, p_run_no: l.run_no, p_group: null },
        readSession() ? readSession().access_token : null)
      .then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.code) || "answers_failed");
        renderAnswers(res.rows || [], data);
      }).catch(function (e) {
        $("[data-si-qlist]").innerHTML = '<div class="si-empty"><b>답변을 불러오지 못했습니다</b><p>' + esc(e.message) + '</p></div>';
      });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var app = $("[data-si-app]");
    if (!app) return;
    var s = readSession();
    if (!s) return;                       // 게이트 그대로
    var gateBox = $("[data-si-gate]");
    var gp = gateBox ? $("p", gateBox) : null;
    if (gp) gp.textContent = "로그인 확인 중…";
    freshToken().then(function (token) {
      if (!token) { gate("로그인이 만료되었습니다. 다시 로그인해 주세요."); return; }
      return rpc("portal_search_index_member", { p_portal_key: PORTAL, p_limit: 400 }, token).then(function (res) {
        if (!res || !res.ok) {
          if (res && res.code === "member_required") {
            gate("이 계정은 덴탈 파인더 치과 회원으로 등록되어 있지 않거나, 아직 운영자 승인 전입니다. 공식 브리핑 화면에서 치과 회원으로 등록하고 운영자 승인을 받은 뒤 열어 주세요.");
          } else {
            gate("로그인이 필요합니다. 치과 회원으로 로그인해 주세요.");
          }
          return;
        }
        show(res);
      });
    }).catch(function () {
      gate("화면을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.");
    });
  });
})();
