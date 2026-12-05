/* 검색 최적화 지수 측정 모델 설정 — /bot-stats/ 운영자 화면 (2026-12-05)
 *
 * 공개 읽기  POST {SUPABASE}/rest/v1/rpc/portal_search_index_config
 * 운영자 쓰기 POST {SUPABASE}/rest/v1/rpc/portal_search_index_models
 *             POST {SUPABASE}/rest/v1/rpc/portal_search_index_model_save
 *             POST {SUPABASE}/rest/v1/rpc/portal_search_index_model_toggle
 *
 * 로그인 세션은 공식 브리핑 화면(portal.js)과 같은 키(df_portal_session)를 쓴다.
 */
(function () {
  "use strict";
  var SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
  var ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";
  var PORTAL = "dental-finder";
  var SESSION_KEY = "df_portal_session";
  var PROVIDERS = { openai: "OpenAI", gemini: "Google Gemini", anthropic: "Anthropic", perplexity: "Perplexity" };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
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

  function publicList(root) {
    rpc("portal_search_index_config", { p_portal_key: PORTAL }).then(function (j) {
      var models = (j && j.models) || [];
      var active = models.filter(function (m) { return m.is_active; }).length;
      root.innerHTML = '<div class="who"><b>현재 활성 모델 ' + active + '개</b>' +
        '<span class="muted">다음 회차 AEO ' + (15 * active) + '건 · GEO ' + (35 * active) + '건 · 로그인하면 켜고 끌 수 있습니다</span>' +
        '<a class="btn btn-line btn-sm" href="/briefings/#apply">운영자 로그인</a></div>' + table(models, false);
    }).catch(function () {
      root.innerHTML = '<p class="muted">모델 설정을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>';
    });
  }

  function table(rows, canEdit) {
    if (!rows || !rows.length) return '<p class="muted">등록된 모델이 없습니다. 아래에서 추가해 주세요.</p>';
    var tr = rows.map(function (m) {
      var st = m.is_active ? '<span class="state on">사용</span>' : '<span class="state off">중지</span>';
      var web = m.use_web_search ? "켬" : "끔";
      return '<tr><td><b>' + esc(m.display_name) + '</b><br><small class="muted">' + esc(m.model_key) + '</small></td>' +
        '<td>' + esc(PROVIDERS[m.provider] || m.provider) + '</td>' +
        '<td><code>' + esc(m.model_id) + '</code></td><td>' + web + '</td><td class="num">' + esc(m.sort_order) + '</td>' +
        '<td>' + st + '</td>' + (canEdit ?
          '<td><button class="line" type="button" data-edit="' + esc(m.id) + '">수정</button> ' +
          '<button class="line" type="button" data-toggle="' + esc(m.id) + '" data-active="' + (m.is_active ? "1" : "0") + '">' +
          (m.is_active ? "끄기" : "켜기") + '</button></td>' : '') + '</tr>';
    }).join("");
    return '<div class="scroll"><table class="si-t"><thead><tr><th>표시 이름</th><th>제공사</th><th>모델 ID</th>' +
      '<th>웹 검색</th><th class="num">순서</th><th>상태</th>' + (canEdit ? '<th>바꾸기</th>' : '') +
      '</tr></thead><tbody>' + tr + '</tbody></table></div>';
  }

  function formHtml(m) {
    m = m || {};
    var opts = Object.keys(PROVIDERS).map(function (p) {
      return '<option value="' + p + '"' + (m.provider === p ? " selected" : "") + '>' + PROVIDERS[p] + '</option>';
    }).join("");
    return '<div class="row">' +
      '<div><label>표시 이름</label><input type="text" data-f="display_name" value="' + esc(m.display_name || "") + '" placeholder="예: ChatGPT (gpt-4.1-mini)"></div>' +
      '<div><label>제공사</label><select data-f="provider">' + opts + '</select></div>' +
      '<div><label>모델 ID</label><input type="text" data-f="model_id" value="' + esc(m.model_id || "") + '" placeholder="예: gpt-4.1-mini"></div>' +
      '<div><label>모델 키 (고유)</label><input type="text" data-f="model_key" value="' + esc(m.model_key || "") + '" placeholder="영문 소문자·숫자"></div>' +
      '<div><label>순서</label><input type="number" data-f="sort_order" value="' + esc(m.sort_order == null ? 100 : m.sort_order) + '"></div>' +
      '</div>' +
      '<div class="checks"><label><input type="checkbox" data-f="use_web_search"' + (m.use_web_search !== false ? " checked" : "") + '> 웹 검색 사용</label>' +
      '<label><input type="checkbox" data-f="is_active"' + (m.is_active !== false ? " checked" : "") + '> 이 모델 사용</label></div>' +
      '<input type="hidden" data-f="id" value="' + esc(m.id || "") + '">';
  }

  function admin(root, token, email) {
    function load() {
      rpc("portal_search_index_models", { p_portal_key: PORTAL }, token).then(function (j) {
        if (!j || !j.ok) { root.innerHTML = '<p class="bad">운영자 권한이 없습니다.</p>'; return; }
        var rows = j.models || [];
        var active = rows.filter(function (m) { return m.is_active; }).length;
        root.innerHTML = '<div class="who"><span class="state on">운영자</span><b>' + esc(email) + '</b>' +
          '<span class="muted">활성 ' + active + '개 → 다음 회차 AEO ' + (15 * active) + '건 · GEO ' + (35 * active) + '건</span>' +
          '<button class="line" type="button" data-logout>로그아웃</button></div>' +
          table(rows, true) +
          '<h3 style="font-size:13.5px;margin:16px 0 0">모델 추가 / 수정</h3>' +
          '<div data-form>' + formHtml(null) + '</div>' +
          '<div class="checks" style="margin-top:10px"><button type="button" data-save>저장</button>' +
          '<button class="line" type="button" data-reset>새 모델로 비우기</button></div>' +
          '<p class="msg" data-msg></p>';
        Array.prototype.forEach.call(root.querySelectorAll("[data-edit]"), function (b) {
          b.addEventListener("click", function () {
            var m = rows.filter(function (x) { return x.id === b.getAttribute("data-edit"); })[0];
            if (!m) return;
            $("[data-form]", root).innerHTML = formHtml(m);
            var msg = $("[data-msg]", root); if (msg) msg.textContent = "‘" + m.display_name + "’을 고치는 중입니다.";
          });
        });
        Array.prototype.forEach.call(root.querySelectorAll("[data-toggle]"), function (b) {
          b.addEventListener("click", function () {
            b.disabled = true;
            rpc("portal_search_index_model_toggle", { p_id: b.getAttribute("data-toggle"), p_is_active: b.getAttribute("data-active") !== "1" }, token)
              .then(function (res) {
                if (!res || !res.ok) throw new Error((res && res.code) || "실패");
                load();
              }).catch(function (e) { b.disabled = false; alert("바꾸지 못했습니다: " + e.message); });
          });
        });
        var save = $("[data-save]", root), reset = $("[data-reset]", root);
        if (save) save.addEventListener("click", function () {
          var g = function (k) { var el = root.querySelector('[data-f="' + k + '"]'); return el ? el.value.trim() : ""; };
          var cb = function (k) { var el = root.querySelector('[data-f="' + k + '"]'); return !!(el && el.checked); };
          save.disabled = true;
          rpc("portal_search_index_model_save", {
            p_portal_key: PORTAL, p_id: g("id") || null, p_model_key: g("model_key"), p_provider: g("provider"),
            p_model_id: g("model_id"), p_display_name: g("display_name"),
            p_use_web_search: cb("use_web_search"), p_is_active: cb("is_active"),
            p_sort_order: parseInt(g("sort_order"), 10) || 100
          }, token).then(function (res) {
            save.disabled = false;
            var msg = $("[data-msg]", root);
            if (!res || !res.ok) { if (msg) msg.innerHTML = '<span class="bad">' + esc((res && res.message) || res.code || "저장하지 못했습니다.") + '</span>'; return; }
            load();
            var m2 = $("[data-msg]", root); if (m2) m2.innerHTML = '<span class="ok">저장했습니다. 다음 측정부터 적용됩니다.</span>';
          }).catch(function (e) { save.disabled = false; var msg = $("[data-msg]", root); if (msg) msg.innerHTML = '<span class="bad">' + esc(e.message) + '</span>'; });
        });
        if (reset) reset.addEventListener("click", function () {
          $("[data-form]", root).innerHTML = formHtml(null);
        });
        var lo = $("[data-logout]", root);
        if (lo) lo.addEventListener("click", function () { writeSession(null); location.reload(); });
      }).catch(function (e) {
        root.innerHTML = '<p class="bad">불러오지 못했습니다: ' + esc(e.message) + '</p>';
      });
    }
    load();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var root = $("[data-si-models]");
    if (!root) return;
    var s = readSession();
    if (!s) { publicList(root); return; }
    freshToken().then(function (token) {
      if (!token) { publicList(root); return; }
      rpc("portal_is_admin", { p_portal_key: PORTAL }, token).then(function (ok) {
        if (ok) admin(root, token, s.email || "");
        else publicList(root);
      }).catch(function () { publicList(root); });
    });
  });
})();
