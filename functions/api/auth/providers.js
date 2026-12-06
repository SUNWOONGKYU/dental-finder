/**
 * GET /api/auth/providers
 * 화면이 지금 바로 쓸 수 있는 로그인 경로를 알려준다.
 * 키가 없으면 버튼을 '준비 중'으로 보여 주고, 켜져 있으면 그대로 링크한다.
 */
import { serviceKey } from "./_shared.js";

export const onRequestGet = async ({ env }) => {
  const body = {
    ok: true,
    providers: {
      google: true, // Supabase Google Provider 사용 (이미 켜져 있음)
      kakao: Boolean(env && env.KAKAO_REST_KEY && env.KAKAO_CLIENT_SECRET),
      naver: Boolean(env && env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET),
    },
    session_mint: Boolean(serviceKey(env)),
  };
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
};
