/**
 * GET /api/bot-stats
 *   ?days=1|7|30|400
 *   &class=all|web|ai|human|noise   (예전 값 search_engine·ai_bot·scanner·other 도 받는다)
 *   &bot=Googlebot           (특정 봇)
 *   &types=clinic,condition  (콘텐츠 유형, 쉼표)
 *   &district=gangnam        (강남/서초/송파)
 *   &clinicIds=0,1,2         (치과명 검색·지역으로 좁힌 치과 ID 목록)
 *
 * Supabase RPC portal_dashboard_stats 를 그대로 돌려준다.
 * 원본 행은 공개하지 않고 집계·최근 로그(개인정보 없음)만 반환한다.
 * 화면: /bot-stats/  (noindex, nofollow)
 *
 * 접근 통제 (2026-12-05 검증 S2)
 *   운영자(portal_is_admin) 토큰이 있어야만 응답한다. 토큰은 화면이 로그인 세션에서
 *   Authorization 헤더로 보내고, 이 함수가 같은 토큰으로 RPC 를 호출해 운영권한을 확인한다.
 *   RPC 자체도 안에서 admin 을 검사하므로, 토큰 없이 RPC 를 직접 부르면 admin_required 다.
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
    const v = await res.json();
    return v === true;
  } catch (_) {
    return false;
  }
}

const handleGet = async ({ request, env }) => {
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
  const token = bearer(request);
  if (!token) return json({ ok: false, code: "admin_required", message: "운영자 로그인이 필요합니다." }, 401);
  if (!(await isAdmin(base, key, token))) {
    return json({ ok: false, code: "admin_required", message: "운영자 권한이 없습니다." }, 403);
  }

  try {
    const res = await fetch(base + "/rest/v1/rpc/portal_dashboard_stats", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json" },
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
    if (!res.ok) {
      const text = await res.text();
      return json({ ok: false, error: "supabase_" + res.status,
                    content_type: res.headers.get("content-type") || "",
                    detail: text.slice(0, 300) }, 502);
    }
    /* 큰 집계를 워커에서 다시 파싱·직렬화하지 않고 그대로 흘려보낸다.
       (2026-12-05: 운영자 토큰으로 호출하면 이 지점에서 502 플랫폼 오류가 났다) */
    if (url.searchParams.get("debug") !== "1") {
      return new Response(res.body, { status: 200, headers: HEADERS });
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!data) return json({ ok: false, error: "empty_response" }, 502);
    if (data && data.ok === false) return json(data, 403);
    const out = { ok: true, ...data };
    if (true) {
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

/* 마지막 방어선: 어떤 예외도 HTML 오류 페이지 대신 JSON 으로 돌려준다 (2026-12-05).
   화면(bot-stats)이 r.json() 으로 읽으므로, 플랫폼 오류 페이지가 오면 'Unexpected token <' 만 보였다. */
export const onRequestGet = async (context) => {
  try {
    return await handleGet(context);
  } catch (e) {
    return json({ ok: false, error: "handler_crash",
                  detail: String((e && (e.stack || e.message)) || e).slice(0, 400) }, 500);
  }
};
