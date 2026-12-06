/**
 * GET /api/auth/naver/login
 * 네이버 로그인 동의 화면으로 보낸다.
 * 네이버 개발자센터 → 내 애플리케이션 → 네이버 로그인 → Callback URL 에
 * {origin}/api/auth/naver/callback 을 등록해야 한다.
 */
import { originOf, randomState, stateCookie, tinyHtml } from "../_shared.js";

export const onRequestGet = async ({ request, env }) => {
  const origin = originOf(request);
  const clientId = env && env.NAVER_CLIENT_ID;
  if (!clientId) {
    return tinyHtml("네이버 로그인 준비 중", "<p>네이버 로그인 키가 아직 등록되지 않았습니다. 구글 로그인을 이용해 주세요.</p>", 503);
  }
  const state = randomState();
  const redirect = origin + "/api/auth/naver/callback";
  const url =
    "https://nid.naver.com/oauth2.0/authorize?response_type=code" +
    "&client_id=" + encodeURIComponent(clientId) +
    "&redirect_uri=" + encodeURIComponent(redirect) +
    "&state=" + encodeURIComponent(state);
  return new Response(null, {
    status: 302,
    headers: { location: url, "set-cookie": stateCookie("naver", state, origin), "cache-control": "no-store" },
  });
};
