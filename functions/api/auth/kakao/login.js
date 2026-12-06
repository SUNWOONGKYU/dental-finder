/**
 * GET /api/auth/kakao/login
 * 카카오 로그인 동의 화면으로 보낸다. (REST API 키 + Client Secret)
 * Redirect URI: {origin}/api/auth/kakao/callback — 카카오 디벨로퍼스에 등록된 주소와 같아야 한다.
 */
import { originOf, randomState, stateCookie, tinyHtml } from "../_shared.js";

export const onRequestGet = async ({ request, env }) => {
  const origin = originOf(request);
  const clientId = env && env.KAKAO_REST_KEY;
  if (!clientId) {
    return tinyHtml("카카오 로그인 준비 중", "<p>카카오 로그인 키가 아직 등록되지 않았습니다. 구글 로그인을 이용해 주세요.</p>", 503);
  }
  const state = randomState();
  const redirect = origin + "/api/auth/kakao/callback";
  const url =
    "https://kauth.kakao.com/oauth/authorize?response_type=code" +
    "&client_id=" + encodeURIComponent(clientId) +
    "&redirect_uri=" + encodeURIComponent(redirect) +
    "&state=" + encodeURIComponent(state);
  return new Response(null, {
    status: 302,
    headers: { location: url, "set-cookie": stateCookie("kakao", state, origin), "cache-control": "no-store" },
  });
};
