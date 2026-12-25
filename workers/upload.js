// Upload worker: the ONLY interactive surface (accounts, admin, uploads).
// Different origin from the read-only apps worker.
import { sha256Hex, VERSION } from "./shared.js";
import {
  MAX_BYTES, MAX_ICON_BYTES, validatePngIcon, json, err, newRequestId,
  newAppId, relativeRefWarnings, listAllKeys, normalizeTitle, normalizeNote, looksLikeHtml,
} from "./shared.js";
import {
  hashPassword, verifyPassword, needsRehash, validUsername, validPassword, getUser,
  listUsernames, saveUser, removeUser, publicUser, audit, createSession,
  destroySession, clearCookies, constantTimeEqual,
  requireAuth, canAccessProject, rateLimitState, recordLoginFailure,
  clearLoginFailures, csrfOk, clearPrincipalCache } from "./auth.js";
import {
  getMeta, saveMeta, ensureMigrated, normalizeMeta, publicMeta, publicVersions, blobKeyFor,
  publishVersion, rollbackVersion, deleteProject, listProjects, storageStats,
} from "./projects.js";
import { renderPage } from "./ui.js";
import { createBackup, listBackups, usedBytes, backupQuota, restoreBackup,
  deleteBackup, deleteAllBackups, readBackupPayload, DEFAULT_BACKUP_QUOTA } from "./backups.js";
import { getMaintenance, clearMaintenanceCache, maintenanceActive,
  publicMaintenance, retryAfterSeconds } from "./maintenance.js";

const appsOrigin = (env) => env.APPS_ORIGIN || "";

