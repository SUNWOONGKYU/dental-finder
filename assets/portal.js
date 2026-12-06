/* Finder World 포털 엔진 v2 — 공식 브리핑 · 소셜 로그인 · 소속 치과병원 인증 · 운영자 승인 (의존성 없음)
 *
 * 쓰이는 곳
 *   /briefings/            — 승인된 공식 브리핑 목록 + 카카오·네이버·구글 원클릭 로그인
 *   /briefings/admin/      — 운영자 승인 화면(브리핑·소속 인증)
 *   /clinic/{id}/          — 치과 상세 안의 「공식 브리핑」 섹션([data-briefing-slot])
 *
 * 통신
 *   공개 목록   GET  /api/briefings?clinic_id=…
 *   로그인      구글 → Supabase OAuth / 카카오·네이버 → /api/auth/{provider}/login
 *   회원·제출   POST {SUPABASE}/rest/v1/rpc/portal_*   (Authorization: 회원 토큰)
 *   증빙 업로드 POST /api/portal/doc          (사업자등록증 → 비공개 버킷)
 *   증빙 열람   GET  /api/portal/doc-url?member_id=…  (운영자만, 10분 서명 URL)
 *
 * 2026-12-06 개편
 *   - 일반 이메일·비밀번호 가입/로그인을 없앴다. 카카오·네이버·구글 원클릭만 남겼다.
 *   - 소셜 로그인 = 일반 회원. 공식 브리핑 작성·검색 최적화 지수는
 *     「소속 치과병원 + 담당자 이름·직책 + 사업자등록증 사본」을 운영자가 확인해 승인한 뒤에만 열린다.
 */
