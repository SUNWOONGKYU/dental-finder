/**
 * GET /api/search-stats?days=7
 * 사이트 내 검색 집계 — 인기 검색어·많이 고른 필터·결과 0건 검색어·최근 검색 50건.
 * 운영자 대시보드(/bot-stats/) 전용. 원본 검색 로그는 공개하지 않는다.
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

async function isAdmin(base, anonKey, token) {
  try {
    const res = await fetch(base + "/rest/v1/rpc/portal_is_admin", {
      method: "POST",
      headers: { apikey: anonKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ p_portal_key: "dental-finder" }),
    });
    if (!res.ok) return false;
    return (await res.json()) === true;
  } catch (_) {
    return false;
  }
}

export const onRequestGet = async ({ request, env }) => {
  const url = new URL(request.url);
  const raw = parseInt(url.searchParams.get("days") || "7", 10);
  const days = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 400) : 7;

  const base = ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const key = (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;
  const token = bearer(request);
  if (!token) return json({ ok: false, code: "admin_required", message: "운영자 로그인이 필요합니다." }, 401);
  if (!(await isAdmin(base, key, token))) {
    return json({ ok: false, code: "admin_required", message: "운영자 권한이 없습니다." }, 403);
  }

  try {
    const res = await fetch(base + "/rest/v1/rpc/portal_search_stats", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ p_portal_key: "dental-finder", p_days: days }),
    });
    const text = await res.text();
    if (!res.ok) return json({ ok: false, error: "supabase_" + res.status }, 502);
    const data = text ? JSON.parse(text) : null;
    if (!data) return json({ ok: false, error: "empty_response" }, 502);
    if (data && data.ok === false) return json(data, 403);
    return json({ ok: true, ...data });
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
};
