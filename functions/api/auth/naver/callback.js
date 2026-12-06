/**
 * GET /api/auth/naver/callback?code=…&state=…
 *   1) state 쿠키 확인 (CSRF)
 *   2) code → 네이버 access_token
 *   3) /v1/nid/me → 이용자 식별자 (이메일은 받지 않는다)
 *   4) Supabase 세션 발급 후 /briefings/#access_token=… 로 이동
 */
import { originOf, getCookie, clearStateCookie, backToBriefings, fail, mintSession } from "../_shared.js";

export const onRequestGet = async ({ request, env }) => {
  const origin = originOf(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const err = url.searchParams.get("error");
  const clear = clearStateCookie("naver", origin);

  try {
    if (err) return fail(origin, "네이버 로그인을 취소했습니다.", "cancelled", clear);
    if (!code) return fail(origin, "네이버 로그인 응답에 인가 코드가 없습니다.", "no_code", clear);
    if (!state || state !== getCookie(request, "df_oauth_state_naver")) {
      return fail(origin, "로그인 요청을 확인하지 못했습니다. 다시 시도해 주세요.", "bad_state", clear);
    }
    const clientId = env && env.NAVER_CLIENT_ID;
    const secret = env && env.NAVER_CLIENT_SECRET;
    if (!clientId || !secret) return fail(origin, "네이버 로그인 설정이 아직 끝나지 않았습니다.", "config", clear);

    let token = null;
    try {
      const q =
        "grant_type=authorization_code&client_id=" + encodeURIComponent(clientId) +
        "&client_secret=" + encodeURIComponent(secret) +
        "&code=" + encodeURIComponent(code) + "&state=" + encodeURIComponent(state);
      const r = await fetch("https://nid.naver.com/oauth2.0/token?" + q);
      token = await r.json();
      if (!r.ok || !token || !token.access_token) {
        console.error("naver token error", r.status, token && (token.error_description || token.error));
        return fail(origin, "네이버 인증을 마치지 못했습니다. 잠시 뒤 다시 시도해 주세요.", "token", clear);
      }
    } catch (e) {
      console.error("naver token network", String(e));
      return fail(origin, "네이버 인증 서버에 연결하지 못했습니다.", "network", clear);
    }

    let me = null;
    try {
      const r = await fetch("https://openapi.naver.com/v1/nid/me", {
        headers: { Authorization: "Bearer " + token.access_token },
      });
      me = await r.json();
      if (!r.ok || !me || me.resultcode !== "00" || !me.response || !me.response.id) {
        console.error("naver profile error", r.status, me && me.resultcode);
        return fail(origin, "네이버 회원 정보를 받지 못했습니다.", "profile", clear);
      }
    } catch (e) {
      console.error("naver profile network", String(e));
      return fail(origin, "네이버 회원 정보를 받지 못했습니다.", "profile_network", clear);
    }

    const display = me.response.nickname || me.response.name || "네이버 회원";
    const s = await mintSession(env, { provider: "naver", id: String(me.response.id), display });
    if (!s.ok) {
      console.error("naver session mint", s.error, s.detail || "");
      return fail(origin, "로그인은 됐지만 사이트 세션을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.", "session", clear);
    }
    return backToBriefings(
      origin,
      {
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_in: String(s.expires_in),
        provider: "naver",
      },
      clear
    );
  } catch (e) {
    console.error("naver callback crashed", String(e && e.stack || e));
    return fail(origin, "로그인 처리 중 오류가 있었습니다. 다시 시도해 주세요.", "crash", clear);
  }
};
