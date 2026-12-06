/* Finder World 포털 엔진 v1 — 공식 브리핑 · 회원 · 운영자 승인 화면 (의존성 없음)
 *
 * 쓰이는 곳
 *   /briefings/            — 승인된 공식 브리핑 목록 + 치과 회원 로그인/제출([data-briefing-app])
 *   /briefings/admin/      — 운영자 승인 화면([data-briefing-admin])
 *   /clinic/{id}/          — 치과 상세 안의 「공식 브리핑」 섹션([data-briefing-slot])
 *
 * 통신
 *   공개 목록   GET  /api/briefings?clinic_id=…
 *   로그인      POST {SUPABASE}/auth/v1/token?grant_type=password
 *   회원가입    POST {SUPABASE}/auth/v1/signup
 *   회원·제출   POST {SUPABASE}/rest/v1/rpc/portal_*   (Authorization: 회원 토큰)
 */
(function () {
  "use strict";

  var SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
  var ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";
  var PORTAL = "dental-finder";
  var SESSION_KEY = "df_portal_session";
  var PENDING_KEY = "df_portal_pending_profile";

  /* 문구 자동 심사 — 서버(portal_submit_briefing)와 같은 목록을 화면에서 먼저 보여준다. */
  var BLOCK = ["완치", "100%", "무조건", "최고", "최상", "유일", "1등", "유일무이", "부작용 없", "부작용이 없",
    "통증 없", "통증이 없", "최저가", "특가", "반값", "전액 무료", "국내 최대", "업계 1위", "보장"];
  var WARN = ["최신", "고급", "프리미엄", "이벤트", "할인", "무료", "파격", "대박", "특별", "추천"];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) {
    var d = document.createElement("div");
    d.innerHTML = html;
    return d.firstElementChild;
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------------------------------------------------------------- 세션 */
  function readSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      return s && s.access_token ? s : null;
    } catch (e) { return null; }
  }
  function writeSession(s) {
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }
  function signOut() { writeSession(null); location.reload(); }

  /* 구글 로그인·이메일 확인 링크로 돌아왔을 때: 주소 뒤(#access_token=…)를 세션으로 옮긴다. */
  function captureHashSession() {
    if (!location.hash || location.hash.length < 20) return Promise.resolve(false);
    var p;
    try { p = new URLSearchParams(location.hash.replace(/^#/, "")); } catch (e) { return Promise.resolve(false); }
    var at = p.get("access_token");
    if (!at) return Promise.resolve(false);
    var ei = parseInt(p.get("expires_in"), 10) || 3600;
    var s = {
      access_token: at, refresh_token: p.get("refresh_token"),
      expires_at: Date.now() + ei * 1000, email: "", user_id: null
    };
    writeSession(s);
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    return fetch(SUPABASE_URL + "/auth/v1/user", { headers: authHeaders(at) })
      .then(function (r) { return r.json(); })
      .then(function (u) {
        if (u && u.email) { s.email = u.email; s.user_id = u.id; writeSession(s); }
        return true;
      }).catch(function () { return true; });
  }

  function authHeaders(token) {
    return {
      apikey: ANON_KEY,
      Authorization: "Bearer " + (token || ANON_KEY),
      "Content-Type": "application/json"
    };
  }

  function authError(j) {
    if (!j) return "로그인이 필요합니다.";
    var m = j.message || j.error_description || j.msg || j.error || "";
    if (/Invalid login credentials/i.test(m)) return "이메일 또는 비밀번호가 맞지 않습니다.";
    if (/Email not confirmed/i.test(m)) return "이메일 확인이 아직 끝나지 않았습니다. 받으신 확인 메일의 링크를 눌러 주세요.";
    if (/User already registered/i.test(m)) return "이미 가입된 이메일입니다. 로그인해 주세요.";
    if (/Password should be at least/i.test(m)) return "비밀번호는 6자 이상으로 정해 주세요.";
    if (/rate limit|too many/i.test(m)) return "요청이 잠시 많습니다. 1~2분 뒤 다시 시도해 주세요.";
    return m || "처리하지 못했습니다.";
  }

  function signIn(email, password) {
    return fetch(SUPABASE_URL + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: authHeaders(), body: JSON.stringify({ email: email, password: password })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
      if (!x.ok) throw new Error(authError(x.j));
      var s = {
        access_token: x.j.access_token, refresh_token: x.j.refresh_token,
        expires_at: Date.now() + ((x.j.expires_in || 3600) * 1000),
        email: (x.j.user && x.j.user.email) || email,
        user_id: x.j.user && x.j.user.id
      };
      writeSession(s);
      return s;
    });
  }

  function refresh(s) {
    if (!s || !s.refresh_token) return Promise.reject(new Error("no_refresh"));
    return fetch(SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: authHeaders(), body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.access_token) { writeSession(null); throw new Error("expired"); }
      var n = {
        access_token: j.access_token, refresh_token: j.refresh_token || s.refresh_token,
        expires_at: Date.now() + ((j.expires_in || 3600) * 1000),
        email: (j.user && j.user.email) || s.email, user_id: j.user && j.user.id
      };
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
      method: "POST", headers: authHeaders(token), body: JSON.stringify(args || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = { message: t }; }
        if (!r.ok) {
          var msg = (j && (j.message || j.hint)) || ("오류 " + r.status);
          throw new Error(msg);
        }
        return j;
      });
    });
  }

  function withAuth(fn) {
    return freshToken().then(function (token) {
      if (!token) throw new Error("login_required");
      return fn(token);
    });
  }

  var STATUS = {
    pending: ["승인 대기", "st-pending"],
    approved: ["게시됨 · 팩트 심사 통과", "st-approved"],
    rejected: ["반려", "st-rejected"]
  };
  function statusPill(st) {
    var s = STATUS[st] || [st || "-", ""];
    return '<span class="bst ' + s[1] + '">' + esc(s[0]) + "</span>";
  }
  function dateText(v) { return v ? String(v).slice(0, 10) : ""; }

  /* ---------------------------------------------------------------- 공개 목록 */
  function renderList(wrap, rows) {
    if (!rows.length) {
      wrap.innerHTML = '<div class="bp-empty">아직 승인된 공식 브리핑이 없습니다. ' +
        "<br>치과 회원이 올리고 운영자가 팩트 심사를 통과시킨 글만 이곳에 게시됩니다.</div>";
      return;
    }
    wrap.innerHTML = rows.map(function (b) {
      return '<article class="bp-card">' +
        '<div class="bp-head"><span class="bp-entity">' + esc(b.entity_name) + "</span>" +
        '<span class="bp-dist">' + esc(b.district || "") + "</span>" +
        '<span class="bst st-approved">팩트 심사 통과 · 확인일 ' + esc(dateText(b.verified_on)) + "</span>" +
        '<span class="bp-date">게시 ' + esc(dateText(b.published_at)) + "</span></div>" +
        "<h3>" + esc(b.title) + "</h3>" +
        '<div class="bp-body">' + esc(b.body).replace(/\n/g, "<br>") + "</div>" +
        '<div class="bp-foot">' +
        "<span>" + esc(b.author_name || "") + (b.author_title ? " · " + esc(b.author_title) : "") + "</span>" +
        '<span class="bp-src">출처 <a href="' + esc(b.source_url || "#") + '" target="_blank" rel="noopener nofollow">' +
        esc((b.source_url || "").replace(/^https?:\/\//, "").slice(0, 48)) + "</a></span>" +
        '<a class="bp-clinic" href="/clinic/' + encodeURIComponent(b.entity_id) + '/">치과 정보 보기 →</a>' +
        "</div></article>";
    }).join("");
  }

  function loadPublicList() {
    var wrap = $("[data-briefings-list]");
    if (!wrap) return;
    fetch("/api/briefings?limit=100").then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) { wrap.innerHTML = '<div class="bp-empty">목록을 불러오지 못했습니다.</div>'; return; }
      renderList(wrap, d.rows || []);
      var n = $("[data-briefings-count]");
      if (n) n.textContent = String((d.rows || []).length);
    }).catch(function () { wrap.innerHTML = '<div class="bp-empty">목록을 불러오지 못했습니다.</div>'; });
  }

  /* ---------------------------------------------------------------- 회원 앱 */
  function loadClinics() {
    return fetch("/briefings/clinics.json", { cache: "force-cache" })
      .then(function (r) { return r.json(); })
      .then(function (list) { return Array.isArray(list) ? list : []; })
      .catch(function () { return []; });
  }

  function appShell(root) {
    root.innerHTML =
      '<div data-bp-intro>' +
      '<a class="btn bp-google" href="' + SUPABASE_URL + '/auth/v1/authorize?provider=google&redirect_to=' +
        encodeURIComponent(location.origin + "/briefings/") + '">Google 계정으로 로그인</a>' +
      '<p class="bp-srcline">치과에서 쓰는 구글 계정이면 비밀번호 없이 바로 들어옵니다.</p>' +
      '<div class="bp-tabs" role="tablist">' +
      '<button type="button" class="bp-tab on" data-bp-tab="login">치과 회원 로그인</button>' +
      '<button type="button" class="bp-tab" data-bp-tab="join">회원 가입</button>' +
      "</div></div>" +
      '<div data-bp-panel="login">' +
      '<form class="bp-form" data-bp-login>' +
      '<label class="field"><span>이메일</span><input type="email" name="email" autocomplete="username" required placeholder="치과에서 쓰는 이메일"></label>' +
      '<label class="field"><span>비밀번호</span><input type="password" name="password" autocomplete="current-password" required minlength="6"></label>' +
      '<button class="btn btn-primary" type="submit">로그인</button>' +
      '<p class="bp-msg" data-bp-login-msg></p>' +
      "</form></div>" +
      '<div data-bp-panel="join" hidden>' +
      '<form class="bp-form" data-bp-join>' +
      '<label class="field field-grow"><span>우리 치과</span><select name="entity_id" required><option value="">치과를 선택하세요</option></select></label>' +
      '<label class="field"><span>담당자 실명</span><input type="text" name="contact_name" required placeholder="예: 김원장"></label>' +
      '<label class="field"><span>직책</span><input type="text" name="contact_title" placeholder="예: 원장 / 실장"></label>' +
      '<label class="field"><span>이메일</span><input type="email" name="email" autocomplete="username" required></label>' +
      '<label class="field"><span>비밀번호 (6자 이상)</span><input type="password" name="password" autocomplete="new-password" required minlength="6"></label>' +
      '<button class="btn btn-primary" type="submit">가입하고 인증 메일 받기</button>' +
      '<p class="bp-msg" data-bp-join-msg></p>' +
      '<p class="srcline">가입 후 받으신 인증 메일의 링크를 누르면 로그인할 수 있습니다. ' +
      "회원 정보는 브리핑 제출·본인 글 확인에만 쓰고, 다른 곳에 넘기지 않습니다.</p>" +
      "</form></div>" +
      '<div data-bp-panel="member" hidden></div>';

    $all("[data-bp-tab]", root).forEach(function (b) {
      b.addEventListener("click", function () {
        $all("[data-bp-tab]", root).forEach(function (x) { x.classList.toggle("on", x === b); });
        $all("[data-bp-panel]", root).forEach(function (p) {
          p.hidden = p.getAttribute("data-bp-panel") !== b.getAttribute("data-bp-tab");
        });
      });
    });
  }

  function loadBriefingApp() {
    var root = $("[data-briefing-app]");
    if (!root) return;
    appShell(root);
    loadClinics().then(function (list) {
      var sel = $('[data-bp-join] select[name="entity_id"]', root);
      if (sel) {
        sel.innerHTML = '<option value="">치과를 선택하세요</option>' + list.map(function (c) {
          return '<option value="' + esc(c.id) + '" data-name="' + esc(c.name) + '" data-gu="' + esc(c.gu_name || "") + '">' +
            esc(c.name) + (c.gu_name ? " · " + esc(c.gu_name) : "") + "</option>";
        }).join("");
      }
    });

    $("[data-bp-login]", root).addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, msg = $("[data-bp-login-msg]", root);
      msg.textContent = "로그인 중…";
      signIn(f.email.value.trim(), f.password.value).then(function () {
        return applyPendingProfile();
      }).then(function () { paintMember(); })
        .catch(function (err) { msg.textContent = err.message === "login_required" ? "로그인이 필요합니다." : err.message; });
    });

    $("[data-bp-join]", root).addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, msg = $("[data-bp-join-msg]", root);
      var opt = f.entity_id.options[f.entity_id.selectedIndex];
      var profile = {
        entity_id: f.entity_id.value,
        entity_name: opt ? opt.getAttribute("data-name") : "",
        district: opt ? opt.getAttribute("data-gu") : "",
        contact_name: f.contact_name.value.trim(),
        contact_title: f.contact_title.value.trim(),
        email: f.email.value.trim()
      };
      if (!profile.entity_id || !profile.contact_name) { msg.textContent = "치과와 담당자 실명을 넣어 주세요."; return; }
      msg.textContent = "가입하는 중…";
      fetch(SUPABASE_URL + "/auth/v1/signup?redirect_to=" + encodeURIComponent(location.origin + "/briefings/"), {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ email: profile.email, password: f.password.value })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.error || j.code) { throw new Error(authError(j)); }
        try { localStorage.setItem(PENDING_KEY, JSON.stringify(profile)); } catch (err) {}
        if (j.access_token) {
          writeSession({ access_token: j.access_token, refresh_token: j.refresh_token,
            expires_at: Date.now() + ((j.expires_in || 3600) * 1000), email: profile.email, user_id: j.user && j.user.id });
          return applyPendingProfile().then(function () { paintMember(); });
        }
        msg.innerHTML = "가입 접수했습니다. <b>" + esc(profile.email) + "</b> 로 보낸 <b>인증 메일</b>의 링크를 누른 뒤, " +
          "위쪽 <b>치과 회원 로그인</b>에서 로그인해 주세요.";
      }).catch(function (err) { msg.textContent = err.message; });
    });

    paintMember();
  }

  function applyPendingProfile() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(PENDING_KEY) || "null"); } catch (e) {}
    if (!p || !p.entity_id) return Promise.resolve();
    return withAuth(function (token) {
      return rpc("portal_register_member", {
        p_portal_key: PORTAL, p_entity_id: p.entity_id, p_entity_name: p.entity_name,
        p_district: p.district, p_contact_name: p.contact_name,
        p_contact_title: p.contact_title, p_email: p.email
      }, token);
    }).then(function (res) {
      if (res && res.ok) { try { localStorage.removeItem(PENDING_KEY); } catch (e) {} }
    }).catch(function () {});
  }

  function paintMember() {
    var root = $("[data-briefing-app]");
    if (!root) return;
    var s = readSession();
    var panel = $('[data-bp-panel="member"]', root);
    var intro = $("[data-bp-intro]", root);
    if (!s) {
      if (panel) panel.hidden = true;
      if (intro) intro.hidden = false;
      return;
    }
    if (intro) intro.hidden = true;
    $all('[data-bp-panel="login"], [data-bp-panel="join"]', root).forEach(function (p) { p.hidden = true; });
    if (panel) panel.hidden = false;
    panel.innerHTML = '<p class="bp-msg">확인 중…</p>';

    withAuth(function (token) {
      return rpc("portal_my_membership", { p_portal_key: PORTAL }, token).then(function (m) {
        return { member: m, token: token };
      });
    }).then(function (x) {
      var m = x.member;
      if (!m || !m.entity_id) {
        renderRegisterForm(panel, s, x.token);
        return;
      }
      renderMemberPanel(panel, m, x.token, s);
    }).catch(function (err) {
      if (String(err.message).indexOf("login_required") >= 0) { writeSession(null); paintMember(); return; }
      panel.innerHTML = '<p class="bp-msg">회원 정보를 불러오지 못했습니다 · ' + esc(err.message) + "</p>";
    });
  }

  /* 구글 로그인 등으로 들어온 계정이 아직 치과 회원이 아닐 때: 한 번만 치과를 고르게 한다. */
  function renderRegisterForm(panel, s, token) {
    panel.innerHTML = '<div class="bp-note"><b>' + esc(s.email || "") + "</b> 계정으로 로그인됐습니다. " +
      "아직 치과 회원 등록이 안 됐으니, 우리 치과를 한 번만 골라 주세요." +
      ' <button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button></div>' +
      '<form class="bp-form" data-bp-register style="margin-top:12px">' +
      '<label class="field"><span>우리 치과</span><select name="entity_id" required><option value="">치과를 선택하세요</option></select></label>' +
      '<label class="field"><span>담당자 실명</span><input name="contact_name" required></label>' +
      '<label class="field"><span>직책</span><input name="contact_title" placeholder="예: 원장 / 실장"></label>' +
      '<button class="btn btn-primary" type="submit">회원 등록</button>' +
      '<p class="bp-msg" data-bp-reg-msg></p></form>';
    loadClinics().then(function (list) {
      var sel = $('[data-bp-register] select[name="entity_id"]', panel);
      if (sel) {
        sel.innerHTML = '<option value="">치과를 선택하세요</option>' + list.map(function (c) {
          return '<option value="' + esc(c.id) + '" data-name="' + esc(c.name) + '" data-gu="' + esc(c.gu_name || "") + '">' + esc(c.name) + "</option>";
        }).join("");
      }
    });
    $("[data-bp-logout]", panel).addEventListener("click", signOut);
    $("[data-bp-register]", panel).addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, msg = $("[data-bp-reg-msg]", panel);
      var opt = f.entity_id.options[f.entity_id.selectedIndex];
      msg.textContent = "등록 중…";
      rpc("portal_register_member", {
        p_portal_key: PORTAL, p_entity_id: f.entity_id.value, p_entity_name: opt ? opt.getAttribute("data-name") : "",
        p_district: opt ? opt.getAttribute("data-gu") : "", p_contact_name: f.contact_name.value.trim(),
        p_contact_title: f.contact_title.value.trim(), p_email: s.email || null
      }, token).then(function (res) {
        if (!res || !res.ok) { msg.textContent = "등록하지 못했습니다."; return; }
        paintMember();
      }).catch(function (err) { msg.textContent = err.message; });
    });
  }

  function renderMemberPanel(panel, m, token, s) {
    var canSeeIndex = (m.role === "admin" || m.verified_status === "verified");
    var pendingNote = (m.role !== "admin" && m.verified_status !== "verified")
      ? '<div class="bp-note" style="border-left:4px solid #d9a441"><b>운영자 승인 대기 중입니다.</b> ' +
        (m.verified_status === "rejected"
          ? "이 계정은 반려되었습니다. 치과 정보가 다르면 정보 정정으로 알려 주세요."
          : "등록한 치과를 운영자가 확인한 뒤 승인합니다. 승인되면 「검색 최적화 지수」를 볼 수 있습니다.") +
        "</div>"
      : "";
    panel.innerHTML =
      pendingNote +
      '<div class="bp-who"><span class="bst ' + (m.verified_status === 'verified' || m.role === 'admin' ? 'st-approved' : 'st-pending') + '">' + esc(m.role === "admin" ? "운영자" : "회원") + "</span>" +
      "<b>" + esc(m.entity_name || "") + "</b> <span class=\"muted\">" + esc(m.contact_name || "") +
      (m.contact_title ? " · " + esc(m.contact_title) : "") + " · " + esc(s.email) + "</span>" +
      '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button>' +
      (m.role === "admin" ? ' <a class="btn btn-line btn-sm" href="/briefings/admin/">승인 화면</a>' : "") +
      (m.role === "admin" ? ' <a class="btn btn-line btn-sm" href="/bot-stats/">접속 현황</a>' : "") +
      "</div>" +
      /* 검색 최적화 지수 — 공식 브리핑을 관리하는 치과 회원 영역에 둔다 (2026-12-06).
         승인된 회원·운영자만 열린다. 링크는 누구에게나 보이지만, 승인 전에는 열람이 막힌다. */
      '<div class="bp-index">' +
      '<div><h3>검색 최적화 지수 <span class="bp-index-tag">SEO · AEO · GEO</span></h3>' +
      '<p>' + (canSeeIndex
        ? "우리 치과가 검색엔진과 AI 답변에 어떻게 잡히는지 확인하고, 부족한 부분을 공식 브리핑으로 보강하세요."
        : "운영자 승인을 받으면 열립니다. 승인 전에는 어떤 측정값도 전송되지 않습니다.") + "</p></div>" +
      (canSeeIndex
        ? '<a class="btn btn-primary btn-sm" href="/search-index/">검색 최적화 지수 열기</a>'
        : '<span class="bp-index-lock">승인 후 열람</span>') +
      "</div>" +
      '<form class="bp-form bp-submit" data-bp-submit>' +
      "<h3>브리핑 올리기</h3>" +
      '<label class="field"><span>제목</span><input name="title" required maxlength="120" placeholder="예: 토요일 오전 초진 접수 안내"></label>' +
      '<label class="field"><span>본문</span><textarea name="body" rows="6" required placeholder="확인된 사실만 적어 주세요. 진료시간·장비·진료과목처럼 근거가 있는 내용."></textarea></label>' +
      '<label class="field"><span>근거 출처 주소</span><input name="source_url" type="url" required placeholder="https://... (병원 공식 홈페이지·공지)"></label>' +
      '<label class="field"><span>확인일</span><input name="verified_on" type="date" required></label>' +
      '<label class="field"><span>작성자 실명</span><input name="author_name" required value="' + esc(m.contact_name || "") + '"></label>' +
      '<label class="field"><span>직책</span><input name="author_title" value="' + esc(m.contact_title || "") + '"></label>' +
      '<div class="bp-check" data-bp-check></div>' +
      '<button class="btn btn-primary" type="submit">제출 (운영자 승인 후 게시)</button>' +
      '<p class="bp-msg" data-bp-submit-msg></p>' +
      '<p class="srcline">제출한 글은 <b>무조건 승인 대기</b>로 저장되며, 운영자가 광고·과장·의료법 위험 표현과 근거를 확인해 승인해야만 게시됩니다.</p>' +
      "</form>" +
      '<div class="bp-mine"><h3>내가 올린 브리핑</h3><div data-bp-mine><p class="muted">불러오는 중…</p></div></div>';

    var form = $("[data-bp-submit]", panel);
    var msg = $("[data-bp-submit-msg]", panel);
    var check = $("[data-bp-check]", panel);
    // 확인일은 오늘로 미리 채워 두고, 필요하면 고친다.
    try {
      var d = new Date();
      var p2 = function (v) { return (v < 10 ? "0" : "") + v; };
      form.verified_on.value = d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    } catch (e) {}
    function scan() {
      var text = (form.title.value || "") + " " + (form.body.value || "");
      var blocked = BLOCK.filter(function (t) { return text.indexOf(t) >= 0; });
      var warned = WARN.filter(function (t) { return text.indexOf(t) >= 0; });
      var out = "";
      if (blocked.length) out += '<p class="bp-scan bad">⛔ 자동 심사 차단 표현: <b>' + esc(blocked.join(", ")) + "</b> — 고쳐야 제출됩니다.</p>";
      if (warned.length) out += '<p class="bp-scan warn">⚠ 광고성 위험 표현: <b>' + esc(warned.join(", ")) + "</b> — 운영자가 반려할 수 있습니다.</p>";
      if (!out && text.trim()) out = '<p class="bp-scan ok">✓ 위험 표현이 보이지 않습니다.</p>';
      check.innerHTML = out;
    }
    form.title.addEventListener("input", scan);
    form.body.addEventListener("input", scan);
    scan();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.textContent = "제출 중…";
      withAuth(function (tk) {
        return rpc("portal_submit_briefing", {
          p_portal_key: PORTAL, p_entity_id: m.entity_id,
          p_title: form.title.value.trim(), p_body: form.body.value.trim(),
          p_source_url: form.source_url.value.trim(), p_verified_on: form.verified_on.value || null,
          p_author_name: form.author_name.value.trim(), p_author_title: form.author_title.value.trim()
        }, tk);
      }).then(function (res) {
        if (!res || !res.ok) {
          var extra = res && res.terms && res.terms.length ? " (" + res.terms.join(", ") + ")" : "";
          msg.innerHTML = '<span class="bp-scan bad">' + esc((res && res.message) || "제출하지 못했습니다.") + esc(extra) + "</span>";
          return;
        }
        msg.innerHTML = '<span class="bp-scan ok">✓ 제출 완료 — <b>승인 대기</b>로 저장했습니다. 운영자 확인 뒤 게시됩니다.</span>';
        form.title.value = ""; form.body.value = ""; form.source_url.value = ""; check.innerHTML = "";
        loadMine(token);
      }).catch(function (err) { msg.textContent = err.message === "login_required" ? "다시 로그인해 주세요." : err.message; });
    });

    $("[data-bp-logout]", panel).addEventListener("click", signOut);
    loadMine(token);
  }

  function loadMine(token) {
    var box = $("[data-bp-mine]");
    if (!box) return;
    withAuth(function (tk) { return rpc("portal_my_briefings", { p_portal_key: PORTAL }, tk); })
      .then(function (rows) {
        rows = rows || [];
        if (!rows.length) { box.innerHTML = '<p class="muted">아직 올린 글이 없습니다.</p>'; return; }
        box.innerHTML = rows.map(function (b) {
          return '<div class="bp-mine-row"><div>' + statusPill(b.status) + " <b>" + esc(b.title) + "</b>" +
            '<span class="bp-date">' + esc(dateText(b.verified_on)) + " 확인</span></div>" +
            (b.review_note ? '<p class="bp-note">운영자 메모: ' + esc(b.review_note) + "</p>" : "") + "</div>";
        }).join("");
      }).catch(function () { box.innerHTML = '<p class="muted">내 글을 불러오지 못했습니다.</p>'; });
  }

  /* ---------------------------------------------------------------- 운영자 승인 */
  function loadAdmin() {
    var root = $("[data-briefing-admin]");
    if (!root) return;
    var s = readSession();
    if (!s) {
      root.innerHTML = '<div class="bp-note">운영자 계정으로 로그인해 주세요. ' +
        '<a class="btn btn-primary btn-sm" href="/briefings/#apply">치과 회원 로그인</a></div>';
      return;
    }
    root.innerHTML = '<p class="bp-msg">확인 중…</p>';
    withAuth(function (tk) {
      return rpc("portal_is_admin", { p_portal_key: PORTAL }, tk).then(function (isAdmin) {
        return { isAdmin: isAdmin, token: tk };
      });
    }).then(function (x) {
      if (!x.isAdmin) {
        root.innerHTML = '<div class="bp-note">이 계정에는 승인 권한이 없습니다. 운영자 계정으로 로그인해 주세요. ' +
          '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button></div>';
        var b = $("[data-bp-logout]", root); if (b) b.addEventListener("click", signOut);
        return;
      }
      renderAdmin(root, x.token, s);
    }).catch(function (err) {
      if (String(err.message).indexOf("login_required") >= 0) { writeSession(null); loadAdmin(); return; }
      root.innerHTML = '<p class="bp-msg">불러오지 못했습니다 · ' + esc(err.message) + "</p>";
    });
  }

  function renderAdmin(root, token, s) {
    root.innerHTML =
      '<div class="bp-who"><span class="bst st-approved">운영자</span> <b>' + esc(s.email) + "</b>" +
      '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button></div>' +
      '<h2 style="margin:18px 0 6px;font-size:17px">브리핑 승인</h2>' +
      '<div class="bp-filter"><button class="on" data-adm="pending">승인 대기</button>' +
      '<button data-adm="approved">게시됨</button><button data-adm="rejected">반려</button>' +
      '<button data-adm="">전체</button></div>' +
      '<div data-bp-admin-list><p class="muted">불러오는 중…</p></div>' +
      '<h2 style="margin:30px 0 6px;font-size:17px">회원 승인 <span class="muted" style="font-weight:400;font-size:13px">치과 회원 자격을 운영자가 확인해 승인합니다</span></h2>' +
      '<p class="srcline">가입만으로는 「검색 최적화 지수」를 볼 수 없습니다. 아래에서 <b>승인</b>한 회원만 열람할 수 있습니다. ' +
      '치과 이름은 회원이 고른 번호를 서버가 정본(공개 치과 목록)에서 채우므로, 신청한 치과와 담당자 정보를 확인해 주세요.</p>' +
      '<div class="bp-filter" data-adm-mstatus><button class="on" data-ms="pending">승인 대기</button>' +
      '<button data-ms="verified">승인됨</button><button data-ms="rejected">반려</button><button data-ms="">전체</button></div>' +
      '<div data-adm-members><p class="muted">불러오는 중…</p></div>';

    $("[data-bp-logout]", root).addEventListener("click", signOut);
    var listBox = $("[data-bp-admin-list]", root);

    function load(status) {
      listBox.innerHTML = '<p class="muted">불러오는 중…</p>';
      withAuth(function (tk) { return rpc("portal_admin_briefings", { p_portal_key: PORTAL, p_status: status || null }, tk); })
        .then(function (res) {
          if (!res || !res.ok) { listBox.innerHTML = '<p class="bp-msg">' + esc((res && res.code) || "오류") + "</p>"; return; }
          var rows = res.rows || [];
          if (!rows.length) { listBox.innerHTML = '<p class="muted">해당 상태의 글이 없습니다.</p>'; return; }
          listBox.innerHTML = rows.map(function (b) {
            var flags = (b.flags || []).length ? '<p class="bp-scan warn">⚠ 표현 주의: <b>' + esc((b.flags || []).join(", ")) + "</b></p>" : "";
            var actions = b.status === "pending"
              ? '<label class="field bp-note-field"><span>반려 사유 (반려할 때)</span><input type="text" data-note="' + esc(b.id) + '" placeholder="예: 출처에 확인되지 않는 표현이 있습니다"></label>' +
                '<div class="bp-actions"><button class="btn btn-primary btn-sm" data-approve="' + esc(b.id) + '">승인(게시)</button>' +
                '<button class="btn btn-line btn-sm" data-reject="' + esc(b.id) + '">반려</button></div>'
              : '<p class="srcline">' + (b.review_note ? "운영자 메모: " + esc(b.review_note) : "검토 완료 · " + esc(dateText(b.reviewed_at))) + "</p>";
            return '<article class="bp-card adm"><div class="bp-head">' + statusPill(b.status) +
              '<span class="bp-entity">' + esc(b.entity_name) + "</span>" +
              '<span class="bp-dist">' + esc(b.district || "") + "</span>" +
              '<span class="bp-date">' + esc(dateText(b.created_at)) + " 제출</span></div>" +
              "<h3>" + esc(b.title) + "</h3>" +
              '<div class="bp-body">' + esc(b.body).replace(/\n/g, "<br>") + "</div>" +
              '<p class="srcline">작성자 ' + esc(b.author_name) + (b.author_title ? " · " + esc(b.author_title) : "") +
              " · 확인일 " + esc(dateText(b.verified_on)) + ' · 출처 <a href="' + esc(b.source_url || "#") +
              '" target="_blank" rel="noopener nofollow">' + esc((b.source_url || "").slice(0, 60)) + "</a></p>" + flags + actions + "</article>";
          }).join("");
        }).catch(function (err) { listBox.innerHTML = '<p class="bp-msg">' + esc(err.message) + "</p>"; });
    }

    $all("[data-adm]", root).forEach(function (b) {
      b.addEventListener("click", function () {
        $all("[data-adm]", root).forEach(function (x) { x.classList.toggle("on", x === b); });
        load(b.getAttribute("data-adm"));
      });
    });

    /* ── 회원 승인 ─────────────────────────────────────────────── */
    var mBox = $("[data-adm-members]", root);
    var MSTATUS = { pending: ["승인 대기", "st-pending"], verified: ["승인됨", "st-approved"], rejected: ["반려", "st-rejected"] };
    function loadMembers(status) {
      if (!mBox) return;
      mBox.innerHTML = '<p class="muted">불러오는 중…</p>';
      withAuth(function (tk) {
        return rpc("portal_admin_members", { p_portal_key: PORTAL, p_status: status || null }, tk);
      }).then(function (res) {
        if (!res || !res.ok) { mBox.innerHTML = '<p class="bp-msg">' + esc((res && (res.message || res.code)) || "오류") + "</p>"; return; }
        var rows = res.rows || [];
        if (!rows.length) { mBox.innerHTML = '<p class="muted">해당 상태의 회원이 없습니다.</p>'; return; }
        mBox.innerHTML = rows.map(function (m) {
          var st = MSTATUS[m.verified_status] || [m.verified_status, ""];
          var act = m.verified_status === "pending"
            ? '<label class="field bp-note-field"><span>메모 (선택)</span><input type="text" data-mnote="' + esc(m.id) + '" placeholder="예: 사업자등록증 확인"></label>' +
              '<div class="bp-actions"><button class="btn btn-primary btn-sm" data-mapprove="' + esc(m.id) + '">승인</button>' +
              '<button class="btn btn-line btn-sm" data-mreject="' + esc(m.id) + '">반려</button></div>'
            : '<div class="bp-actions"><button class="btn btn-line btn-sm" type="button" data-mapprove="' + esc(m.id) + '">' +
              (m.verified_status === "verified" ? "승인 유지" : "다시 승인") + "</button>" +
              (m.verified_status === "verified" ? '<button class="btn btn-line btn-sm" type="button" data-mreject="' + esc(m.id) + '">승인 취소·반려</button>' : "") + "</div>";
          return '<article class="bp-card adm"><div class="bp-head"><span class="bst ' + st[1] + '">' + esc(st[0]) + '</span>' +
            '<span class="bp-entity">' + esc(m.entity_name || "(치과명 없음)") + '</span>' +
            '<span class="bp-dist">' + esc(m.district || "") + (m.entity_id ? " · 치과 #" + esc(m.entity_id) : "") + '</span>' +
            '<span class="bp-date">' + esc(dateText(m.created_at)) + ' 가입</span></div>' +
            '<p class="srcline">' + esc(m.contact_name || "") + (m.contact_title ? " · " + esc(m.contact_title) : "") +
            (m.email ? " · " + esc(m.email) : "") + (m.role === "admin" ? " · 운영자" : "") + '</p>' +
            (m.review_note ? '<p class="bp-note">메모: ' + esc(m.review_note) + "</p>" : "") + act + "</article>";
        }).join("");
      }).catch(function (err) { mBox.innerHTML = '<p class="bp-msg">' + esc(err.message) + "</p>"; });
    }

    $all("[data-ms]", root).forEach(function (b) {
      b.addEventListener("click", function () {
        $all("[data-ms]", root).forEach(function (x) { x.classList.toggle("on", x === b); });
        loadMembers(b.getAttribute("data-ms"));
      });
    });

    if (mBox) mBox.addEventListener("click", function (e) {
      var ap = e.target.closest("[data-mapprove]");
      var rj = e.target.closest("[data-mreject]");
      if (!ap && !rj) return;
      var id = (ap || rj).getAttribute(ap ? "data-mapprove" : "data-mreject");
      var noteEl = $('[data-mnote="' + id + '"]', mBox);
      var note = noteEl ? noteEl.value.trim() : "";
      var status = ap ? "verified" : "rejected";
      if (status === "rejected" && !confirm("이 회원을 반려할까요? 반려된 계정은 「검색 최적화 지수」를 볼 수 없습니다.")) return;
      (ap || rj).disabled = true;
      withAuth(function (tk) {
        return rpc("portal_member_decide", { p_member_id: id, p_status: status, p_note: note || null }, tk);
      }).then(function (res) {
        if (!res || !res.ok) { alert("처리하지 못했습니다: " + ((res && (res.message || res.code)) || "")); (ap || rj).disabled = false; return; }
        loadMembers("pending");
      }).catch(function (err) { alert(err.message); (ap || rj).disabled = false; });
    });

    loadMembers("pending");

    listBox.addEventListener("click", function (e) {
      var ap = e.target.closest("[data-approve]");
      var rj = e.target.closest("[data-reject]");
      if (!ap && !rj) return;
      var id = (ap || rj).getAttribute(ap ? "data-approve" : "data-reject");
      var noteEl = $('[data-note="' + id + '"]', listBox);
      var note = noteEl ? noteEl.value.trim() : "";
      var status = ap ? "approved" : "rejected";
      if (status === "rejected" && !note) {
        if (!confirm("반려 사유를 적으면 병원에 그대로 보입니다. 사유 없이 반려할까요?")) return;
      }
      (ap || rj).disabled = true;
      withAuth(function (tk) {
        return rpc("portal_admin_decide", { p_id: id, p_status: status, p_note: note || null }, tk);
      }).then(function (res) {
        if (!res || !res.ok) { alert("처리하지 못했습니다: " + ((res && res.code) || "")); (ap || rj).disabled = false; return; }
        load("pending");
      }).catch(function (err) { alert(err.message); (ap || rj).disabled = false; });
    });

    load("pending");
  }

  /* ---------------------------------------------------------------- 시작 */
  document.addEventListener("DOMContentLoaded", function () {
    captureHashSession().then(function () {
      loadPublicList();
      loadBriefingApp();
      loadAdmin();
    });
  });
})();
