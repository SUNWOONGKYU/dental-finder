/**
 * GET /api/briefings?clinic_id=0&limit=20
 * 승인(approved)된 공식 브리핑만 돌려준다. 로그인 없이 볼 수 있는 공개 API.
 * 응답에는 작성자 계정 ID·검토 메모 같은 운영 정보가 들어가지 않는다.
 */

const DEFAULT_SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60",
  "access-control-allow-origin": "*",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

export const onRequestGet = async ({ request, env }) => {
  const url = new URL(request.url);
  const clinic = (url.searchParams.get("clinic_id") || "").trim().slice(0, 40);
  const raw = parseInt(url.searchParams.get("limit") || "100", 10);
  const limit = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 200) : 100;

  const base = ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const key = (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const res = await fetch(base + "/rest/v1/rpc/portal_public_briefings", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_portal_key: "dental-finder", p_entity_id: clinic || null, p_limit: limit }),
    });
    const text = await res.text();
    if (!res.ok) return json({ ok: false, error: "supabase_" + res.status }, 502);
    const rows = text ? JSON.parse(text) : [];
    return json({ ok: true, count: Array.isArray(rows) ? rows.length : 0, rows: rows || [] });
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
};
