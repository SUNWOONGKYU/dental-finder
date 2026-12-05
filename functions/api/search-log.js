/**
 * POST /api/search-log
 * 사이트 안에서 방문자가 실제로 한 검색을 기록한다 (일반 화면 비노출 · 운영자 대시보드 전용).
 *
 * 받는 값: { keyword?, filters?, result_count?, source? }
 *   filters 는 { gu, treat, parking, evening, saturday, sunday, spec, ct } 중 실제로 고른 것만.
 * 저장하지 않는 것: IP, 쿠키, 세션, 브라우저 정보. 검색어·필터·결과 수·시각뿐이다.
 */

const DEFAULT_SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";

const PORTAL_KEY = "dental-finder";
const FILTER_KEYS = ["gu", "treat", "parking", "evening", "saturday", "sunday", "spec", "ct", "sort"];

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

export const onRequestPost = async ({ request, env }) => {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  if (!body || typeof body !== "object") return json({ ok: false, error: "bad_body" }, 400);

  const keyword = String(body.keyword == null ? "" : body.keyword).trim().slice(0, 120);
  const filters = {};
  const src = body.filters && typeof body.filters === "object" ? body.filters : {};
  for (const k of FILTER_KEYS) {
    const v = src[k];
    if (v === true) filters[k] = "1";
    else if (typeof v === "string" && v.trim()) filters[k] = v.trim().slice(0, 40);
  }
  const rc = parseInt(body.result_count, 10);
  const result_count = Number.isFinite(rc) ? Math.max(0, Math.min(rc, 100000)) : null;
  const source = ["clinics", "home", "briefings"].includes(body.source) ? body.source : "clinics";

  if (!keyword && Object.keys(filters).length === 0) return json({ ok: true, skipped: true });

  const base = ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const key = (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const res = await fetch(base + "/rest/v1/portal_search_logs", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ portal_key: PORTAL_KEY, keyword: keyword || null, filters, result_count, source }),
    });
    if (!res.ok) return json({ ok: false, error: "supabase_" + res.status }, 502);
    return json({ ok: true });
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
};

