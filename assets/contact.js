/* 덴탈 파인더 고객 문의 — /contact/ 폼 → POST /api/inquiries (2026-12-06)
 *
 * 원칙
 *   - 폼 검증은 화면에서 한 번, 서버(Supabase RPC portal_submit_inquiry)에서 다시 한 번 한다.
 *   - 접수 실패·성공을 같은 자리(role=status)에 보여 주고, 창을 새로 열지 않는다.
 *   - 개인정보는 이 요청 한 번에만 보내고 브라우저에 저장하지 않는다.
 */
(function () {
  "use strict";
  var form = document.querySelector("[data-ct-form]");
  if (!form) return;
  var msg = form.querySelector("[data-ct-msg]");
  var btn = form.querySelector("[data-ct-submit]");
  var started = Date.now();

  var KIND = {
    general: "일반 문의", clinic_info: "치과 정보 정정·보완", briefing: "공식 브리핑·치과 회원",
    index: "검색 최적화 지수", partnership: "제휴·협업", etc: "기타"
  };

  function say(text, kind) {
    if (!msg) return;
    msg.textContent = text || "";
    msg.className = "ct-msg" + (kind ? " " + kind : "");
  }
  function val(name) {
    var el = form.elements[name];
    return el ? String(el.value || "").trim() : "";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (btn && btn.disabled) return;

    var name = val("name"), contact = val("contact"), title = val("title"), body = val("body");
    if (!name) { say("이름을 적어 주세요.", "bad"); form.elements.name.focus(); return; }
    if (!contact) { say("회신받을 이메일 또는 연락처를 적어 주세요.", "bad"); form.elements.contact.focus(); return; }
    if (contact.indexOf("@") >= 0) {
      if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(contact)) {
        say("이메일 주소 형식을 확인해 주세요.", "bad"); form.elements.contact.focus(); return;
      }
    } else if (!/^[0-9+()\-\s]{8,20}$/.test(contact)) {
      say("연락처는 숫자와 -로 적어 주세요(예: 010-0000-0000).", "bad"); form.elements.contact.focus(); return;
    }
    if (title.length < 2) { say("제목을 2자 이상 적어 주세요.", "bad"); form.elements.title.focus(); return; }
    if (body.length < 10) { say("문의 내용을 10자 이상 적어 주세요.", "bad"); form.elements.body.focus(); return; }
    if (!form.elements.agree.checked) {
      say("개인정보 수집·이용에 동의해 주세요.", "bad"); form.elements.agree.focus(); return;
    }

    var payload = {
      name: name, clinic: val("clinic"), contact: contact, kind: val("kind") || "general",
      title: title, body: body, website: val("website"),
      elapsed_ms: Date.now() - started, source_page: "/contact/"
    };
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "보내는 중…"; }
    say("보내는 중…");

    fetch("/api/inquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (x) {
      if (!x.ok || !x.j || x.j.ok !== true) {
        var m = (x.j && (x.j.message || x.j.code)) || "보내지 못했습니다.";
        throw new Error(m);
      }
      var kindLabel = KIND[payload.kind] || "문의";
      form.reset();
      started = Date.now();
      say("접수했습니다. " + kindLabel + "로 받았고, 적어 주신 연락처로 답변드립니다.", "ok");
    }).catch(function (err) {
      say((err && err.message ? err.message : "보내지 못했습니다.") + " 잠시 뒤 다시 시도하시거나 wksun999@gmail.com으로 보내 주세요.", "bad");
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "문의 보내기"; }
    });
  });
})();
