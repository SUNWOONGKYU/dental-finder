/**
 * POST /api/portal/doc
 *   소속 치과병원 인증용 사업자등록증 사본 1장을 비공개 버킷(portal-docs)에 올린다.
 *   파일은 로그인한 본인의 폴더({portal_key}/{user_id}/…)에만 넣는다.
 *   올린 뒤 돌려주는 path 를 portal_register_member(p_doc_path) 로 넘긴다.
 *
 *   요청: multipart/form-data, field name="file"
 *   인증: Authorization: Bearer <Supabase access token>
 *   허용: JPEG·PNG·WEBP·PDF, 10MB 이하
 */
import { supaUrl, anonKey, serviceKey } from "../auth/_shared.js";

const BUCKET = "portal-docs";
const PORTAL = "dental-finder";
const MAX = 10 * 1024 * 1024;
const TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const onRequestPost = async ({ request, env }) => {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ ok: false, code: "auth_required" }, 401);

  const base = supaUrl(env);
  const userRes = await fetch(base + "/auth/v1/user", {
    headers: { apikey: anonKey(env), Authorization: "Bearer " + token },
  });
  if (!userRes.ok) return json({ ok: false, code: "auth_required" }, 401);
  const user = await userRes.json();
  if (!user || !user.id) return json({ ok: false, code: "auth_required" }, 401);

  const key = serviceKey(env);
  if (!key) return json({ ok: false, code: "server_config" }, 503);

  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return json({ ok: false, code: "bad_form" }, 400);
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return json({ ok: false, code: "file_required" }, 400);
  if (file.size > MAX) return json({ ok: false, code: "too_large", message: "10MB 이하 사진만 올릴 수 있습니다." }, 413);
  const ext = TYPES[file.type];
  if (!ext) return json({ ok: false, code: "bad_type", message: "JPEG·PNG·WEBP 사진이나 PDF만 올릴 수 있습니다." }, 415);

  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8);
  const path = PORTAL + "/" + user.id + "/" + stamp + "-" + rand + "." + ext;

  const up = await fetch(base + "/storage/v1/object/" + BUCKET + "/" + path, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "content-type": file.type,
      "cache-control": "max-age=3600",
    },
    body: await file.arrayBuffer(),
  });
  if (!up.ok) {
    const t = await up.text();
    return json({ ok: false, code: "upload_failed", detail: t.slice(0, 200) }, 502);
  }

  return json({ ok: true, path: path, name: path.split("/").pop(), size: file.size });
};
