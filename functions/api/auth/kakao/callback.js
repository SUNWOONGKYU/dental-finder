/**
 * GET /api/auth/kakao/callback?code=…&state=…
 *   1) state 쿠키 확인 (CSRF)
 *   2) code → 카카오 access_token
 *   3) /v2/user/me → 회원번호 (이메일은 받지 않는다)
 *   4) Supabase 세션 발급 후 /briefings/#access_token=… 로 이동
 */
import { originOf, getCookie, clearStateCookie, backToBriefings, fail, mintSession, tinyHtml } from "../_shared.js";

export const onRequestGet = async ({ request, env }) => {
  const origin = originOf(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const err = url.searchParams.get("error");
  const clear = clearStateCookie("kakao", origin);

  if (err) return withClear(fail(origin, "카카오 로그인을 취소했습니다.", "cancelled"), clear);
  if (!code) return withClear(fail(origin, "카카오 로그인 응답에 인가 코드가 없습니다.", "no_code"), clear);
  if (!state || state !== getCookie(request, "df_oauth_state_kakao")) {
    return withClear(fail(origin, "로그인 요청을 확인하지 못했습니다. 다시 시도해 주세요.", "bad_state"), clear);
  }
  const clientId = env && env.KAKAO_REST_KEY;
  const secret = env && env.KAKAO_CLIENT_SECRET;
  if (!clientId || !secret) return withClear(fail(origin, "카카오 로그인 설정이 아직 끝나지 않았습니다.", "config"), clear);

  let token = null, tokenText = "";
  try {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: secret,
      redirect_uri: origin + "/api/auth/kakao/callback",
      code: code,
    });
    const r = await fetch("https://kauth.kakao.com/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: body.toString(),
    });
    tokenText = await r.text();
    token = tokenText ? JSON.parse(tokenText) : null;
    if (!r.ok || !token || !token.access_token) {
      return withClear(fail(origin, "카카오 인증을 마치지 못했습니다. 잠시 뒤 다시 시도해 주세요.", "token"), clear);
    }
  } catch (e) {
    return withClear(fail(origin, "카카오 인증 서버에 연결하지 못했습니다.", "network"), clear);
  }

  let me = null;
  try {
    const r = await fetch("https://kapi.kakao.com/v2/user/me", {
      headers: { Authorization: "Bearer " + token.access_token },
    });
    me = await r.json();
    if (!r.ok || !me || !me.id) {
      return withClear(fail(origin, "카카오 회원 정보를 받지 못했습니다.", "profile"), clear);
    }
  } catch (e) {
    return withClear(fail(origin, "카카오 회원 정보를 받지 못했습니다.", "profile_network"), clear);
  }

  const display = (me.kakao_account && me.kakao_account.profile && me.kakao_account.profile.nickname) || "카카오 회원";
  const s = await mintSession(env, { provider: "kakao", id: String(me.id), display });
  if (!s.ok) {
    return withClear(
      tinyHtml("카카오 로그인 연결 오류", "<p>로그인은 됐지만 사이트 세션을 만들지 못했습니다. (" + s.error + ")</p>", 502),
      clear
    );
  }
  return withClear(
    backToBriefings(origin, {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_in: String(s.expires_in),
      provider: "kakao",
    }),
    clear
  );
};

function withClear(res, cookie) {
  const r = new Response(res.body, res);
  r.headers.append("set-cookie", cookie);
  r.headers.set("cache-control", "no-store");
  return r;
}
