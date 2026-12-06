/**
 * 소셜 로그인 공통 (2026-12-06)
 *   카카오·네이버는 Supabase 기본 Provider 가 아니므로(네이버는 아예 없고, 카카오는 미설정)
 *   Cloudflare Pages Functions 에서 OAuth 를 직접 처리하고,
 *   Supabase Admin API( generate_link → verify )로 같은 Supabase 세션을 연다.
 *
 *   필요한 환경변수 (Cloudflare Pages → 설정 → 변수 및 비밀)
 *     SUPABASE_URL, SUPABASE_ANON_KEY(기본값 내장), SUPABASE_SERVICE_ROLE_KEY
 *     KAKAO_REST_KEY, KAKAO_CLIENT_SECRET
 *     NAVER_CLIENT_ID, NAVER_CLIENT_SECRET
 *
 *   개인정보 최소화: 카카오·네이버에서 이메일·전화번호를 받지 않는다.
 *   이용자 식별자(회원번호)만 Supabase 계정 이메일 자리에 내부 주소로 바꿔 쓴다.
 */

export const DEFAULT_SUPABASE_URL = "https://vmiyqfkcoqdnkxjnxijt.supabase.co";
export const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtaXlxZmtjb3Fkbmt4am54aWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAwMjgwNjYsImV4cCI6MjA4NTYwNDA2Nn0.f7CCtWxojyvvbmlG-zwujDIylqjqhBpE11uI1J8Vrj4";

export const SOCIAL_DOMAIN = "social.dentalfinder.onemacs.com";

export function supaUrl(env) {
  return ((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
}
export function anonKey(env) {
  return (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SUPABASE_ANON_KEY;
}
export function serviceKey(env) {
  return (env && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY)) || "";
}

/** 요청이 온 주소의 origin. 커스텀 도메인·pages.dev·로컬을 모두 그대로 쓴다. */
export function originOf(request) {
  const u = new URL(request.url);
  return u.origin;
}

export function randomState() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function getCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

export function stateCookie(provider, state, origin) {
  // https 에서만 Secure. 로컬 http 테스트도 가능하게 한다.
  const secure = origin.startsWith("https://") ? "; Secure" : "";
  return (
    "df_oauth_state_" + provider + "=" + encodeURIComponent(state) +
    "; Path=/api/auth/" + provider + "; Max-Age=600; HttpOnly; SameSite=Lax" + secure
  );
}

export function clearStateCookie(provider, origin) {
  const secure = origin.startsWith("https://") ? "; Secure" : "";
  return "df_oauth_state_" + provider + "=; Path=/api/auth/" + provider + "; Max-Age=0; HttpOnly; SameSite=Lax" + secure;
}

export function backToBriefings(origin, params, cookie) {
  const h = new URLSearchParams(params).toString();
  const headers = { location: origin + "/briefings/#" + h, "cache-control": "no-store" };
  if (cookie) headers["set-cookie"] = cookie;
  return new Response(null, { status: 302, headers: headers });
}

/** 사람이 읽는 오류 화면 대신, /briefings/ 로 돌려보내 화면에서 안내한다. */
export function fail(origin, message, code, cookie) {
  return backToBriefings(origin, { auth_error: message, auth_code: code || "error" }, cookie);
}

/**
 * 카카오·네이버 프로필로 Supabase 세션을 만든다.
 *  1) Admin generate_link(magiclink) 로 계정을 만들거나 찾는다.
 *  2) verify 로 access_token·refresh_token 을 받는다.
 *  3) /briefings/#access_token=… 로 돌려보내면 portal.js 가 세션을 저장한다.
 */
export async function mintSession(env, { provider, id, display }) {
  const key = serviceKey(env);
  if (!key) return { ok: false, error: "service_key_missing" };
  const base = supaUrl(env);
  // 내부 식별 주소. 실제로 메일을 보내지 않는다(비밀번호 로그인을 쓰지 않는다).
  const email = provider + "-" + String(id).replace(/[^0-9A-Za-z_-]/g, "").slice(0, 40) + "@" + SOCIAL_DOMAIN;

  const glRes = await fetch(base + "/auth/v1/admin/generate_link", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "magiclink",
      email,
      options: { data: { df_provider: provider, df_display: display || provider } }
    })
  });
  const glText = await glRes.text();
  let gl = null;
  try { gl = glText ? JSON.parse(glText) : null; } catch (e) { gl = null; }
  if (!glRes.ok || !gl || !gl.hashed_token) {
    return { ok: false, error: "generate_link_failed", detail: (gl && (gl.msg || gl.message)) || glText.slice(0, 200) };
  }

  // 새로 만든 계정에는 generate_link 의 options.data 가 붙지 않을 수 있어 한 번 더 적는다.
  if (gl.id) {
    try {
      await fetch(base + "/auth/v1/admin/users/" + gl.id, {
        method: "PUT",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ user_metadata: { df_provider: provider, df_display: display || provider } })
      });
    } catch (e) {}
  }

  const vRes = await fetch(base + "/auth/v1/verify", {
    method: "POST",
    headers: { apikey: anonKey(env), "Content-Type": "application/json" },
    body: JSON.stringify({ type: gl.verification_type || "magiclink", token_hash: gl.hashed_token })
  });
  const vText = await vRes.text();
  let v = null;
  try { v = vText ? JSON.parse(vText) : null; } catch (e) { v = null; }
  if (!vRes.ok || !v || !v.access_token) {
    return { ok: false, error: "verify_failed", detail: (v && (v.msg || v.error_description || v.message)) || vText.slice(0, 200) };
  }
  return {
    ok: true,
    access_token: v.access_token,
    refresh_token: v.refresh_token || "",
    expires_in: v.expires_in || 3600
  };
}

/** 로그인 페이지로 보낼 때 쓰는 HTML(설정 누락 안내). */
export function tinyHtml(title, body, status) {
  return new Response(
    "<!doctype html><html lang=ko><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>" +
      "<title>" + title + "</title>" +
      "<style>body{font-family:system-ui,-apple-system,'Malgun Gothic',sans-serif;background:#f6f7f8;margin:0;padding:28px 18px;color:#222}" +
      ".box{max-width:520px;margin:0 auto;background:#fff;border:1px solid #e3e6e8;border-radius:14px;padding:22px}" +
      "h1{font-size:18px;margin:0 0 10px}p{font-size:14px;line-height:1.7;margin:0 0 10px}a{color:#0f766e}</style>" +
      "<div class=box><h1>" + title + "</h1>" + body + "<p><a href='/briefings/'>공식 브리핑으로 돌아가기</a></p></div></html>",
    { status: status || 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );
}
