/**
 * GET /api/bot-stats
 *   ?days=1|7|30|400
 *   &class=all|search_engine|ai_bot|human|scanner|other
 *   &bot=Googlebot           (특정 봇)
 *   &types=clinic,condition  (콘텐츠 유형, 쉼표)
 *   &district=gangnam        (강남/서초/송파)
 *   &clinicIds=0,1,2         (치과명 검색·지역으로 좁힌 치과 ID 목록)
 *
 * Supabase RPC portal_dashboard_stats 를 그대로 돌려준다.
 * 원본 행은 공개하지 않고 집계·최근 로그(개인정보 없음)만 반환한다.
 * 화면: /bot-stats/  (noindex, nofollow)
 */

const DEFAULT_SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "access-control-allow-origin": "*",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

export const onRequestGet = async ({ request, env }) => {
  const url = new URL(request.url);
  const raw = parseInt(url.searchParams.get("days") || "7", 10);
  const days = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 400) : 7;
  const cls = (url.searchParams.get("class") || "all").trim();
  const bot = (url.searchParams.get("bot") || "").trim().slice(0, 60);
  const district = (url.searchParams.get("district") || "").trim().slice(0, 30);
  const types = (url.searchParams.get("types") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
  const clinicIds = (url.searchParams.get("clinicIds") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 1500);

  const base = ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const key = (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const res = await fetch(base + "/rest/v1/rpc/portal_dashboard_stats", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_portal_key: "dental-finder",
        p_days: days,
        p_class: cls,
        p_bot: bot || null,
        p_types: types.length ? types : null,
        p_district: district || null,
        p_clinic_ids: clinicIds.length ? clinicIds : null,
      }),
    });
    const text = await res.text();
    if (!res.ok) {
      return json({ ok: false, error: "supabase_" + res.status, detail: text.slice(0, 300) }, 502);
    }
    const data = text ? JSON.parse(text) : null;
    if (!data) return json({ ok: false, error: "empty_response" }, 502);
    const out = { ok: true, ...data };
    if (url.searchParams.get("debug") === "1") {
      // 호출자 자신의 UA·국가만 돌려본다(다른 방문자 정보는 담지 않는다).
      out.debug = {
        ua: request.headers.get("User-Agent") || "",
        country: (request.cf && request.cf.country) || null,
      };
    }
    return json(out);
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
};
