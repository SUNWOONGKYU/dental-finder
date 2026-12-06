/**
 * GET /api/portal/doc-url?member_id=<uuid>
 *   운영자만 연다. 회원이 올린 사업자등록증을 10분짜리 서명 URL 로 만들어 준다.
 *   버킷은 비공개이므로 이 주소 없이는 아무도 파일을 볼 수 없다.
 */
import { supaUrl, anonKey, serviceKey } from "../auth/_shared.js";

const BUCKET = "portal-docs";
const PORTAL = "dental-finder";

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const onRequestGet = async ({ request, env }) => {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ ok: false, code: "auth_required" }, 401);

  const base = supaUrl(env);
  const memberId = new URL(request.url).searchParams.get("member_id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(memberId)) return json({ ok: false, code: "bad_member" }, 400);

  // 1) 운영자 확인 — 회원 본인 토큰으로 RPC 를 부른다.
  const isAdminRes = await fetch(base + "/rest/v1/rpc/portal_is_admin", {
    method: "POST",
    headers: { apikey: anonKey(env), Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ p_portal_key: PORTAL }),
  });
  if (!isAdminRes.ok) return json({ ok: false, code: "auth_required" }, 401);
  const isAdmin = await isAdminRes.json();
  if (isAdmin !== true) return json({ ok: false, code: "admin_required" }, 403);

  const key = serviceKey(env);
  if (!key) return json({ ok: false, code: "server_config" }, 503);

  // 2) 회원의 증빙 경로
  const mRes = await fetch(
    base + "/rest/v1/portal_members?id=eq." + encodeURIComponent(memberId) +
      "&portal_key=eq." + PORTAL + "&select=doc_path,doc_name,entity_name",
    { headers: { apikey: key, Authorization: "Bearer " + key } }
  );
  const rows = await mRes.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !row.doc_path) return json({ ok: false, code: "no_doc" }, 404);
  if (!String(row.doc_path).startsWith(PORTAL + "/")) return json({ ok: false, code: "bad_path" }, 400);

  // 3) 10분 서명 URL
  const signRes = await fetch(base + "/storage/v1/object/sign/" + BUCKET + "/" + row.doc_path, {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 600 }),
  });
  const sign = await signRes.json();
  if (!signRes.ok || !sign || !sign.signedURL) return json({ ok: false, code: "sign_failed" }, 502);

  return json({ ok: true, url: base + "/storage/v1" + sign.signedURL, name: row.doc_name, entity: row.entity_name });
};
