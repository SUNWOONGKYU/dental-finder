/**
 * /api/inquiries — 덴탈 파인더 고객 문의 (2026-12-06)
 *
 * POST  공개 접수. /contact/ 폼이 보낸 JSON 을 검증한 뒤 Supabase RPC
 *       portal_submit_inquiry 를 anon 키로 부른다. 테이블(df_inquiries)은 직접 쓰지 않는다.
 * GET   운영자 목록. Authorization: 회원 토큰 → portal_is_admin 확인 → portal_admin_inquiries.
 *
 * 지키는 것
 *   - IP·쿠키·전체 UA 를 저장하지 않는다(접속 통계와 같은 원칙).
 *   - 허니팟(website)과 너무 빠른 제출(elapsed_ms < 1500)은 봇으로 보고 조용히 거절한다.
 *   - 오류는 항상 JSON 으로 돌려준다(화면이 r.json() 으로 읽는다).
 */

const DEFAULT_SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

function bearer(request) {
  const h = request.headers.get("Authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

function baseEnv(env) {
  return {
    base: ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, ""),
    key: (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY,
  };
}

function str(v, max) {
  return String(v == null ? "" : v).trim().slice(0, max);
}

async function rpc(base, key, name, body, token) {
  const res = await fetch(base + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + (token || key),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
  return { res, data, text };
}

async function isAdmin(base, key, token) {
  try {
    const { res, data } = await rpc(base, key, "portal_is_admin", { p_portal_key: "dental-finder" }, token);
    return res.ok && data === true;
  } catch (_) {
    return false;
  }
}

/* ── 접수 (공개) ─────────────────────────────────────────────────────── */
export const onRequestPost = async ({ request, env }) => {
  const { base, key } = baseEnv(env);
  let p;
  try {
    p = await request.json();
  } catch (_) {
    return json({ ok: false, code: "bad_json", message: "요청 형식을 확인해 주세요." }, 400);
  }
  if (!p || typeof p !== "object") {
    return json({ ok: false, code: "bad_json", message: "요청 형식을 확인해 주세요." }, 400);
  }

  // 봇 거르기: 허니팟에 값이 있거나, 폼을 연 지 1.5초 안에 보냈으면 조용히 성공처럼 돌려준다.
  if (str(p.website, 200)) return json({ ok: true, id: null });
  const elapsed = Number(p.elapsed_ms);
  if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 1500) return json({ ok: true, id: null });

  try {
    const { res, data, text } = await rpc(base, key, "portal_submit_inquiry", {
      p_portal_key: "dental-finder",
      p_name: str(p.name, 60),
      p_clinic: str(p.clinic, 120),
      p_contact: str(p.contact, 160),
      p_kind: str(p.kind, 20) || "general",
      p_title: str(p.title, 200),
      p_body: str(p.body, 4200),
      p_source: str(p.source_page, 120) || "/contact/",
    });
    if (!res.ok) {
      // RPC 가 없는 등 서버 쪽 문제 — 화면에는 메일 주소를 안내한다.
      return json({ ok: false, code: "server_" + res.status,
                    message: "접수 창구에 문제가 있습니다. wksun999@gmail.com으로 보내 주세요.",
                    detail: (text || "").slice(0, 200) }, 502);
    }
    if (!data || data.ok !== true) {
      return json({ ok: false, code: (data && data.code) || "rejected",
                    message: (data && data.message) || "보내지 못했습니다." }, 400);
    }
    return json({ ok: true, id: data.id });
  } catch (e) {
    return json({ ok: false, code: "handler_crash",
                  message: "접수 창구에 문제가 있습니다. wksun999@gmail.com으로 보내 주세요.",
                  detail: String((e && e.message) || e).slice(0, 200) }, 500);
  }
};

/* ── 운영자 목록 ─────────────────────────────────────────────────────── */
export const onRequestGet = async ({ request, env }) => {
  const { base, key } = baseEnv(env);
  const token = bearer(request);
  if (!token) return json({ ok: false, code: "admin_required", message: "운영자 로그인이 필요합니다." }, 401);
  if (!(await isAdmin(base, key, token))) {
    return json({ ok: false, code: "admin_required", message: "운영자 권한이 없습니다." }, 403);
  }
  const url = new URL(request.url);
  const status = str(url.searchParams.get("status"), 20);
  try {
    const { res, data } = await rpc(base, key, "portal_admin_inquiries",
      { p_portal_key: "dental-finder", p_status: status || null }, token);
    if (!res.ok) return json({ ok: false, code: "server_" + res.status }, 502);
    return json(data);
  } catch (e) {
    return json({ ok: false, code: "handler_crash", detail: String((e && e.message) || e).slice(0, 200) }, 500);
  }
};
