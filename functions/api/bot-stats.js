/**
 * GET /api/bot-stats?days=7
 * 덴탈 파인더 봇 접속 집계 — Supabase RPC df_bot_stats(int) 결과를 그대로 돌려준다.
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
  const days = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 365) : 7;

  const base = ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const key = (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const res = await fetch(base + "/rest/v1/rpc/df_bot_stats", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_days: days }),
    });
    const text = await res.text();
    if (!res.ok) {
      return json({ ok: false, error: "supabase_" + res.status, detail: text.slice(0, 300) }, 502);
    }
    const data = text ? JSON.parse(text) : null;
    if (!data) return json({ ok: false, error: "empty_response" }, 502);
    const out = { ok: true, ...data };
    if (url.searchParams.get("debug") === "1") {
      const hdrs = {};
      for (const [k, v] of request.headers) hdrs[k] = v;
      const cf = request.cf || {};
      out.debug = {
        ua: request.headers.get("User-Agent") || "",
        country: cf.country || null,
        cf: Object.fromEntries(Object.entries(cf).filter(([k]) => /bot|agent|client|verified/i.test(k))),
        headers: hdrs,
      };
    }
    return json(out);
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
};