(function () {
  "use strict";

  var SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
  var ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";
  var PORTAL = "dental-finder";
  var SESSION_KEY = "df_portal_session";
  var PROVIDER_LABEL = { kakao: "카카오", naver: "네이버", google: "구글", email: "이메일" };

  /* 문구 자동 심사 — 서버(portal_submit_briefing)와 같은 목록을 화면에서 먼저 보여준다. */
  var BLOCK = ["완치", "100%", "무조건", "최고", "최상", "유일", "1등", "유일무이", "부작용 없", "부작용이 없",
    "통증 없", "통증이 없", "최저가", "특가", "반값", "전액 무료", "국내 최대", "업계 1위", "보장"];
  var WARN = ["최신", "고급", "프리미엄", "이벤트", "할인", "무료", "파격", "대박", "특별", "추천"];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function providerLabel(p) { return PROVIDER_LABEL[p] || p || ""; }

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
  function signOut() { writeSession(null); location.href = location.pathname; }

  /* 소셜 로그인으로 돌아왔을 때: 주소 뒤(#access_token=…)를 세션으로 옮긴다. */
  function captureHashSession() {
    if (!location.hash || location.hash.length < 8) return Promise.resolve(false);
    var p;
    try { p = new URLSearchParams(location.hash.replace(/^#/, "")); } catch (e) { return Promise.resolve(false); }

    var errMsg = p.get("auth_error");
    if (errMsg) {
      try { sessionStorage.setItem("df_auth_flash", errMsg); } catch (e) {}
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      return Promise.resolve(false);
    }

    var at = p.get("access_token");
    if (!at) return Promise.resolve(false);
    var ei = parseInt(p.get("expires_in"), 10) || 3600;
    var s = {
      access_token: at, refresh_token: p.get("refresh_token"),
      expires_at: Date.now() + ei * 1000, email: "", user_id: null,
      provider: p.get("provider") || ""
    };
    writeSession(s);
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    return fetch(SUPABASE_URL + "/auth/v1/user", { headers: authHeaders(at) })
      .then(function (r) { return r.json(); })
      .then(function (u) {
        if (u && u.id) {
          s.user_id = u.id;
          s.email = u.email || "";
          s.provider = (u.user_metadata && u.user_metadata.df_provider) ||
            (u.app_metadata && u.app_metadata.provider) || s.provider;
          writeSession(s);
        }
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
    if (!j) return "처리하지 못했습니다.";
    var m = j.message || j.error_description || j.msg || j.error || "";
    if (/Invalid login credentials/i.test(m)) return "이메일 또는 비밀번호가 맞지 않습니다.";
    if (/rate limit|too many/i.test(m)) return "요청이 잠시 많습니다. 1~2분 뒤 다시 시도해 주세요.";
    return m || "처리하지 못했습니다.";
  }

  /* 운영자 비상 로그인에만 쓴다(공개 화면에는 없다). */
  function signIn(email, password) {
    return fetch(SUPABASE_URL + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: authHeaders(), body: JSON.stringify({ email: email, password: password })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
      if (!x.ok) throw new Error(authError(x.j));
      var s = {
        access_token: x.j.access_token, refresh_token: x.j.refresh_token,
        expires_at: Date.now() + ((x.j.expires_in || 3600) * 1000),
        email: (x.j.user && x.j.user.email) || email,
        user_id: x.j.user && x.j.user.id,
        provider: (x.j.user && x.j.user.app_metadata && x.j.user.app_metadata.provider) || "email"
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
        email: (j.user && j.user.email) || s.email, user_id: j.user && j.user.id,
        provider: s.provider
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

  /* ---------------------------------------------------------------- 치과 목록 */
  function loadClinics() {
    return fetch("/briefings/clinics.json")
      .then(function (r) { return r.json(); })
      .then(function (list) { return Array.isArray(list) ? list : []; })
      .catch(function () { return []; });
  }
  function clinicLabel(c) {
    return c.name + " · " + (c.gu_name || c.gu || "") + " " + (c.dong || "") + " (#" + c.id + ")";
  }
  function clinicDatalist(list) {
    return '<datalist id="df-clinic-list">' + list.map(function (c) {
      return '<option value="' + esc(clinicLabel(c)) + '"></option>';
    }).join("") + "</datalist>";
  }
  function findClinic(list, label) {
    var v = String(label || "").trim();
    if (!v) return null;
    // 끝의 (#치과번호) 로 먼저 찾는다 — 목록 표기가 조금 달라도 번호가 맞으면 받는다.
    var m = v.match(/\(#([0-9]{1,6})\)\s*$/);
    if (m) {
      for (var i = 0; i < list.length; i++) if (String(list[i].id) === m[1]) return list[i];
    }
    for (var j = 0; j < list.length; j++) if (clinicLabel(list[j]) === v) return list[j];
    // 이름만 적어도 유일하면 받아 준다.
    var hits = list.filter(function (c) { return c.name === v; });
    return hits.length === 1 ? hits[0] : null;
  }

  /* ---------------------------------------------------------------- 로그인 화면 */
  function appShell(root) {
    root.innerHTML =
      '<div data-bp-intro>' +
      '<p class="bp-social-lead">가입과 로그인을 나누지 않습니다. 아래 버튼 하나로 바로 시작됩니다.</p>' +
      '<div class="bp-social">' +
      '<a class="bp-sns bp-sns-kakao" data-bp-sns="kakao" href="/api/auth/kakao/login">' +
      '<span class="bp-sns-ico" aria-hidden="true">' + icoKakao() + "</span>카카오로 시작하기</a>" +
      '<a class="bp-sns bp-sns-naver" data-bp-sns="naver" href="/api/auth/naver/login">' +
      '<span class="bp-sns-ico" aria-hidden="true">N</span>네이버로 시작하기</a>' +
      '<a class="bp-sns bp-sns-google" data-bp-sns="google" href="' + SUPABASE_URL + '/auth/v1/authorize?provider=google&redirect_to=' +
      encodeURIComponent(location.origin + "/briefings/") + '">' +
      '<span class="bp-sns-ico" aria-hidden="true">' + icoGoogle() + "</span>Google로 시작하기</a>" +
      "</div>" +
      '<p class="bp-notice" data-bp-auth-note hidden></p>' +
      '<p class="bp-srcline">로그인 정보는 회원 확인에만 쓰고 다른 곳에 넘기지 않습니다. ' +
      "처음 누르면 그대로 가입됩니다.</p>" +
      "</div>" +
      '<div data-bp-panel="member" hidden></div>';
  }

  function icoKakao() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" ' +
      'd="M12 3C6.9 3 2.8 6.2 2.8 10.1c0 2.5 1.6 4.7 4.1 6.1l-1 3.7c-.1.4.4.7.7.4l4.3-2.9c.4.1.8.1 1.1.1 5.1 0 9.2-3.2 9.2-7.2S17.1 3 12 3z"/></svg>';
  }
  function icoGoogle() {
    return '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">' +
      '<path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.8 6.1C12.2 13.2 17.6 9.5 24 9.5z"/>' +
      '<path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-2.8-.4-4.1H24v8.1h12.6c-.3 2.1-1.7 5.2-4.9 7.3l7.6 5.9c4.5-4.2 6.8-10.3 6.8-17.2z"/>' +
      '<path fill="#FBBC05" d="M10.3 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.5 10.8l7.8-6.1z"/>' +
      '<path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.6-5.9c-2 1.4-4.8 2.4-8.4 2.4-6.4 0-11.8-3.7-13.7-8.9l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/></svg>';
  }

  function showAuthFlash(root) {
    var msg = "";
    try { msg = sessionStorage.getItem("df_auth_flash") || ""; sessionStorage.removeItem("df_auth_flash"); } catch (e) {}
    var el = $("[data-bp-auth-note]", root);
    if (el && msg) { el.hidden = false; el.textContent = msg; el.className = "bp-notice bad"; }
  }

  function loadBriefingApp() {
    var root = $("[data-briefing-app]");
    if (!root) return;
    appShell(root);
    showAuthFlash(root);

    // 지금 켜져 있는 로그인 경로만 눌리게 한다.
    fetch("/api/auth/providers").then(function (r) { return r.json(); }).then(function (d) {
      var p = (d && d.providers) || {};
      $all("[data-bp-sns]", root).forEach(function (a) {
        var k = a.getAttribute("data-bp-sns");
        if (!p[k]) {
          a.classList.add("off");
          a.setAttribute("aria-disabled", "true");
          a.addEventListener("click", function (e) {
            e.preventDefault();
            var el = $("[data-bp-auth-note]", root);
            if (el) {
              el.hidden = false;
              el.className = "bp-notice bad";
              el.textContent = providerLabel(k) + " 로그인은 준비 중입니다. 지금은 Google로 시작해 주세요.";
            }
          });
        }
      });
    }).catch(function () {});

    paintMember();
  }

  /* ---------------------------------------------------------------- 회원 상태 */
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
    if (panel) panel.hidden = false;
    panel.innerHTML = '<p class="bp-msg">확인 중…</p>';

    withAuth(function (token) {
      return rpc("portal_my_membership", { p_portal_key: PORTAL }, token).then(function (m) {
        return { member: m, token: token };
      });
    }).then(function (x) {
      var m = x.member;
      if (m && m.role === "admin" && !m.entity_id) {
        renderAdminCard(panel, s, x.token);
        return;
      }
      if (!m || !m.entity_id) {
        renderRegisterForm(panel, s, x.token);
        return;
      }
      renderMemberPanel(panel, m, x.token, s);
    }).catch(function (err) {
      var msg = String(err && err.message || "");
      // 만료·손상된 토큰이면 세션을 버리고 다시 로그인하게 한다.
      if (msg.indexOf("login_required") >= 0 || /key|jwt|token|expired|invalid/i.test(msg)) {
        writeSession(null); paintMember(); return;
      }
      panel.innerHTML = '<p class="bp-msg">회원 정보를 불러오지 못했습니다 · ' + esc(msg) + "</p>";
    });
  }

  function whoLine(s, m) {
    var prov = providerLabel((m && m.provider) || s.provider);
    var who = (m && m.contact_name) ? esc(m.contact_name) : "";
    var title = (m && m.contact_title) ? " · " + esc(m.contact_title) : "";
    var mail = s.email && s.email.indexOf("@social.dentalfinder.onemacs.com") < 0 ? esc(s.email) : "";
    return (prov ? '<span class="bst st-approved">' + esc(prov) + " 로그인</span> " : "") +
      (who || title ? "<b>" + who + "</b>" + title : "") +
      (mail ? '<span class="muted">' + (who || title ? " · " : "") + mail + "</span>" : "");
  }

  /* 운영자 계정: 소속 인증 신청 대신 승인 화면으로 안내한다. */
  function renderAdminCard(panel, s, token) {
    panel.innerHTML =
      '<div class="bp-who"><span class="bst st-approved">운영자</span> <b>' + esc(s.email || "") + "</b>" +
      '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button></div>' +
      '<div class="bp-note">운영자 계정입니다. 치과 회원의 소속 인증과 브리핑 승인은 ' +
      '<a href="/briefings/admin/">승인 화면</a>에서 하고, 접속 현황은 <a href="/bot-stats/">접속 현황판</a>에서 봅니다.</div>';
    $("[data-bp-logout]", panel).addEventListener("click", signOut);
  }

  /* ---------------------------------------------------------------- 소속 치과병원 인증 신청 */
  function renderRegisterForm(panel, s, token) {
    panel.innerHTML =
      '<div class="bp-who">' + whoLine(s, null) +
      ' <span class="muted">일반 회원으로 로그인됐습니다.</span>' +
      '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button></div>' +
      '<div class="bp-verify-intro">' +
      "<h3>소속 치과병원 인증</h3>" +
      "<p>공식 브리핑 작성과 검색 최적화 지수는 <b>소속 치과병원 인증</b>을 받은 뒤에 열립니다. " +
      "아래에 소속 치과병원과 담당자 정보를 적고 <b>사업자등록증 사본</b>을 한 장 올려 주세요.</p>" +
      '<ol class="bp-steps"><li>신청서 보내기</li><li>운영자가 사업자등록증 확인</li><li>등록된 치과병원 대표전화로 10초 확인 전화</li><li>승인 — 브리핑 작성 열림</li></ol>' +
      "</div>" +
      '<form class="bp-form" data-bp-register>' +
      '<label class="field"><span>소속 치과병원 선택</span>' +
      '<input name="clinic" list="df-clinic-list" autocomplete="off" required placeholder="치과병원 이름을 입력하고 목록에서 골라 주세요"></label>' +
      clinicDatalistPlaceholder() +
      '<label class="field"><span>담당자 이름</span><input name="contact_name" required maxlength="40" placeholder="예: 김원장"></label>' +
      '<label class="field"><span>직책</span><input name="contact_title" maxlength="40" placeholder="예: 원장 / 실장"></label>' +
      '<label class="field"><span>사업자등록증 사본</span>' +
      '<input type="file" name="doc" accept="image/jpeg,image/png,image/webp,application/pdf">' +
      '<span class="bp-hint">휴대폰으로 찍은 사진 그대로 올리시면 됩니다. PDF도 됩니다. (10MB 이하)</span></label>' +
      '<label class="bp-check-line"><input type="checkbox" name="phone_only"> 사업자등록증 사본 없이, 등록된 치과병원 대표전화 확인으로 신청합니다</label>' +
      '<button class="btn btn-primary" type="submit">소속 인증 신청</button>' +
      '<p class="bp-msg" data-bp-reg-msg role="status" aria-live="polite"></p>' +
      '<p class="srcline">사업자등록증은 비공개 저장소에 보관하고 운영자만 확인합니다. ' +
      "인증 목적을 다하면 회원 탈퇴·삭제 요청 때 함께 지웁니다.</p>" +
      "</form>";

    loadClinics().then(function (list) {
      var dl = $("datalist#df-clinic-list", panel);
      if (dl) dl.outerHTML = clinicDatalist(list);
      var form = $("[data-bp-register]", panel);
      form._clinics = list;
    });

    $("[data-bp-logout]", panel).addEventListener("click", signOut);

    var form = $("[data-bp-register]", panel);
    var msg = $("[data-bp-reg-msg]", panel);
    var fileInput = form.querySelector('input[name="doc"]');
    var phoneOnly = form.querySelector('input[name="phone_only"]');
    phoneOnly.addEventListener("change", function () {
      fileInput.disabled = phoneOnly.checked;
      if (phoneOnly.checked) fileInput.value = "";
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var list = form._clinics || [];
      var clinic = findClinic(list, form.clinic.value);
      if (!clinic) { msg.textContent = "소속 치과병원을 목록에서 골라 주세요."; form.clinic.focus(); return; }
      var name = form.contact_name.value.trim();
      if (!name) { msg.textContent = "담당자 이름을 적어 주세요."; form.contact_name.focus(); return; }
      var only = phoneOnly.checked;
      var file = fileInput.files && fileInput.files[0];
      if (!only && !file) { msg.textContent = "사업자등록증 사본을 한 장 올려 주세요. 사본이 없으면 아래 확인란을 체크해 주세요."; return; }
      if (only && !confirm("사업자등록증 없이 대표전화 확인으로 신청할까요? 운영자가 등록된 치과병원 대표전화로 확인합니다.")) return;

      msg.textContent = only ? "신청하는 중…" : "사업자등록증 올리는 중…";
      var docPath = null;

      var upload = only ? Promise.resolve(null) : uploadDoc(token, file).then(function (r) {
        docPath = r.path;
        return r;
      });

      upload.then(function () {
        msg.textContent = "신청하는 중…";
        return withAuth(function (tk) {
          return rpc("portal_register_member", {
            p_portal_key: PORTAL,
            p_entity_id: clinic.id,
            p_contact_name: name,
            p_contact_title: form.contact_title.value.trim(),
            p_doc_path: docPath,
            p_phone_only: only
          }, tk);
        });
      }).then(function (res) {
        if (!res || !res.ok) {
          msg.innerHTML = '<span class="bp-scan bad">' + esc((res && res.message) || "신청하지 못했습니다.") + "</span>";
          return;
        }
        paintMember();
      }).catch(function (err) {
        if (err && err.code === "too_large") msg.innerHTML = '<span class="bp-scan bad">10MB 이하 사진만 올릴 수 있습니다.</span>';
        else if (err && err.code === "bad_type") msg.innerHTML = '<span class="bp-scan bad">JPEG·PNG·WEBP 사진이나 PDF만 올릴 수 있습니다.</span>';
        else msg.innerHTML = '<span class="bp-scan bad">' + esc(err.message || "신청하지 못했습니다.") + "</span>";
      });
    });
  }

  function clinicDatalistPlaceholder() {
    return '<datalist id="df-clinic-list"></datalist>';
  }

  function uploadDoc(token, file) {
    var fd = new FormData();
    fd.append("file", file);
    return fetch("/api/portal/doc", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: fd
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok || !j.ok) {
          var err = new Error((j && j.message) || "업로드하지 못했습니다.");
          err.code = j && j.code;
          throw err;
        }
        return j;
      });
    });
  }

  /* ---------------------------------------------------------------- 회원 패널 */
  function renderMemberPanel(panel, m, token, s) {
    var verified = m.verified_status === "verified" || m.role === "admin";
    var providerNote = providerLabel(m.provider || s.provider);
    var head =
      '<div class="bp-who"><span class="bst ' + (verified ? "st-approved" : "st-pending") + '">' +
      (m.role === "admin" ? "운영자" : verified ? "소속 인증 완료" : "소속 인증 확인 중") + "</span>" +
      "<b>" + esc(m.entity_name || "") + "</b>" +
      '<span class="muted">' + esc(m.contact_name || "") + (m.contact_title ? " · " + esc(m.contact_title) : "") +
      (providerNote ? " · " + esc(providerNote) + " 로그인" : "") + "</span>" +
      '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button>' +
      (m.role === "admin" ? ' <a class="btn btn-line btn-sm" href="/briefings/admin/">승인 화면</a>' : "") +
      (m.role === "admin" ? ' <a class="btn btn-line btn-sm" href="/bot-stats/">접속 현황</a>' : "") +
      "</div>";

    if (!verified) {
      var pending = m.verified_status === "rejected";
      panel.innerHTML = head +
        '<div class="bp-note" style="border-left:4px solid ' + (pending ? "#c25a4a" : "#d9a441") + '">' +
        "<b>" + (pending ? "소속 인증이 반려되었습니다." : "소속 인증을 확인하고 있습니다.") + "</b> " +
        (pending
          ? (m.review_note ? esc(m.review_note) + " " : "") + "아래에서 다시 신청할 수 있습니다."
          : "운영자가 사업자등록증을 확인하고 등록된 치과병원 대표전화로 10초 확인 전화를 드린 뒤 승인합니다. 승인되면 브리핑 작성과 검색 최적화 지수가 열립니다.") +
        "</div>" +
        '<dl class="bp-meta">' +
        "<div><dt>소속 치과병원</dt><dd>" + esc(m.entity_name || "") + (m.district ? " · " + esc(m.district) : "") + "</dd></div>" +
        "<div><dt>담당자</dt><dd>" + esc(m.contact_name || "") + (m.contact_title ? " · " + esc(m.contact_title) : "") + "</dd></div>" +
        "<div><dt>확인 방법</dt><dd>" + (m.verify_method === "phone" ? "등록된 대표전화 확인" : "사업자등록증 사본" + (m.doc_name ? " (" + esc(m.doc_name) + ")" : "")) + "</dd></div>" +
        "<div><dt>신청일</dt><dd>" + esc(dateText(m.created_at)) + "</dd></div>" +
        "</dl>" +
        '<div class="bp-actions"><button class="btn btn-line" type="button" data-bp-reapply>' +
        (pending ? "다시 신청" : "신청 정보 고치기") + "</button></div>";
      $("[data-bp-logout]", panel).addEventListener("click", signOut);
      $("[data-bp-reapply]", panel).addEventListener("click", function () { renderRegisterForm(panel, s, token); });
      return;
    }

    panel.innerHTML = head +
      /* 검색 최적화 지수 — 소속 인증을 받은 회원·운영자만 열린다. */
      '<div class="bp-index">' +
      '<div><h3>검색 최적화 지수 <span class="bp-index-tag">SEO · AEO · GEO</span></h3>' +
      "<p>우리 치과가 검색엔진과 AI 답변에 어떻게 잡히는지 확인하고, 부족한 부분을 공식 브리핑으로 보강하세요.</p></div>" +
      '<a class="btn btn-primary btn-sm" href="/search-index/">검색 최적화 지수 열기</a>' +
      "</div>" +
      '<form class="bp-form bp-submit" data-bp-submit>' +
      "<h3>공식 브리핑 작성</h3>" +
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
      root.innerHTML = '<div class="bp-note">운영자 전용 화면입니다. ' +
        '운영자 계정으로 로그인해 주세요.</div>' +
        '<details class="bp-oplogin"><summary>운영자 로그인 (이메일)</summary>' +
        '<form class="bp-form" data-bp-oplogin style="margin-top:12px">' +
        '<label class="field"><span>이메일</span><input type="email" name="email" autocomplete="username" required></label>' +
        '<label class="field"><span>비밀번호</span><input type="password" name="password" autocomplete="current-password" required></label>' +
        '<button class="btn btn-primary" type="submit">로그인</button>' +
        '<p class="bp-msg" data-bp-oplogin-msg></p></form></details>' +
        '<p class="srcline">치과 회원은 <a href="/briefings/">공식 브리핑</a>에서 카카오·네이버·구글로 로그인합니다.</p>';
      $("[data-bp-oplogin]", root).addEventListener("submit", function (e) {
        e.preventDefault();
        var f = e.target, msg = $("[data-bp-oplogin-msg]", root);
        msg.textContent = "로그인 중…";
        signIn(f.email.value.trim(), f.password.value).then(function () { loadAdmin(); })
          .catch(function (err) { msg.textContent = err.message; });
      });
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
      '<div class="bp-who"><span class="bst st-approved">운영자</span> <b>' +
      esc(s.email && s.email.indexOf("@social.dentalfinder.onemacs.com") < 0 ? s.email : (providerLabel(s.provider) || "로그인") + " 계정") + "</b>" +
      '<button class="btn btn-line btn-sm" type="button" data-bp-logout>로그아웃</button></div>' +
      '<h2 style="margin:18px 0 6px;font-size:17px">소속 치과병원 인증 승인</h2>' +
      '<p class="srcline">사업자등록증을 확인하고, DB에 등록된 치과병원 대표전화로 10초 확인 전화를 한 뒤 승인합니다.</p>' +
      '<div class="bp-filter" data-adm-mstatus><button class="on" data-ms="pending">승인 대기</button>' +
      '<button data-ms="verified">승인됨</button><button data-ms="rejected">반려</button><button data-ms="">전체</button></div>' +
      '<div data-adm-members><p class="muted">불러오는 중…</p></div>' +
      '<h2 style="margin:30px 0 6px;font-size:17px">브리핑 승인</h2>' +
      '<div class="bp-filter"><button class="on" data-adm="pending">승인 대기</button>' +
      '<button data-adm="approved">게시됨</button><button data-adm="rejected">반려</button>' +
      '<button data-adm="">전체</button></div>' +
      '<div data-bp-admin-list><p class="muted">불러오는 중…</p></div>';

    $("[data-bp-logout]", root).addEventListener("click", signOut);
    var listBox = $("[data-bp-admin-list]", root);
    var mBox = $("[data-adm-members]", root);

    /* ── 회원(소속 인증) 승인 ─────────────────────────────────────── */
    var MSTATUS = { pending: ["확인 중", "st-pending"], verified: ["승인됨", "st-approved"], rejected: ["반려", "st-rejected"] };
    var clinicMap = {};
    loadClinics().then(function (list) {
      list.forEach(function (c) { clinicMap[String(c.id)] = c; });
      if (mBox && !mBox._loaded) { loadMembers("pending"); mBox._loaded = true; }
    });

    function siteTel(c) { return (c && (c.phone || c.tel)) || ""; }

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
          var c = clinicMap[String(m.entity_id || "")] || {};
          var tel = siteTel(c);
          var docBtn = m.doc_path
            ? '<button class="btn btn-line btn-sm" type="button" data-doc="' + esc(m.id) + '">사업자등록증 보기</button>'
            : '<span class="bp-tag">서류 없음 · 대표전화 확인 신청</span>';
          var act = m.verified_status === "pending"
            ? '<label class="field bp-note-field"><span>메모 (선택)</span><input type="text" data-mnote="' + esc(m.id) + '" placeholder="예: 대표전화 10초 확인 완료"></label>' +
              '<div class="bp-actions"><button class="btn btn-primary btn-sm" data-mapprove="' + esc(m.id) + '">승인</button>' +
              '<button class="btn btn-line btn-sm" data-mreject="' + esc(m.id) + '">반려</button></div>'
            : '<div class="bp-actions"><button class="btn btn-line btn-sm" type="button" data-mapprove="' + esc(m.id) + '">' +
              (m.verified_status === "verified" ? "승인 유지" : "다시 승인") + "</button>" +
              (m.verified_status === "verified" ? '<button class="btn btn-line btn-sm" type="button" data-mreject="' + esc(m.id) + '">승인 취소·반려</button>' : "") + "</div>";
          return '<article class="bp-card adm"><div class="bp-head"><span class="bst ' + st[1] + '">' + esc(st[0]) + "</span>" +
            '<span class="bp-entity">' + esc(m.entity_name || "(치과명 없음)") + "</span>" +
            '<span class="bp-dist">' + esc(m.district || "") + (m.entity_id ? " · 치과 #" + esc(m.entity_id) : "") + "</span>" +
            '<span class="bp-date">' + esc(dateText(m.created_at)) + " 신청</span></div>" +
            '<dl class="bp-clinic-info">' +
            "<div><dt>상호</dt><dd>" + esc(m.entity_name || "") + "</dd></div>" +
            "<div><dt>주소</dt><dd>" + esc(m.address || c.addr || "—") + "</dd></div>" +
            "<div><dt>등록 대표전화</dt><dd>" + (tel ? '<a href="tel:' + esc(tel.replace(/[^0-9+]/g, "")) + '">' + esc(tel) + "</a>" : "—") + "</dd></div>" +
            "</dl>" +
            '<p class="srcline">담당자 ' + esc(m.contact_name || "") + (m.contact_title ? " · " + esc(m.contact_title) : "") +
            (m.email && m.email.indexOf("@social.dentalfinder.onemacs.com") < 0 ? " · " + esc(m.email) : "") +
            " · " + esc(providerLabel(m.provider) || "—") + " 로그인" +
            (m.verify_method === "phone" ? " · 대표전화 확인 신청" : " · 사업자등록증 첨부") + "</p>" +
            '<div class="bp-actions">' + docBtn + "</div>" +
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
      var docBtn = e.target.closest("[data-doc]");
      if (docBtn) {
        var win = window.open("", "_blank"); // 팝업 차단을 피하려면 클릭 순간에 먼저 연다.
        docBtn.disabled = true;
        var old = docBtn.textContent;
        docBtn.textContent = "여는 중…";
        fetch("/api/portal/doc-url?member_id=" + encodeURIComponent(docBtn.getAttribute("data-doc")), {
          headers: { Authorization: "Bearer " + token }
        }).then(function (r) { return r.json(); }).then(function (j) {
          docBtn.disabled = false;
          docBtn.textContent = old;
          if (!j || !j.ok || !j.url) {
            if (win) win.close();
            alert("사업자등록증을 열지 못했습니다. (" + ((j && j.code) || "오류") + ")");
            return;
          }
          if (win) win.location.href = j.url;
          else window.location.href = j.url;
        }).catch(function () {
          if (win) win.close();
          docBtn.disabled = false; docBtn.textContent = old;
          alert("사업자등록증을 열지 못했습니다.");
        });
        return;
      }
      var ap = e.target.closest("[data-mapprove]");
      var rj = e.target.closest("[data-mreject]");
      if (!ap && !rj) return;
      var id = (ap || rj).getAttribute(ap ? "data-mapprove" : "data-mreject");
      var noteEl = $('[data-mnote="' + id + '"]', mBox);
      var note = noteEl ? noteEl.value.trim() : "";
      var status = ap ? "verified" : "rejected";
      if (status === "rejected" && !confirm("이 회원의 소속 인증을 반려할까요? 반려된 계정은 브리핑 작성과 검색 최적화 지수를 쓸 수 없습니다.")) return;
      (ap || rj).disabled = true;
      withAuth(function (tk) {
        return rpc("portal_member_decide", { p_member_id: id, p_status: status, p_note: note || null }, tk);
      }).then(function (res) {
        if (!res || !res.ok) { alert("처리하지 못했습니다: " + ((res && (res.message || res.code)) || "")); (ap || rj).disabled = false; return; }
        loadMembers("pending");
      }).catch(function (err) { alert(err.message); (ap || rj).disabled = false; });
    });

    /* ── 브리핑 승인 ─────────────────────────────────────────────── */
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