function pageResponse(env, req) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  let imgSrc = "'self' data: blob:";
  try { imgSrc += " " + new URL(appsOrigin(env)).origin; } catch {}
  const etag = `"page-${VERSION}"`;
  if (req && req.headers.get("if-none-match") === etag)
    return new Response(null, { status: 304, headers: { etag, "cache-control": "no-cache" } });
  return new Response(renderPage(nonce, { appsOrigin: appsOrigin(env) }), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      etag,
      "content-security-policy":
        `default-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; ` +
        `img-src ${imgSrc}; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}

const readJson = (req) => req.json().catch(() => ({}));

const TOKEN_SCOPES = ["projects:read", "projects:write", "projects:rollback", "backups:trigger"];
function tokenScopeOk(principal, scope) {
  return !principal.token || principal.token.scopes.includes(scope);
}

async function handlePublish(req, env, rid) {
  const auth = await requireAuth(req, env, rid, { mutation: true });
  if (auth.response) {
    await audit(env, "(unauthenticated)", "upload.rejected", {
      reason: "auth", path: "/api/publish", status: auth.response.status,
      hasSessionCookie: /(?:^|;\s*)__Host-session=/.test(req.headers.get("cookie") || ""),
      request_id: rid });
    return auth.response;
  }
  const p = auth.principal;
  const actor = p.token ? `token:${p.token.name}` : p.username;
  let size = null;
  const fail = async (code, msg, status) => {
    await audit(env, actor, "project.publish.fail", {
      code, status, request_id: rid, size, ext: "html" });
    return err(code, msg, status, rid);
  };
  if (!tokenScopeOk(p, "projects:write"))
    return fail("FORBIDDEN", "token 缺少 projects:write scope", 403);
  const clen = Number(req.headers.get("content-length"));
  if (Number.isFinite(clen) && clen > 11 * 1024 * 1024)
    return fail("VALIDATE", "請求過大（上限約 11MB）", 413);
  const idemKey = req.headers.get("idempotency-key");
  if (idemKey && idemKey.length > 128)
    return fail("VALIDATE", "Idempotency-Key 過長（上限 128）", 400);
  const body = await readJson(req);
  const payloadHash = idemKey && p.token
    ? await sha256Hex(JSON.stringify(body)) : null;
  if (idemKey && p.token) {
    const prev = await env.APPS_KV.get(`idem:${p.token.id}:${idemKey}`);
    if (prev) {
      const rec = JSON.parse(prev);
      if (rec.payloadHash && rec.payloadHash !== payloadHash)
        return fail("CONFLICT", "Idempotency-Key 已用於不同內容", 409);
      return json(rec.response || rec);
    }
  }
  const html = typeof body.html === "string" ? body.html : "";
  if (!html) return fail("VALIDATE", "缺少 html", 400);
  size = new TextEncoder().encode(html).length;
  if (size > MAX_BYTES) return fail("VALIDATE", "檔案超過 10MB 上限", 413);
  if (html.includes("\0"))
    return fail("VALIDATE", "內容含二進位資料，不是 HTML 文字檔", 400);
  if (!looksLikeHtml(html))
    return fail("VALIDATE", "內容不像 HTML（需要 HTML 標籤結構）", 400);
  try {
    let meta;
    if (body.projectId) {
      const existing = await getMeta(env, String(body.projectId));
      if (!existing || existing.deleted) return fail("VALIDATE", "專案不存在", 404);
      if (!canAccessProject(p, existing)) return fail("FORBIDDEN", "無權更新此專案", 403);
      meta = await publishVersion(env, p, { id: existing.id, existingMeta: existing,
        html, fileSize: size, fileName: "publish.html",
        title: normalizeTitle(body.title), note: normalizeNote(body.note), icons: null,
        expectedRev: body.expectedRev ?? null, requestId: rid });
    } else {
      meta = await publishVersion(env, p, { id: newAppId(), existingMeta: null,
        html, fileSize: size, fileName: "publish.html",
        title: normalizeTitle(body.title), note: normalizeNote(body.note), icons: null,
        requestId: rid });
    }
    const out = { ok: true, id: meta.id, title: meta.title,
      version: meta.currentVersion, rev: meta.rev,
      url: `${appsOrigin(env)}/a/${meta.id}` };
    if (idemKey && p.token)
      await env.APPS_KV.put(`idem:${p.token.id}:${idemKey}`,
        JSON.stringify({ payloadHash, response: out }), { expirationTtl: 86400 });
    await audit(env, actor, "project.publish",
      { id: meta.id, version: meta.currentVersion, request_id: rid, size });
    return json(out);
  } catch (e) {
    if (e.code === "CONFLICT") return fail("CONFLICT", "專案已被更新，請帶最新 expectedRev 重試", 409);
    if (e.code === "QUOTA") return fail("QUOTA", e.message, 413);
    if (e.message === "STORE_VERIFY")
      return fail("STORE", "寫入後讀回驗證失敗，請重試", 503);
    await audit(env, actor, "project.publish.fail",
      { code: "STORE", status: 500, request_id: rid, size, ext: "html" });
    throw e;
  }
}

async function handleUpload(req, env, rid) {
  const auth = await requireAuth(req, env, rid, { mutation: true });
  if (auth.response) {
    await audit(env, "(unauthenticated)", "upload.rejected", {
      reason: "auth", path: "/upload", status: auth.response.status,
      hasSessionCookie: /(?:^|;\s*)__Host-session=/.test(req.headers.get("cookie") || ""),
      request_id: rid });
    return auth.response;
  }
  const p = auth.principal;
  let fileSize = null, fileExt = null;
  const fail = async (code, msg, status) => {
    await audit(env, p.username, "project.upload.fail", {
      code, message: msg, status, request_id: rid, size: fileSize, ext: fileExt,
      ipHash: (await sha256Hex(req.headers.get("cf-connecting-ip") || "")).slice(0, 12) });
    return err(code, msg, status, rid);
  };
  const clen = Number(req.headers.get("content-length"));
  if (Number.isFinite(clen) && clen > 12 * 1024 * 1024)
    return fail("VALIDATE", "請求過大（上限約 12MB）", 413);
  const form = await req.formData().catch(() => null);
  const file = form && form.get("file");
  if (!file || typeof file === "string") return fail("VALIDATE", "缺少檔案", 400);
  fileSize = file.size;
  fileExt = ((file.name || "").match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || null;
  const hasIcon = ["icon180", "icon512"].some((k) => {
    const v = form.get(k); return v && typeof v !== "string";
  });
  // Attempt record first: every upload try is traceable even if it dies later.
  await audit(env, p.username, "upload.attempt", {
    request_id: rid, size: fileSize, ext: fileExt, hasIcon,
    projectId: form.get("projectId") ? String(form.get("projectId")) : null });
  if (!/\.html?$/i.test(file.name || "")) return fail("VALIDATE", "只接受 .html / .htm 檔案", 400);
  if (file.size === 0) return fail("VALIDATE", "空檔案", 400);
  if (file.size > MAX_BYTES) return fail("VALIDATE", `檔案超過 ${MAX_BYTES / 1048576}MB 上限`, 413);
  let html;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return fail("VALIDATE", "檔案不是 UTF-8 編碼，請轉存 UTF-8 後再上傳", 400);
  }
  if (html.includes("\0"))
    return fail("VALIDATE", "內容含二進位資料，不是 HTML 文字檔", 400);
  if (!looksLikeHtml(html))
    return fail("VALIDATE", "內容不像 HTML（需要 HTML 標籤結構）", 400);

  let icons = null;
  const icon180 = form.get("icon180"), icon512 = form.get("icon512");
  if ((icon180 && typeof icon180 !== "string") || (icon512 && typeof icon512 !== "string")) {
    if (!icon180 || typeof icon180 === "string" || !icon512 || typeof icon512 === "string")
      return fail("ICON_VALIDATE", "圖標不完整，請重新選擇圖片", 400);
    if (icon180.size > MAX_ICON_BYTES || icon512.size > MAX_ICON_BYTES)
      return fail("ICON_TOO_LARGE", "圖標超過 512KB 上限", 413);
    const icon180Bytes = new Uint8Array(await icon180.arrayBuffer());
    const icon512Bytes = new Uint8Array(await icon512.arrayBuffer());
    if (!validatePngIcon(icon180Bytes, 180) || !validatePngIcon(icon512Bytes, 512))
      return fail("ICON_VALIDATE", "圖標必須是 180x180 與 512x512 PNG", 400);
    icons = { icon180Bytes, icon512Bytes };
  }

  const projectId = form.get("projectId");
  const title = normalizeTitle((form.get("title") || "").toString());
  const note = normalizeNote((form.get("note") || "").toString());
  try {
    if (projectId) {
      const existing = await getMeta(env, String(projectId));
      if (!existing || existing.deleted) return fail("VALIDATE", "專案不存在", 404);
      if (!canAccessProject(p, existing)) return fail("FORBIDDEN", "無權更新此專案", 403);
      const meta = await publishVersion(env, p, {
        id: existing.id, existingMeta: existing, html, fileSize: file.size,
        fileName: file.name, title, note, icons,
        expectedRev: form.get("expectedRev") || null, requestId: rid,
      });
      await audit(env, p.username, "upload.success",
        { request_id: rid, id: meta.id, version: meta.currentVersion, size: fileSize });
      return json({ ok: true, id: meta.id, title: meta.title, version: meta.currentVersion,
        rev: meta.rev, url: `${appsOrigin(env)}/a/${meta.id}`,
        warnings: relativeRefWarnings(html) });
    }
    const id = newAppId();
    const meta = await publishVersion(env, p, {
      id, existingMeta: null, html, fileSize: file.size, fileName: file.name,
      title, note, icons, requestId: rid,
    });
    await audit(env, p.username, "upload.success",
      { request_id: rid, id, version: 1, size: fileSize });
    return json({ ok: true, id, title: meta.title, size: file.size, version: 1,
      icon: !!icons, sha256_prefix: meta.sha256.slice(0, 12),
      url: `${appsOrigin(env)}/a/${id}`, warnings: relativeRefWarnings(html) });
  } catch (e) {
    if (e.code === "CONFLICT")
      return fail("CONFLICT", "專案已被其他操作更新，請重新整理後再試", 409);
    if (e.code === "QUOTA") return fail("QUOTA", e.message, 413);
    if (e.message === "STORE_VERIFY")
      return fail("STORE", "寫入後讀回驗證失敗，請重試", 503);
    await audit(env, p.username, "project.upload.fail",
      { code: "STORE", status: 500, request_id: rid, size: fileSize, ext: fileExt });
    throw e;
  }
}

async function guardLastAdmin(env, target, rid) {
  if (target.role !== "admin" || target.disabled) return null;
  let admins = 0;
  for (const n of await listUsernames(env)) {
    const u = await getUser(env, n);
    if (u && u.role === "admin" && !u.disabled) admins++;
  }
  return admins <= 1 ? err("VALIDATE", "不可停用/刪除/降級最後一個管理員", 400, rid) : null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const rid = newRequestId();
    const path = url.pathname;
    try {
      if (path === "/healthz")
        return json({ ok: true, service: "upload", version: VERSION, time: new Date().toISOString() });
      if ((path === "/" || path === "/admin") && req.method === "GET")
        return pageResponse(env, req);

      if (path === "/api/bootstrap-status" && req.method === "GET") {
        const names = await listUsernames(env); // D1-backed since 2.4.1.1, no KV list
        return json({ ok: true, needsSetup: names.length === 0, legacyEnabled: false,
          maintenance: publicMaintenance(await getMaintenance(env)) });
      }

      // Token default-deny: API tokens may only reach whitelisted routes.
      if ((req.headers.get("authorization") || "").startsWith("Bearer hta_")) {
        const allowed =
          (path === "/api/publish" && req.method === "POST") ||
          (path === "/api/projects" && req.method === "GET") ||
          (/^\/api\/projects\/[A-Za-z0-9_-]{16,}$/.test(path) && req.method === "GET") ||
          (/^\/api\/projects\/[A-Za-z0-9_-]{16,}\/rollback$/.test(path) && req.method === "POST") ||
          (path === "/api/admin/auto-backup" && req.method === "POST");
        if (!allowed) return err("FORBIDDEN", "API token 不可存取此端點", 403, rid);
      }

      // Maintenance gate: non-admin API access gets 503; admins bypass.
      // Page, healthz, bootstrap-status and login stay reachable.
      const maintCfg = await getMaintenance(env);
      if (maintenanceActive(maintCfg) &&
          !["/", "/admin", "/api/login", "/api/logout", "/api/setup"].includes(path)) {
        const auth = await requireAuth(req, env, rid);
        if (!auth.principal || auth.principal.role !== "admin" || auth.principal.token) {
          // No silent rejections: maintenance-gate denials are audited so a
          // failed upload during maintenance leaves a trace.
          await audit(env, auth.principal ? auth.principal.username : "(unauthenticated)",
            "upload.rejected", { reason: "maintenance", path, status: 503,
              hasSessionCookie: /(?:^|;\s*)__Host-session=/.test(req.headers.get("cookie") || ""),
              role: auth.principal ? auth.principal.role : null, request_id: rid });
          return json({ ok: false, error: { code: "MAINTENANCE",
            message: maintCfg.message || "系統維護中，請稍後再試", requestId: rid },
            maintenance: publicMaintenance(maintCfg) }, 503,
            { "retry-after": String(retryAfterSeconds(maintCfg)) });
        }
      }

      // First admin: only when no accounts exist, gated by the legacy password.
      if (path === "/api/setup" && req.method === "POST") {
        if (!csrfOk(req)) return err("CSRF", "缺少安全標頭或來源不符", 403, rid);
        if ((await listUsernames(env)).length > 0)
          return err("FORBIDDEN", "初始設定已完成", 403, rid);
        const { legacyPassword, username, password } = await readJson(req);
        if (!env.UPLOAD_PASSWORD || typeof legacyPassword !== "string" ||
            !constantTimeEqual(legacyPassword, env.UPLOAD_PASSWORD))
          return err("AUTH", "設定密碼錯誤", 401, rid);
        if (!validUsername(username)) return err("VALIDATE", "帳號格式不符（英數/._-，2-32 字）", 400, rid);
        if (!validPassword(password)) return err("VALIDATE", "密碼至少 10 字", 400, rid);
        const user = {
          username, role: "admin", disabled: false, sessionVersion: 1,
          mustChangePassword: false, pw: await hashPassword(env, password),
          createdAt: new Date().toISOString(), createdBy: "(setup)", lastLoginAt: null,
        };
        await saveUser(env, user);
        await audit(env, username, "account.setup", {});
        return json({ ok: true, principal: { username, role: "admin" } }, 200,
          { "set-cookie": await createSession(env, user) });
      }

      if (path === "/api/login" && req.method === "POST") {
        if (!csrfOk(req)) return err("CSRF", "缺少安全標頭或來源不符", 403, rid);
        const { username, password } = await readJson(req);
        const name = String(username || "");
        const limit = await rateLimitState(req, env, name);
        if (limit.locked)
          return err("RATE_LIMIT", `嘗試次數過多，請 ${Math.ceil(limit.retryAfterMs / 60000)} 分鐘後再試`, 429, rid);
        const user = validUsername(name) ? await getUser(env, name) : null;
        // Always run full verification (incl. disabled accounts) so response
        // timing does not reveal account existence/state.
        const pwOk = user
          ? await verifyPassword(env, String(password || ""), user.pw) : false;
        const ok = user && !user.disabled && pwOk;
        if (!ok) {
          if (!user) await verifyPassword(env, String(password || ""), null);
          await recordLoginFailure(req, env, name);
          await audit(env, name || "(unknown)", "login.fail", {});
          return err("AUTH", "帳號或密碼錯誤", 401, rid);
        }
        await clearLoginFailures(req, env, name);
        if (needsRehash(user.pw)) user.pw = await hashPassword(env, String(password || ""));
        user.lastLoginAt = new Date().toISOString();
        await saveUser(env, user);
        await audit(env, name, "login.ok", {});
        return json({ ok: true, principal: { username: name, role: user.role,
          mustChangePassword: !!user.mustChangePassword } }, 200,
          { "set-cookie": await createSession(env, user) });
      }


      if (path === "/api/me" && req.method === "GET") {
        const auth = await requireAuth(req, env, rid);
        if (auth.response) return auth.response;
        let notice = null;
        try {
          const raw = await env.APPS_KV.get("notice:config");
          const cfg = raw ? JSON.parse(raw) : null;
          if (cfg && cfg.enabled && (!cfg.startsAt || Date.now() >= Date.parse(cfg.startsAt))) {
            const user = await getUser(env, auth.principal.username);
            if (!user || user.noticeSeenVersion !== cfg.version)
              notice = { title: cfg.title, body: cfg.body, version: cfg.version };
          }
        } catch {}
        return json({ ok: true, principal: auth.principal, notice });
      }

      if (path === "/api/notice/seen" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const body = await readJson(req);
        const user = await getUser(env, auth.principal.username);
        if (user) {
          user.noticeSeenVersion = String(body.version || "");
          await saveUser(env, user);
        }
        return json({ ok: true });
      }

      if (path === "/api/logout" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        await destroySession(req, env); clearPrincipalCache();
        const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        for (const c of clearCookies()) headers.append("set-cookie", c);
        return new Response(JSON.stringify({ ok: true }), { headers });
      }

      if (path === "/api/change-password" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const { current, next } = await readJson(req);
        if (!validPassword(next)) return err("VALIDATE", "新密碼至少 10 字", 400, rid);
        const user = await getUser(env, auth.principal.username);
        if (!(await verifyPassword(env, String(current || ""), user.pw)))
          return err("AUTH", "目前密碼錯誤", 401, rid);
        user.pw = await hashPassword(env, next);
        user.mustChangePassword = false;
        user.sessionVersion = (user.sessionVersion || 1) + 1; clearPrincipalCache();
        await saveUser(env, user);
        await audit(env, user.username, "account.change-password", {});
        return json({ ok: true }, 200, { "set-cookie": await createSession(env, user) });
      }

      if (path === "/api/publish" && req.method === "POST") return handlePublish(req, env, rid);
      if (path === "/upload" && req.method === "POST") return handleUpload(req, env, rid);

      if (path === "/api/projects" && req.method === "GET") {
        const auth = await requireAuth(req, env, rid);
        if (auth.response) return auth.response;
        if (!tokenScopeOk(auth.principal, "projects:read"))
          return err("FORBIDDEN", "token 缺少 projects:read scope", 403, rid);
        return json({ ok: true, projects: await listProjects(env, auth.principal, appsOrigin(env)) });
      }

      const proj = path.match(/^\/api\/projects\/([A-Za-z0-9_-]{16,})(\/rollback|\/download|\/pin-version|\/restore|\/copy)?$/);
      if (proj) {
        const [, id, sub] = proj;
        const auth = await requireAuth(req, env, rid, { mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        const meta = await getMeta(env, id);
        if (!meta || (meta.deleted && sub !== "/restore")) return err("VALIDATE", "專案不存在", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "無權存取此專案", 403, rid);
        if (auth.principal.token) {
          const tp = auth.principal;
          const allowed = (!sub && req.method === "GET" && tokenScopeOk(tp, "projects:read"))
            || (sub === "/rollback" && req.method === "POST" && tokenScopeOk(tp, "projects:rollback"));
          if (!allowed) return err("FORBIDDEN", "token scope 不足", 403, rid);
        }
        if (!sub && req.method === "GET") {
          // Read path never writes: legacy metas are normalized in memory;
          // migration persists on the next write path.
          const view = normalizeMeta(meta);
          return json({ ok: true, project: publicMeta(view, appsOrigin(env)),
            versions: publicVersions(view) });
        }
        if (sub === "/download" && req.method === "GET") {
          const m = normalizeMeta(meta);
          const cur = m.versions.find((v) => v.v === m.currentVersion);
          const html = await env.APPS_KV.get(
            meta.versions ? blobKeyFor(id, cur) : `html:${id}`);
          if (!html) return err("STORE", "內容暫時不可用", 503, rid);
          await audit(env, auth.principal.username, "project.download", { id });
          const safeName = (m.title || id).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 80) || id;
          return new Response(html, { headers: {
            "content-type": "text/html; charset=utf-8",
            "content-disposition": `attachment; filename="${id}.html"; filename*=UTF-8''${encodeURIComponent(safeName)}.html`,
            "cache-control": "no-store", "x-content-type-options": "nosniff",
          } });
        }
        if (!sub && req.method === "PATCH") {
          const body = await readJson(req);
          const m = await ensureMigrated(env, meta);
          if (body.expectedRev == null)
            return err("VALIDATE", "缺少 expectedRev", 400, rid);
          if (Number(body.expectedRev) !== (m.rev || 1))
            return err("CONFLICT", "專案已被其他操作更新，請重新整理", 409, rid);
          if (typeof body.title === "string" && body.title.trim())
            m.title = body.title.trim().slice(0, 120);
          if (typeof body.disabled === "boolean") m.disabled = body.disabled;
          if (body.expiresAt === null) m.expiresAt = null;
          else if (typeof body.expiresAt === "string") {
            if (isNaN(Date.parse(body.expiresAt)))
              return err("VALIDATE", "到期時間格式錯誤", 400, rid);
            m.expiresAt = new Date(body.expiresAt).toISOString();
          }
          if (Array.isArray(body.tags))
            m.tags = [...new Set(body.tags.map((t) => String(t).trim().slice(0, 24)).filter(Boolean))].slice(0, 10);
          if (typeof body.pinned === "boolean") m.pinned = body.pinned;
          if (body.retention != null) {
            const r = Number(body.retention);
            const cap = auth.principal.role === "admin" ? 100 : 10;
            if (!Number.isInteger(r) || r < 1 || r > cap)
              return err("VALIDATE", `保留版本數須為 1–${cap}`, 400, rid);
            m.retention = r;
          }
          if (body.slug !== undefined) {
            const slug = body.slug === null ? null : String(body.slug).trim().toLowerCase();
            const RESERVED = new Set(["admin","api","login","logout","upload","healthz","probe","a","assets","static","manifest","icon","favicon","robots","sitemap"]);
            if (slug !== null && (!/^[a-z0-9][a-z0-9-]{2,31}$/.test(slug) || RESERVED.has(slug)))
              return err("VALIDATE", "短連結須為 3–32 字小寫英數/連字號，且不可用保留字", 400, rid);
            if (slug && slug !== m.slug) {
              const taken = await env.APPS_KV.get(`slug:${slug}`);
              if (taken && taken !== id) return err("CONFLICT", "此短連結已被使用", 409, rid);
            }
            if (m.slug && m.slug !== slug) await env.APPS_KV.delete(`slug:${m.slug}`);
            if (slug) await env.APPS_KV.put(`slug:${slug}`, id);
            m.slug = slug;
          }
          m.rev = (m.rev || 1) + 1;
          m.updatedAt = new Date().toISOString();
          await saveMeta(env, m);
          await audit(env, auth.principal.username, "project.patch",
            { id, disabled: m.disabled, title: m.title });
          return json({ ok: true, project: publicMeta(m, appsOrigin(env)) });
        }
        if (!sub && req.method === "DELETE") {
          await deleteProject(env, auth.principal, meta);
          return json({ ok: true, id, deleted: true });
        }
        if (sub === "/pin-version" && req.method === "POST") {
          const body = await readJson(req);
          const m = await ensureMigrated(env, meta);
          if (body.expectedRev == null)
            return err("VALIDATE", "缺少 expectedRev", 400, rid);
          if (Number(body.expectedRev) !== (m.rev || 1))
            return err("CONFLICT", "專案已被其他操作更新，請重新整理", 409, rid);
          const v = Number(body.version);
          if (!m.versions.some((x) => x.v === v))
            return err("VALIDATE", "版本不存在", 404, rid);
          const set = new Set(m.pinnedVersions || []);
          if (body.pinned) {
            // Pinned versions count against the retention allowance.
            if (!set.has(v) && set.size >= (m.retention || 3))
              return err("VALIDATE", "釘選版本數已達保留上限，請先提高保留版本數或取消其他釘選", 400, rid);
            set.add(v);
          } else set.delete(v);
          m.pinnedVersions = [...set].sort((a, b) => a - b);
          m.rev = (m.rev || 1) + 1;
          m.updatedAt = new Date().toISOString();
          await saveMeta(env, m);
          await audit(env, auth.principal.username, "project.pin-version",
            { id, version: v, pinned: !!body.pinned });
          return json({ ok: true, pinnedVersions: m.pinnedVersions });
        }
        if (sub === "/rollback" && req.method === "POST") {
          const body = await readJson(req);
          try {
            const m = await rollbackVersion(env, auth.principal, meta, body.version, body.expectedRev);
            if (!m) return err("VALIDATE", "版本不存在", 404, rid);
            return json({ ok: true, project: publicMeta(m, appsOrigin(env)),
              versions: publicVersions(m) });
          } catch (e) {
            if (e.code === "CONFLICT")
              return err("CONFLICT", "專案已被其他操作更新，請重新整理", 409, rid);
            throw e;
          }
        }
        if (sub === "/restore" && req.method === "POST") {
          if (auth.principal.token) return err("FORBIDDEN", "token 不可還原", 403, rid);
          const m = normalizeMeta(meta); m.deleted = false; m.rev = (m.rev || 0) + 1;
          m.updatedAt = new Date().toISOString(); await saveMeta(env, m);
          await audit(env, auth.principal.username, "project.restore", { id });
          return json({ ok: true, project: publicMeta(m, appsOrigin(env)),
            hint: "已從回收桶還原，連結重新生效" });
        }
        if (sub === "/copy" && req.method === "POST") {
          if (auth.principal.token) return err("FORBIDDEN", "token 不可複製", 403, rid);
          const m = normalizeMeta(meta);
          const cur = m.versions.find((v) => v.v === m.currentVersion);
          const html = await env.APPS_KV.get(meta.versions ? blobKeyFor(id, cur) : `html:${id}`);
          if (!html) return err("STORE", "內容暫時不可用", 503, rid);
          const created = await publishVersion(env, auth.principal,
            { id: newAppId(), html, fileSize: new TextEncoder().encode(html).length,
              title: (m.title || "copy") + " (copy)", note: "copy of " + id });
          await audit(env, auth.principal.username, "project.copy", { from: id, to: created.id });
          return json({ ok: true, project: publicMeta(created, appsOrigin(env)) });
        }
        return err("VALIDATE", "路徑不存在", 404, rid);
      }

      const del = path.match(/^\/a\/([A-Za-z0-9_-]{16,})$/);
      if (del && req.method === "DELETE") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const meta = await getMeta(env, del[1]);
        if (!meta) return err("VALIDATE", "連結不存在", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "無權刪除此專案", 403, rid);
        await deleteProject(env, auth.principal, meta);
        return json({ ok: true, id: del[1], deleted: true });
      }


      if (path === "/api/backups" && req.method === "GET") {
        const auth = await requireAuth(req, env, rid);
        if (auth.response) return auth.response;
        const metas = await listBackups(env, auth.principal.username);
        return json({ ok: true, backups: metas, usedBytes: usedBytes(metas),
          quotaBytes: await backupQuota(env, auth.principal.username) });
      }
      if (path === "/api/backups" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const body = await readJson(req);
        const meta = body.projectId ? await getMeta(env, String(body.projectId)) : null;
        if (!meta || (meta.deleted && sub !== "/restore")) return err("VALIDATE", "專案不存在", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "無權備份此專案", 403, rid);
        const r = await createBackup(env, auth.principal, {
          projectId: meta.id, note: body.note, includeVersions: !!body.includeVersions });
        if (r.error) return err(r.error[0], r.error[1], r.error[2], rid);
        return json({ ok: true, backup: r.backup, usedBytes: r.usedBytes,
          quotaBytes: r.quotaBytes, warnings: r.warnings || [] });
      }
      const bk = path.match(/^\/api\/backups\/([A-Za-z0-9_-]{16,})(\/restore|\/download)?$/);
      if (bk) {
        const [, bid, sub] = bk;
        const auth = await requireAuth(req, env, rid, { mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        try {
          if (!sub && req.method === "DELETE") {
            const okDel = await deleteBackup(env, auth.principal.username, auth.principal.username, bid);
            if (!okDel) return err("VALIDATE", "備份不存在", 404, rid);
            const metas = await listBackups(env, auth.principal.username);
            return json({ ok: true, deleted: bid, usedBytes: usedBytes(metas),
              quotaBytes: await backupQuota(env, auth.principal.username) });
          }
          if (sub === "/download" && req.method === "GET") {
            const got = await readBackupPayload(env, auth.principal.username, bid);
            if (!got) return err("VALIDATE", "備份不存在", 404, rid);
            await audit(env, auth.principal.username, "backup.download", { id: bid });
            const isBundle = !!got.payload.versions;
            return new Response(isBundle ? JSON.stringify(got.payload, null, 2) : got.payload.html, {
              headers: { "content-type": isBundle ? "application/json" : "text/html; charset=utf-8",
                "content-disposition": `attachment; filename="backup-${bid}.${isBundle ? "json" : "html"}"`,
                "cache-control": "no-store", "x-content-type-options": "nosniff" } });
          }
          if (sub === "/restore" && req.method === "POST") {
            const body = await readJson(req);
            const r = await restoreBackup(env, auth.principal, bid,
              { mode: body.mode === "overwrite" ? "overwrite" : "new", expectedRev: body.expectedRev });
            if (r.error) return err(r.error[0], r.error[1], r.error[2], rid);
            return json({ ok: true, mode: r.mode,
              project: publicMeta(r.project, appsOrigin(env)) });
          }
        } catch (e) {
          if (e.code === "CONFLICT")
            return err("CONFLICT", "專案已被其他操作更新，請重新整理", 409, rid);
          if (e.message === "BACKUP_CORRUPT" || e.message === "BACKUP_MISSING")
            return err("STORE", "備份資料損壞或遺失", 503, rid);
          if (e.message === "BACKUP_TOO_LARGE")
            return err("VALIDATE", "備份解壓後超過上限", 413, rid);
          if (e.code === "QUOTA") return err("QUOTA", e.message, 413, rid);
          throw e;
        }
        return err("VALIDATE", "路徑不存在", 404, rid);
      }

      if (path.startsWith("/api/admin/")) {
        const auth = await requireAuth(req, env, rid,
          { role: "admin", mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        const p = auth.principal;
        if (p.token && !(path === "/api/admin/auto-backup" && tokenScopeOk(p, "backups:trigger")))
          return err("FORBIDDEN", "API token 不可存取管理端點", 403, rid);

        if (path === "/api/admin/tokens" && req.method === "GET") {
          const tokens = [];
          let tokenNames = null;
          try { const idxRaw = await env.APPS_KV.get("apitokens:index");
            if (idxRaw) tokenNames = JSON.parse(idxRaw).map((h) => `apitoken:${h}`); } catch {}
          for (const name of tokenNames || await listAllKeys(env, "apitoken:")) {
            const raw = await env.APPS_KV.get(name);
            if (!raw) continue;
            let r; try { r = JSON.parse(raw); } catch { continue; }
            tokens.push({ id: r.id, name: r.name, prefix: r.prefix, owner: r.owner,
              scopes: r.scopes, createdAt: r.createdAt, expiresAt: r.expiresAt,
              lastUsedAt: r.lastUsedAt, revoked: !!r.revoked });
          }
          return json({ ok: true, tokens });
        }
        if (path === "/api/admin/tokens" && req.method === "POST") {
          const body = await readJson(req);
          const owner = String(body.owner || p.username);
          if (!(await getUser(env, owner)))
            return err("VALIDATE", "owner 帳號不存在", 400, rid);
          const scopes = (Array.isArray(body.scopes) ? body.scopes : [])
            .filter((x) => TOKEN_SCOPES.includes(x));
          if (!scopes.length) return err("VALIDATE", "至少選一個 scope", 400, rid);
          const days = body.expiresDays == null ? 90 : Number(body.expiresDays);
          if (!Number.isInteger(days) || days < 1 || days > 90)
            return err("VALIDATE", "token 到期天數須為 1–90（不可永不過期）", 400, rid);
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          const token = "hta_" + btoa(String.fromCharCode(...bytes))
            .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
          const hash = await sha256Hex(token);
          const rec = { id: crypto.randomUUID(), name: String(body.name || "token").slice(0, 40),
            prefix: token.slice(0, 12), owner, scopes,
            createdAt: new Date().toISOString(), createdBy: p.username,
            expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
            lastUsedAt: null, revoked: false };
          await env.APPS_KV.put(`apitoken:${hash}`, JSON.stringify(rec));
          try { const idxRaw = await env.APPS_KV.get("apitokens:index");
            const idx = idxRaw ? JSON.parse(idxRaw) : []; idx.push(hash);
            await env.APPS_KV.put("apitokens:index", JSON.stringify(idx)); } catch {}
          await audit(env, p.username, "token.create", { name: rec.name, owner, scopes });
          return json({ ok: true, token, record: { ...rec } });
        }
        const tokenDel = path.match(/^\/api\/admin\/tokens\/([A-Za-z0-9-]+)$/);
        if (tokenDel && req.method === "DELETE") {
          for (const name of await listAllKeys(env, "apitoken:")) {
            const raw = await env.APPS_KV.get(name);
            if (!raw) continue;
            let r; try { r = JSON.parse(raw); } catch { continue; }
            if (r.id === tokenDel[1]) {
              r.revoked = true;
              await env.APPS_KV.put(name, JSON.stringify(r));
              await audit(env, p.username, "token.revoke", { name: r.name });
              return json({ ok: true, revoked: r.id });
            }
          }
          return err("VALIDATE", "token 不存在", 404, rid);
        }

        if (path === "/api/admin/notice" && req.method === "GET") {
          const raw = await env.APPS_KV.get("notice:config");
          return json({ ok: true, notice: raw ? JSON.parse(raw) : null });
        }
        if (path === "/api/admin/notice" && req.method === "PUT") {
          const body = await readJson(req);
          if (body.startsAt && isNaN(Date.parse(body.startsAt)))
            return err("VALIDATE", "生效時間格式不符", 400, rid);
          const cfg = {
            enabled: !!body.enabled,
            title: String(body.title || "").slice(0, 80),
            body: String(body.body || "").slice(0, 2000),
            startsAt: body.startsAt || null,
            version: new Date().toISOString(),
            updatedBy: p.username,
          };
          await env.APPS_KV.put("notice:config", JSON.stringify(cfg));
          await audit(env, p.username, "notice.update", { enabled: cfg.enabled, title: cfg.title });
          return json({ ok: true, notice: cfg });
        }

        if (path === "/api/admin/maintenance" && req.method === "GET") {
          const freshCfg = await getMaintenance(env, true);
          return json({ ok: true, maintenance: freshCfg || { enabled: false },
            active: maintenanceActive(freshCfg) });
        }
        if (path === "/api/admin/maintenance" && req.method === "PUT") {
          const body = await readJson(req);
          const startsAt = body.startsAt || null, endsAt = body.endsAt || null;
          if ((startsAt && isNaN(Date.parse(startsAt))) || (endsAt && isNaN(Date.parse(endsAt))))
            return err("VALIDATE", "排程時間格式不符", 400, rid);
          if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt))
            return err("VALIDATE", "結束時間必須晚於開始時間", 400, rid);
          const cfg = {
            enabled: !!body.enabled,
            contentMaintenance: !!body.contentMaintenance,
            message: String(body.message || "").slice(0, 500),
            startsAt, endsAt,
            updatedBy: p.username, updatedAt: new Date().toISOString(),
          };
          await env.APPS_KV.put("maintenance:config", JSON.stringify(cfg));
          clearMaintenanceCache();
          await audit(env, p.username, "maintenance.update",
            { enabled: cfg.enabled, contentMaintenance: cfg.contentMaintenance });
          return json({ ok: true, maintenance: cfg, active: maintenanceActive(cfg) });
        }

        if (path === "/api/admin/backups" && req.method === "GET") {
          const rows = [];
          let totalUsed = 0, totalCommitted = 0;
          for (const n of await listUsernames(env)) {
            const metas = await listBackups(env, n);
            const quota = await backupQuota(env, n);
            const used = usedBytes(metas);
            totalUsed += used; totalCommitted += quota;
            rows.push({ username: n, backups: metas.length, usedBytes: used, quotaBytes: quota });
          }
          return json({ ok: true, users: rows, totalUsedBytes: totalUsed,
            totalCommittedBytes: totalCommitted });
        }
        const adminBk = path.match(/^\/api\/admin\/backups\/([A-Za-z0-9_.-]{2,32})\/([A-Za-z0-9_-]{16,})$/);
        if (adminBk && req.method === "DELETE") {
          const okDel = await deleteBackup(env, p.username, adminBk[1], adminBk[2]);
          if (!okDel) return err("VALIDATE", "備份不存在", 404, rid);
          return json({ ok: true, deleted: adminBk[2] });
        }

        if (path === "/api/admin/system-backup" && req.method === "GET") {
          const raw = await env.APPS_KV.get("systembackup:last");
          return json({ ok: true, last: raw ? JSON.parse(raw) : null });
        }
        if (path === "/api/admin/system-backup/export" && req.method === "POST") {
          // Step-up: exporting the whole system requires re-entering the
          // admin password, so a stolen session alone cannot exfiltrate it.
          const body = await readJson(req);
          const meUser = await getUser(env, p.username);
          if (!meUser || !(await verifyPassword(env, String(body.password || ""), meUser.pw)))
            return err("AUTH", "密碼錯誤，匯出已取消", 401, rid);
          const ALLOW = ["meta:", "html:", "icon180:", "icon512:", "user:",
            "backup:", "backupmeta:", "backupindex:", "maintenance:config"];
          const entries = {};
          for (const name of await listAllKeys(env, "")) {
            if (!ALLOW.some((pre) => name.startsWith(pre))) continue;
            const v = await env.APPS_KV.get(name, "arrayBuffer");
            if (!v) continue;
            const bytes = new Uint8Array(v);
            let text = null;
            try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch {}
            if (text != null && name.startsWith("user:")) {
              // Password hashes never leave in an export; restored accounts
              // must reset their password.
              try {
                const u = JSON.parse(text);
                delete u.pw;
                u.mustChangePassword = true;
                text = JSON.stringify(u);
              } catch { continue; }
            }
            if (text != null && !name.startsWith("backup:") && !name.startsWith("icon"))
              entries[name] = { encoding: "utf8", data: text, bytes: bytes.length };
            else {
              let bin = "";
              for (let i = 0; i < bytes.length; i += 8192)
                bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
              entries[name] = { encoding: "base64", data: btoa(bin), bytes: bytes.length };
            }
          }
          const payload = JSON.stringify({ exportedAt: new Date().toISOString(),
            version: VERSION, keyCount: Object.keys(entries).length, complete: true,
            passwordHashesExcluded: true,
            note: "user 記錄不含密碼雜湊，還原後須重設密碼", entries });
          await audit(env, p.username, "systembackup.export", { keys: Object.keys(entries).length });
          return new Response(payload, { headers: {
            "content-type": "application/json",
            "content-disposition": 'attachment; filename="html-to-app-backup.json"',
            "cache-control": "no-store", "x-content-type-options": "nosniff" } });
        }


        if (path === "/api/admin/dashboard" && req.method === "GET") {
          let raws = null;
          if (env.DB && env.READ_META_D1 === "on") {
            try { const { results } = await env.DB.prepare(
              "SELECT at,actor,action,detail_json FROM audit ORDER BY at DESC LIMIT 2000").all();
              raws = results.map((r) => JSON.stringify({ at: r.at, actor: r.actor,
                action: r.action, detail: JSON.parse(r.detail_json || "{}") }));
            } catch { raws = null; }
          }
          if (!raws) {
            const names = (await listAllKeys(env, "audit:")).sort().reverse().slice(0, 2000);
            raws = await Promise.all(names.map((n) => env.APPS_KV.get(n)));
          }
          const days = {};
          let errors = 0;
          for (const raw of raws) {
            if (!raw) continue;
            let e; try { e = JSON.parse(raw); } catch { continue; }
            const d = (e.at || "").slice(0, 10);
            if (!d) continue;
            days[d] = days[d] || { uploads: 0, logins: 0, errors: 0, actions: {} };
            if (/upload|publish|project\.create/.test(e.action)) days[d].uploads++;
            if (e.action === "login.success") days[d].logins++;
            if (/fail|error/.test(e.action)) { days[d].errors++; errors++; }
            days[d].actions[e.action] = (days[d].actions[e.action] || 0) + 1;
          }
          const usernames = await listUsernames(env);
          const users = await Promise.all(usernames.map((n) => getUser(env, n)));
          let noticeCfg = null;
          try { noticeCfg = JSON.parse(await env.APPS_KV.get("notice:config") || "null"); } catch {}
          const noticeRead = noticeCfg
            ? users.filter((u) => u && u.noticeSeenVersion === noticeCfg.version).length : 0;
          const actors = new Set(), loginFail = {}, tokenActions = {}, byAction = {};
          let publishes = 0, rollbacks = 0, requests = 0;
          for (const raw of raws) {
            if (!raw) continue;
            let e; try { e = JSON.parse(raw); } catch { continue; }
            requests++;
            byAction[e.action] = (byAction[e.action] || 0) + 1;
            if (e.action === "login.success") actors.add(e.actor);
            if (e.action === "login.fail") loginFail[e.actor] = (loginFail[e.actor] || 0) + 1;
            if (String(e.actor).startsWith("token:")) tokenActions[e.action] = (tokenActions[e.action] || 0) + 1;
            if (/publish|project\.create|project\.update/.test(e.action)) publishes++;
            if (e.action === "project.rollback") rollbacks++;
          }
          const sysBackup = await env.APPS_KV.get("systembackup:last");
          return json({ ok: true, days, errors, userCount: users.filter(Boolean).length,
            modules: {
              health: { workers: "upload+apps 運作中", kv: "使用中", r2: "未啟用", d1: "使用中" },
              api: { requests, errors, errorRate: requests ? +(errors / requests * 100).toFixed(2) : 0,
                latency: "無伺服器端量測（需 Workers Analytics，標示缺資料）" },
              usage: { dauApprox: actors.size, note: "以 audit 登入成功 actor 近似" },
              agent: { tokenActions, publishes },
              versions: { publishes, rollbacks, failures: errors },
              security: { loginFail },
              backup: { last: sysBackup ? JSON.parse(sysBackup) : null },
              byAction,
            },
            notice: noticeCfg ? { enabled: !!noticeCfg.enabled, read: noticeRead,
              total: users.filter(Boolean).length } : null,
            stats: await storageStats(env) });
        }

        if (path === "/api/admin/users/batch" && req.method === "POST") {
          const body = await readJson(req);
          const names = Array.isArray(body.usernames) ? body.usernames.slice(0, 100) : [];
          let changed = 0;
          for (const name of names) {
            if (name === p.username) continue;
            const u = await getUser(env, name);
            if (!u) continue;
            if (body.action === "disable") u.disabled = true;
            else if (body.action === "enable") u.disabled = false;
            else if (body.action === "force-logout") u.sessionVersion = (u.sessionVersion || 1) + 1;
            else continue;
            if (body.action !== "enable") u.sessionVersion = (u.sessionVersion || 1) + 1;
            await saveUser(env, u); changed++;
          }
          clearPrincipalCache();
          await audit(env, p.username, "user.batch", { action: body.action, changed });
          return json({ ok: true, changed });
        }
        if (path === "/api/admin/reconcile" && req.method === "GET") {
          // K6 read-only D1/KV reconciliation (counts only, no list scan of blobs)
          const out = { kv: {}, d1: {}, drift: [] };
          try { out.kv.meta = (await listAllKeys(env, "meta:")).length; } catch { out.kv.meta = null; }
          try { out.kv.audit = (await listAllKeys(env, "audit:")).length; } catch { out.kv.audit = null; }
          if (env.DB) {
            for (const t of ["projects", "users", "audit"]) {
              try { const r = await env.DB.prepare(`SELECT COUNT(*) c FROM ${t}`).first();
                out.d1[t] = r ? r.c : null; } catch { out.d1[t] = null; }
            }
          }
          if (out.kv.meta != null && out.d1.projects != null && out.kv.meta !== out.d1.projects)
            out.drift.push(`projects kv=${out.kv.meta} d1=${out.d1.projects}`);
          if (out.kv.audit != null && out.d1.audit != null && out.kv.audit !== out.d1.audit)
            out.drift.push(`audit kv=${out.kv.audit} d1=${out.d1.audit}`);
          return json({ ok: true, reconcile: out });
        }
        if (path === "/api/admin/auto-backup" && req.method === "POST") {
          await audit(env, p.username, "autobackup.trigger", {});
          return json({ ok: true, note: "自動備份觸發已記錄；排程由外部 cron 呼叫此端點" });
        }
        if (path === "/api/admin/stats" && req.method === "GET")
          return json({ ok: true, stats: await storageStats(env) });

        if (path === "/api/admin/audit" && req.method === "GET") {
          let raws = null;
          if (env.DB && env.READ_META_D1 === "on") {
            try { const { results } = await env.DB.prepare(
              "SELECT at,actor,action,detail_json FROM audit ORDER BY at DESC LIMIT 50").all();
              raws = results.map((r) => JSON.stringify({ at: r.at, actor: r.actor,
                action: r.action, detail: JSON.parse(r.detail_json || "{}") }));
            } catch { raws = null; }
          }
          if (!raws) {
            const names = (await listAllKeys(env, "audit:")).sort().reverse().slice(0, 50);
            raws = await Promise.all(names.map((n) => env.APPS_KV.get(n)));
          }
          const events = [];
          for (const raw of raws) {
            if (!raw) continue;
            try { events.push(JSON.parse(raw)); } catch {}
          }
          return json({ ok: true, events });
        }

        if (path === "/api/admin/audit/export" && req.method === "GET") {
          const q = new URL(req.url).searchParams;
          const format = q.get("format") === "csv" ? "csv" : "json";
          const daysRaw = Number(q.get("days"));
          const days = Number.isFinite(daysRaw) && daysRaw > 0
            ? Math.min(90, Math.max(1, Math.floor(daysRaw))) : 90;
          const actionFilter = (q.get("action") || "").slice(0, 60);
          const since = Date.now() - days * 86400000;
          const names = (await listAllKeys(env, "audit:")).sort().reverse();
          const events = [];
          let skipped = 0;
          for (const n of names) {
            const raw = await env.APPS_KV.get(n);
            if (!raw) { skipped++; continue; }
            let e; try { e = JSON.parse(raw); } catch { skipped++; continue; }
            if (!e || typeof e !== "object" || isNaN(Date.parse(e.at))) { skipped++; continue; }
            if (Date.parse(e.at) < since) continue;
            if (actionFilter && !(e.action || "").includes(actionFilter)) continue;
            events.push({ at: e.at, actor: e.actor, action: e.action, detail: e.detail || {} });
          }
          await audit(env, p.username, "audit.export",
            { format, days, count: events.length, skipped });
          const stamp = new Date().toISOString().slice(0, 10);
          if (format === "csv") {
            // Quote everything; prefix formula-leading cells with a single
            // quote so spreadsheets cannot execute them (CSV injection).
            const esc = (v) => {
              let t = String(v ?? "");
              if (/^[=+\-@]/.test(t)) t = "'" + t;
              return '"' + t.replaceAll('"', '""') + '"';
            };
            const rows = [["at", "actor", "action", "detail"].join(",")];
            for (const e of events) rows.push([e.at, e.actor, e.action,
              JSON.stringify(e.detail || {})].map(esc).join(","));
            return new Response(rows.join("\n"), { headers: {
              "content-type": "text/csv; charset=utf-8",
              "content-disposition": `attachment; filename="audit-${stamp}.csv"`,
              "cache-control": "no-store", "x-content-type-options": "nosniff" } });
          }
          return new Response(JSON.stringify({ exportedAt: new Date().toISOString(),
            days, count: events.length, skipped, events }, null, 2), { headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="audit-${stamp}.json"`,
            "cache-control": "no-store", "x-content-type-options": "nosniff" } });
        }

        if (path === "/api/admin/users" && req.method === "GET") {
          const users = [];
          for (const n of await listUsernames(env)) {
            const u = await getUser(env, n);
            if (u) users.push(publicUser(u));
          }
          return json({ ok: true, users });
        }
        if (path === "/api/admin/users" && req.method === "POST") {
          const { username, password, role } = await readJson(req);
          if (!validUsername(username)) return err("VALIDATE", "帳號格式不符（英數/._-，2-32 字）", 400, rid);
          if (!validPassword(password)) return err("VALIDATE", "密碼至少 10 字", 400, rid);
          if (!["admin", "user"].includes(role)) return err("VALIDATE", "角色不符", 400, rid);
          if (await getUser(env, username)) return err("CONFLICT", "帳號已存在", 409, rid);
          const user = {
            username, role, disabled: false, sessionVersion: 1, mustChangePassword: true,
            pw: await hashPassword(env, password),
            createdAt: new Date().toISOString(), createdBy: p.username, lastLoginAt: null,
          };
          await saveUser(env, user);
          await audit(env, p.username, "account.create", { username, role });
          return json({ ok: true, user: publicUser(user) });
        }
        const userPath = path.match(/^\/api\/admin\/users\/([A-Za-z0-9_.-]{2,32})$/);
        if (userPath && (req.method === "PATCH" || req.method === "DELETE")) {
          const target = await getUser(env, userPath[1]);
          if (!target) return err("VALIDATE", "帳號不存在", 404, rid);
          if (req.method === "DELETE") {
            if (target.username === p.username)
              return err("VALIDATE", "不可刪除自己的帳號", 400, rid);
            const guard = await guardLastAdmin(env, target, rid);
            if (guard) return guard;
            await deleteAllBackups(env, target.username);
            // Transfer the deleted user's projects to the acting admin so
            // ownership never dangles.
            let transferred = 0;
            for (const name of await listAllKeys(env, "meta:")) {
              const raw = await env.APPS_KV.get(name);
              if (!raw) continue;
              let m; try { m = JSON.parse(raw); } catch { continue; }
              if (m.owner === target.username && !m.deleted) {
                m.owner = p.username;
                m.rev = (m.rev || 1) + 1;
                await saveMeta(env, m);
                transferred++;
              }
            }
            await removeUser(env, target.username);
            await audit(env, p.username, "account.delete",
              { username: target.username, transferredProjects: transferred });
            return json({ ok: true, deleted: target.username, transferredProjects: transferred });
          }
          const body = await readJson(req);
          const demoting = body.role && body.role !== "admin" && target.role === "admin";
          const disabling = body.disabled === true && !target.disabled;
          if ((demoting || disabling) && target.username === p.username)
            return err("VALIDATE", "不可停用或降級自己", 400, rid);
          if (demoting || disabling) {
            const guard = await guardLastAdmin(env, target, rid);
            if (guard) return guard;
          }
          if (body.role && ["admin", "user"].includes(body.role)) target.role = body.role;
          if (typeof body.disabled === "boolean") target.disabled = body.disabled;
          if (body.backupQuotaBytes != null) {
            const q = Number(body.backupQuotaBytes);
            if (!Number.isFinite(q) || q < 0 || q > 1024 * 1024 * 1024)
              return err("VALIDATE", "備份配額不符", 400, rid);
            target.backupQuotaBytes = Math.floor(q);
          }
          if (body.password) {
            if (!validPassword(body.password)) return err("VALIDATE", "密碼至少 10 字", 400, rid);
            target.pw = await hashPassword(env, body.password);
            target.mustChangePassword = true;
          }
          // Only security-relevant changes revoke sessions; quota edits etc.
          // must not log the user out everywhere.
          if (body.password || disabling || demoting)
            target.sessionVersion = (target.sessionVersion || 1) + 1; clearPrincipalCache();
          await saveUser(env, target);
          await audit(env, p.username, "account.update",
            { username: target.username, role: target.role, disabled: target.disabled });
          return json({ ok: true, user: publicUser(target) });
        }
        return err("VALIDATE", "路徑不存在", 404, rid);
      }

      return err("VALIDATE", "路徑不存在", 404, rid);
    } catch (e) {
      return err("STORE", "伺服器錯誤，請稍後再試", 500, rid);
    }
  },
};
