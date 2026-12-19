// workers/shared.js
var MAX_BYTES = 2 * 1024 * 1024;
var MAX_ICON_BYTES = 512 * 1024;
function validatePngIcon(bytes, size) {
  if (!bytes || bytes.length < 24) return false;
  const magic = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (bytes[i] !== magic[i]) return false;
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== "IHDR") return false;
  const w = bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19];
  const h = bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23];
  return w === size && h === size;
}
async function sha256BytesHex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra }
  });
}
function err(code, message, status, requestId) {
  return json({ ok: false, error: { code, message, request_id: requestId } }, status);
}
function newRequestId() {
  return crypto.randomUUID().slice(0, 8);
}
function newAppId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function extractTitle(html, fallback) {
  const m = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const t = m ? m[1].trim().replace(/\s+/g, " ") : "";
  return t || fallback || "Web App";
}
function relativeRefWarnings(html) {
  const warnings = [];
  const re = /(?:src|href)\s*=\s*["'](?!https?:|data:|blob:|#|\/\/|\/)([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) && warnings.length < 10) warnings.push(m[1]);
  return warnings;
}

// workers/auth.js
var SESSION_COOKIE = "__Host-session";
var LEGACY_COOKIE = "__Host-upload_auth";
var PBKDF2_ITERATIONS = 1e5;
var SESSION_TTL = 7 * 24 * 3600;
var ADMIN_SESSION_TTL = 24 * 3600;
var AUDIT_TTL = 90 * 24 * 3600;
var MAX_FAILS = 5;
var LOCK_MS = 15 * 60 * 1e3;
var enc = new TextEncoder();
var b64 = (bytes) => btoa(String.fromCharCode(...bytes));
var unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function randomToken(bytes = 32) {
  return b64(crypto.getRandomValues(new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function constantTimeEqual(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i % x.length] || 0) ^ (y[i % y.length] || 0);
  return diff === 0;
}
async function pbkdf2(password, saltBytes, iterations, pepper) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(`${pepper}\0${password}`),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}
async function hashPassword(env, password) {
  if (!env.PASSWORD_PEPPER) throw new Error("PASSWORD_PEPPER \u672A\u8A2D\u5B9A");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS, env.PASSWORD_PEPPER);
  return { algo: "PBKDF2-SHA256", iterations: PBKDF2_ITERATIONS, salt: b64(salt), hash: b64(hash) };
}
async function verifyPassword(env, password, stored) {
  if (!env.PASSWORD_PEPPER || !stored) {
    await pbkdf2(password || "", new Uint8Array(16), PBKDF2_ITERATIONS, env.PASSWORD_PEPPER || "x");
    return false;
  }
  const hash = await pbkdf2(password, unb64(stored.salt), stored.iterations, env.PASSWORD_PEPPER);
  return constantTimeEqual(b64(hash), stored.hash);
}
var validUsername = (u) => /^[A-Za-z0-9_.-]{2,32}$/.test(u || "");
var validPassword = (p) => typeof p === "string" && p.length >= 10 && p.length <= 256;
async function getUser(env, username) {
  const raw = await env.APPS_KV.get(`user:${username}`);
  return raw ? JSON.parse(raw) : null;
}
async function listUsernames(env) {
  const raw = await env.APPS_KV.get("users:index");
  return raw ? JSON.parse(raw) : [];
}
async function saveUser(env, user) {
  await env.APPS_KV.put(`user:${user.username}`, JSON.stringify(user));
  const names = await listUsernames(env);
  if (!names.includes(user.username)) {
    names.push(user.username);
    await env.APPS_KV.put("users:index", JSON.stringify(names));
  }
}
async function removeUser(env, username) {
  await env.APPS_KV.delete(`user:${username}`);
  const names = (await listUsernames(env)).filter((n) => n !== username);
  await env.APPS_KV.put("users:index", JSON.stringify(names));
}
var publicUser = (u) => ({
  username: u.username,
  role: u.role,
  disabled: !!u.disabled,
  mustChangePassword: !!u.mustChangePassword,
  createdAt: u.createdAt,
  createdBy: u.createdBy,
  lastLoginAt: u.lastLoginAt || null,
  backupQuotaBytes: u.backupQuotaBytes || null
});
async function audit(env, actor, action, detail = {}) {
  const key = `audit:${(/* @__PURE__ */ new Date()).toISOString()}:${randomToken(6)}`;
  await env.APPS_KV.put(key, JSON.stringify({
    at: (/* @__PURE__ */ new Date()).toISOString(),
    actor,
    action,
    detail
  }), { expirationTtl: AUDIT_TTL });
}
function cookieValue(req, name) {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
async function createSession(env, user) {
  const token = randomToken(32);
  const ttl = user.role === "admin" ? ADMIN_SESSION_TTL : SESSION_TTL;
  const session = {
    username: user.username,
    role: user.role,
    sessionVersion: user.sessionVersion || 1,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    expiresAt: Date.now() + ttl * 1e3
  };
  await env.APPS_KV.put(
    `session:${await sha256Hex(token)}`,
    JSON.stringify(session),
    { expirationTtl: ttl }
  );
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ttl}`;
}
async function destroySession(req, env) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (token) await env.APPS_KV.delete(`session:${await sha256Hex(token)}`);
}
var clearCookies = () => [
  `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
  `${LEGACY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
];
async function legacyToken(env) {
  return sha256Hex("html-app-host:" + (env.UPLOAD_PASSWORD || ""));
}
var legacyEnabled = (env) => !!env.UPLOAD_PASSWORD && String(env.LEGACY_LOGIN || "on").toLowerCase() !== "off";
async function legacyPasswordOk(env, password) {
  return legacyEnabled(env) && typeof password === "string" && constantTimeEqual(password, env.UPLOAD_PASSWORD);
}
async function legacyCookie(env) {
  return `${LEGACY_COOKIE}=${await legacyToken(env)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`;
}
async function principal(req, env) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (token) {
    const raw = await env.APPS_KV.get(`session:${await sha256Hex(token)}`);
    if (raw) {
      const session = JSON.parse(raw);
      if (session.expiresAt > Date.now()) {
        const user = await getUser(env, session.username);
        if (user && !user.disabled && (user.sessionVersion || 1) === session.sessionVersion)
          return {
            username: user.username,
            role: user.role,
            legacy: false,
            mustChangePassword: !!user.mustChangePassword
          };
      }
    }
  }
  if (legacyEnabled(env)) {
    const legacy = cookieValue(req, LEGACY_COOKIE);
    if (legacy && constantTimeEqual(legacy, await legacyToken(env)))
      return { username: "(legacy)", role: "admin", legacy: true, mustChangePassword: false };
  }
  return null;
}
function csrfOk(req) {
  if (req.headers.get("x-requested-with") !== "fetch") return false;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(req.url).host) return false;
    } catch {
      return false;
    }
  }
  return true;
}
async function requireAuth(req, env, rid, { role = null, mutation = false } = {}) {
  if (mutation && !csrfOk(req))
    return { response: err("CSRF", "\u7F3A\u5C11\u5B89\u5168\u6A19\u982D\u6216\u4F86\u6E90\u4E0D\u7B26", 403, rid) };
  const p = await principal(req, env);
  if (!p) return { response: err("AUTH", "\u672A\u767B\u5165\u6216\u767B\u5165\u5DF2\u5931\u6548", 401, rid) };
  if (role === "admin" && p.role !== "admin")
    return { response: err("FORBIDDEN", "\u9700\u8981\u7BA1\u7406\u54E1\u6B0A\u9650", 403, rid) };
  return { principal: p };
}
var canAccessProject = (p, meta) => p.role === "admin" || meta.owner && meta.owner === p.username;
var clientIp = (req) => req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
async function rateLimitState(req, env, username) {
  const raw = await env.APPS_KV.get(`ratelimit:${clientIp(req)}:${username}`);
  if (!raw) return { locked: false };
  const rec = JSON.parse(raw);
  return { locked: rec.lockedUntil > Date.now(), retryAfterMs: rec.lockedUntil - Date.now() };
}
async function recordLoginFailure(req, env, username) {
  const key = `ratelimit:${clientIp(req)}:${username}`;
  const raw = await env.APPS_KV.get(key);
  const rec = raw ? JSON.parse(raw) : { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= MAX_FAILS) {
    rec.lockedUntil = Date.now() + LOCK_MS * Math.min(8, 2 ** (rec.count - MAX_FAILS));
  }
  await env.APPS_KV.put(key, JSON.stringify(rec), { expirationTtl: 3600 });
}
async function clearLoginFailures(req, env, username) {
  await env.APPS_KV.delete(`ratelimit:${clientIp(req)}:${username}`);
}

// workers/projects.js
var MAX_VERSIONS = 10;
async function getMeta(env, id) {
  const raw = await env.APPS_KV.get(`meta:${id}`);
  return raw ? JSON.parse(raw) : null;
}
var saveMeta = (env, meta) => env.APPS_KV.put(`meta:${meta.id}`, JSON.stringify(meta));
var currentVersion = (meta) => meta.versions ? meta.versions.find((v) => v.v === meta.currentVersion) : null;
function normalizeMeta(meta) {
  if (meta.versions) return meta;
  return {
    ...meta,
    owner: meta.owner || null,
    rev: meta.rev || 1,
    currentVersion: 1,
    updatedAt: meta.updatedAt || meta.createdAt,
    versions: [{
      v: 1,
      size: meta.size,
      sha256: meta.sha256,
      createdAt: meta.createdAt,
      by: null,
      note: "",
      iconSha: meta.iconSha || null,
      iconVersion: meta.icon ? 1 : null,
      iconBytes: meta.iconBytes || 0
    }]
  };
}
async function ensureMigrated(env, meta) {
  if (meta.versions) return meta;
  const html = await env.APPS_KV.get(`html:${meta.id}`);
  if (html) await env.APPS_KV.put(`html:${meta.id}:v1`, html);
  if (meta.icon) {
    for (const kind of ["icon180", "icon512"]) {
      const buf = await env.APPS_KV.get(`${kind}:${meta.id}`, "arrayBuffer");
      if (buf) await env.APPS_KV.put(`${kind}:${meta.id}:v1`, new Uint8Array(buf));
    }
  }
  const migrated = normalizeMeta(meta);
  await saveMeta(env, migrated);
  return migrated;
}
function publicMeta(meta, appsOrigin2) {
  const m = normalizeMeta(meta);
  const cur = currentVersion(m);
  return {
    id: m.id,
    title: m.title,
    owner: m.owner || null,
    url: `${appsOrigin2}/a/${m.id}`,
    iconUrl: `${appsOrigin2}/a/${m.id}/icon.png`,
    hasIcon: !!(cur && cur.iconSha),
    currentVersion: m.currentVersion,
    versionCount: m.versions.length,
    size: cur ? cur.size : m.size,
    rev: m.rev || 1,
    disabled: !!m.disabled,
    deleted: !!m.deleted,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt || m.createdAt,
    totalBytes: m.versions.reduce((s, v) => s + (v.size || 0) + (v.iconBytes || 0), 0)
  };
}
var publicVersions = (meta) => normalizeMeta(meta).versions.map((v) => ({ ...v, current: v.v === meta.currentVersion }));
async function writeVersionBlobs(env, id, v, html, icons) {
  await env.APPS_KV.put(`html:${id}:v${v}`, html);
  if (icons) {
    await env.APPS_KV.put(`icon180:${id}:v${v}`, icons.icon180Bytes);
    await env.APPS_KV.put(`icon512:${id}:v${v}`, icons.icon512Bytes);
  }
}
async function mirrorLegacy(env, id, html, icons) {
  await env.APPS_KV.put(`html:${id}`, html);
  if (icons) {
    await env.APPS_KV.put(`icon180:${id}`, icons.icon180Bytes);
    await env.APPS_KV.put(`icon512:${id}`, icons.icon512Bytes);
  }
}
async function pruneVersions(env, meta) {
  while (meta.versions.length > MAX_VERSIONS) {
    const idx = meta.versions.findIndex((v) => v.v !== meta.currentVersion);
    if (idx === -1) break;
    const [old] = meta.versions.splice(idx, 1);
    await env.APPS_KV.delete(`html:${meta.id}:v${old.v}`);
    if (old.iconVersion === old.v && !meta.versions.some((v) => v.iconVersion === old.v)) {
      await env.APPS_KV.delete(`icon180:${meta.id}:v${old.v}`);
      await env.APPS_KV.delete(`icon512:${meta.id}:v${old.v}`);
    }
  }
}
async function publishVersion(env, principal2, {
  id,
  existingMeta,
  html,
  fileSize,
  fileName,
  title,
  note,
  icons,
  expectedRev
}) {
  const sha = await sha256Hex(html);
  const iconSha = icons ? await sha256BytesHex(icons.icon180Bytes) : null;
  const iconBytes = icons ? icons.icon180Bytes.length + icons.icon512Bytes.length : 0;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (!existingMeta) {
    const meta2 = {
      id,
      title: title || extractTitle(html, (fileName || "Web App").replace(/\.html?$/i, "")),
      owner: principal2.legacy ? null : principal2.username,
      size: fileSize,
      sha256: sha,
      icon: !!icons,
      iconSha,
      currentVersion: 1,
      rev: 1,
      disabled: false,
      deleted: false,
      createdAt: now,
      updatedAt: now,
      versions: [{
        v: 1,
        size: fileSize,
        sha256: sha,
        createdAt: now,
        by: principal2.username,
        note: note || "",
        iconSha,
        iconVersion: icons ? 1 : null,
        iconBytes
      }]
    };
    await writeVersionBlobs(env, id, 1, html, icons);
    await mirrorLegacy(env, id, html, icons);
    await saveMeta(env, meta2);
    const back2 = await env.APPS_KV.get(`html:${id}:v1`);
    if (!back2 || await sha256Hex(back2) !== sha) throw new Error("STORE_VERIFY");
    await audit(env, principal2.username, "project.create", { id, title: meta2.title });
    return meta2;
  }
  let meta = await ensureMigrated(env, existingMeta);
  if (expectedRev != null && Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT");
    e.code = "CONFLICT";
    throw e;
  }
  const prev = currentVersion(meta);
  const v = Math.max(...meta.versions.map((x) => x.v)) + 1;
  const version = {
    v,
    size: fileSize,
    sha256: sha,
    createdAt: now,
    by: principal2.username,
    note: note || "",
    iconSha: icons ? iconSha : prev ? prev.iconSha : null,
    iconVersion: icons ? v : prev ? prev.iconVersion : null,
    iconBytes: icons ? iconBytes : 0
  };
  await writeVersionBlobs(env, id, v, html, icons);
  const back = await env.APPS_KV.get(`html:${id}:v${v}`);
  if (!back || await sha256Hex(back) !== sha) throw new Error("STORE_VERIFY");
  meta.versions.push(version);
  meta.currentVersion = v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = now;
  meta.size = fileSize;
  meta.sha256 = sha;
  meta.icon = !!version.iconSha;
  meta.iconSha = version.iconSha;
  if (title) meta.title = title;
  await pruneVersions(env, meta);
  await saveMeta(env, meta);
  await mirrorLegacy(env, id, html, icons);
  await audit(env, principal2.username, "project.update", { id, version: v });
  return meta;
}
async function rollbackVersion(env, principal2, meta, version, expectedRev) {
  meta = await ensureMigrated(env, meta);
  if (expectedRev != null && Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT");
    e.code = "CONFLICT";
    throw e;
  }
  const target = meta.versions.find((v) => v.v === Number(version));
  if (!target) return null;
  const html = await env.APPS_KV.get(`html:${meta.id}:v${target.v}`);
  if (!html) return null;
  meta.currentVersion = target.v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.size = target.size;
  meta.sha256 = target.sha256;
  meta.icon = !!target.iconSha;
  meta.iconSha = target.iconSha;
  await saveMeta(env, meta);
  await env.APPS_KV.put(`html:${meta.id}`, html);
  if (target.iconVersion) {
    for (const kind of ["icon180", "icon512"]) {
      const buf = await env.APPS_KV.get(`${kind}:${meta.id}:v${target.iconVersion}`, "arrayBuffer");
      if (buf) await env.APPS_KV.put(`${kind}:${meta.id}`, new Uint8Array(buf));
    }
  }
  await audit(env, principal2.username, "project.rollback", { id: meta.id, version: target.v });
  return meta;
}
async function deleteProject(env, principal2, meta) {
  meta = normalizeMeta(meta);
  for (const v of meta.versions) {
    await env.APPS_KV.delete(`html:${meta.id}:v${v.v}`);
    await env.APPS_KV.delete(`icon180:${meta.id}:v${v.v}`);
    await env.APPS_KV.delete(`icon512:${meta.id}:v${v.v}`);
  }
  await env.APPS_KV.delete(`html:${meta.id}`);
  await env.APPS_KV.delete(`icon180:${meta.id}`);
  await env.APPS_KV.delete(`icon512:${meta.id}`);
  meta.deleted = true;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  await saveMeta(env, meta);
  await audit(env, principal2.username, "project.delete", { id: meta.id });
  return meta;
}
async function listProjects(env, principal2, appsOrigin2) {
  const listed = await env.APPS_KV.list({ prefix: "meta:", limit: 1e3 });
  const out = [];
  for (const key of listed.keys) {
    const raw = await env.APPS_KV.get(key.name);
    if (!raw) continue;
    const meta = JSON.parse(raw);
    if (meta.deleted) continue;
    if (!canAccessProject(principal2, meta)) continue;
    out.push(publicMeta(meta, appsOrigin2));
  }
  out.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return out;
}
async function storageStats(env) {
  const listed = await env.APPS_KV.list({ prefix: "meta:", limit: 1e3 });
  let projects = 0, versions = 0, htmlBytes = 0, iconBytes = 0;
  const byOwner = {};
  for (const key of listed.keys) {
    const raw = await env.APPS_KV.get(key.name);
    if (!raw) continue;
    const meta = normalizeMeta(JSON.parse(raw));
    if (meta.deleted) continue;
    projects++;
    let ownerBytes = 0;
    for (const v of meta.versions) {
      versions++;
      htmlBytes += v.size || 0;
      iconBytes += v.iconBytes || 0;
      ownerBytes += (v.size || 0) + (v.iconBytes || 0);
    }
    const owner = meta.owner || "(legacy)";
    byOwner[owner] = (byOwner[owner] || 0) + ownerBytes;
  }
  return {
    projects,
    versions,
    htmlBytes,
    iconBytes,
    totalBytes: htmlBytes + iconBytes,
    quotaBytes: 1024 * 1024 * 1024,
    byOwner,
    note: "\u4F30\u7B97\u503C\uFF1A\u4F9D meta \u8A18\u9304\u52A0\u7E3D\uFF0C\u4E0D\u542B KV \u5167\u90E8\u958B\u92B7\u8207\u5176\u4ED6\u7528\u9014 key"
  };
}

// workers/ui.js
function renderPage(nonce, config) {
  return PAGE.replaceAll("__NONCE__", nonce).replace("__CONFIG__", JSON.stringify(config).replaceAll("<", "\\u003c"));
}
var PAGE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070A12">
<title>HTML-to-App \u7BA1\u7406</title>
<style nonce="__NONCE__">
:root{--bg:#070A12;--line:rgba(255,255,255,.14);--text:#E8EDF7;--muted:#9AA7BF;--accent:#4C8DFF;--danger:#FF6B6B;--ok:#3ECF8E;--warn:#FFB340;
--glass:rgba(255,255,255,.07);--glass-strong:rgba(20,26,40,.55);--card:linear-gradient(160deg,rgba(255,255,255,.09),rgba(255,255,255,.04));
--hi:inset 0 1px 0 rgba(255,255,255,.28);--shadow:0 18px 44px rgba(0,0,0,.42)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
body{margin:0;font-family:-apple-system,"PingFang TC",sans-serif;background:var(--bg);color:var(--text);min-height:100dvh}
.aurora{position:fixed;inset:-20%;z-index:-1;pointer-events:none;overflow:hidden}
.aurora i{position:absolute;border-radius:50%;filter:blur(70px);opacity:.55;will-change:transform}
.aurora i:nth-child(1){width:55vw;height:55vw;left:-10vw;top:-14vw;background:#2B5CFF;animation:drift1 26s ease-in-out infinite alternate}
.aurora i:nth-child(2){width:48vw;height:48vw;right:-14vw;top:22vh;background:#7A3CFF;animation:drift2 32s ease-in-out infinite alternate}
.aurora i:nth-child(3){width:40vw;height:40vw;left:18vw;bottom:-18vw;background:#0E7C86;animation:drift1 38s ease-in-out infinite alternate-reverse}
@keyframes drift1{to{transform:translate(6vw,4vh) scale(1.12)}}
@keyframes drift2{to{transform:translate(-5vw,6vh) scale(.92)}}
header{position:sticky;top:12px;z-index:20;display:flex;align-items:center;gap:10px;margin:calc(10px + env(safe-area-inset-top)) 14px 0;padding:13px 18px;border-radius:22px;
background:var(--glass-strong);border:1px solid var(--line);box-shadow:var(--hi),var(--shadow);
-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%)}
header h1{font-size:18px;margin:0;letter-spacing:.02em}
header .who{margin-left:auto;color:var(--muted);font-size:13px}
main{max-width:880px;margin:0 auto;padding:18px 16px 130px}
.card{background:var(--card);border:1px solid var(--line);border-radius:24px;padding:18px;margin-bottom:14px;box-shadow:var(--hi),0 10px 30px rgba(0,0,0,.3)}
.card.glass{background:var(--glass-strong);-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%);box-shadow:var(--hi),var(--shadow)}
.login-wrap{max-width:430px;margin:6vh auto 0}
input,select,textarea{width:100%;font-size:16px;padding:13px 14px;border-radius:16px;border:1px solid var(--line);
background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.05));color:var(--text);margin:6px 0;box-shadow:var(--hi);outline:none}
input:focus,select:focus,textarea:focus{border-color:rgba(120,175,255,.8);box-shadow:var(--hi),0 0 0 3px rgba(76,141,255,.25)}
label{font-size:13px;color:var(--muted);display:block;margin-top:12px}
button{font-size:15px;padding:11px 16px;border-radius:16px;border:1px solid var(--line);
background:linear-gradient(160deg,rgba(255,255,255,.13),rgba(255,255,255,.05));color:var(--text);cursor:pointer;box-shadow:var(--hi);
transition:transform .16s ease,background .16s ease}
button:active{transform:scale(.96)}
button.primary{background:linear-gradient(160deg,rgba(110,168,255,.95),rgba(56,118,255,.9));border-color:rgba(160,200,255,.6);color:#fff;font-weight:700;width:100%;padding:14px}
button.danger{color:var(--danger)}button.small{padding:8px 12px;font-size:13px;border-radius:12px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.muted{color:var(--muted);font-size:13px}.err{color:var(--danger);font-size:14px;min-height:20px}
.ok{color:var(--ok)}a{color:#8FBCFF;word-break:break-all}
.proj{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.proj img{width:56px;height:56px;border-radius:16px;flex:0 0 auto;background:rgba(255,255,255,.08);box-shadow:var(--hi)}
.proj .grow{flex:1 1 180px;min-width:0}
.proj .grow .muted{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.proj .actions{flex:1 1 100%;display:flex;gap:8px;flex-wrap:wrap}.proj .title{font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.badge{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted);background:rgba(255,255,255,.06)}
.badge.off{color:var(--warn);border-color:rgba(255,179,64,.55)}
nav.tabs{position:fixed;left:14px;right:14px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:20;display:flex;gap:4px;padding:7px;border-radius:999px;
background:var(--glass-strong);border:1px solid var(--line);box-shadow:var(--hi),var(--shadow);
-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%)}
nav.tabs button{flex:1;background:none;border:none;box-shadow:none;color:var(--muted);padding:10px 2px;font-size:13px;border-radius:999px;white-space:nowrap}
nav.tabs button.active{color:#fff;font-weight:700;background:linear-gradient(160deg,rgba(255,255,255,.24),rgba(255,255,255,.1));box-shadow:var(--hi)}
#fab{position:fixed;right:18px;bottom:calc(96px + env(safe-area-inset-bottom));width:60px;height:60px;border-radius:50%;z-index:21;
background:linear-gradient(160deg,rgba(140,190,255,.85),rgba(56,118,255,.75));color:#fff;font-size:30px;border:1px solid rgba(190,220,255,.7);
box-shadow:var(--hi),0 14px 34px rgba(56,118,255,.5);-webkit-backdrop-filter:blur(14px) saturate(180%);backdrop-filter:blur(14px) saturate(180%)}
.gauge{height:12px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,0,0,.4)}
.gauge>div{height:100%;background:linear-gradient(90deg,var(--accent),#9CC4FF);border-radius:999px}
.stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.stat{background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.04));border:1px solid var(--line);border-radius:18px;padding:14px;box-shadow:var(--hi)}
.stat b{font-size:22px;display:block}
.timeline{border-left:2px solid var(--line);margin-left:8px;padding-left:18px}
.timeline .ver{position:relative;padding:10px 0}
.timeline .ver::before{content:"";position:absolute;left:-25px;top:16px;width:12px;height:12px;border-radius:50%;background:#1A2130;border:2px solid var(--muted)}
.timeline .ver.current::before{background:var(--accent);border-color:var(--accent)}
h2{font-size:17px;margin:4px 0 12px}h3{font-size:15px;margin:16px 0 8px}
.banner{margin:12px 14px 0;padding:12px 16px;border-radius:18px;color:#FFD9A0;font-size:14px;
background:rgba(255,179,64,.14);border:1px solid rgba(255,179,64,.45);box-shadow:var(--hi);
-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%)}
.maint-wrap{max-width:440px;margin:8vh auto 0;text-align:center}
.maint-gear{font-size:56px;color:var(--warn);line-height:1.1}
.switch-row{display:flex;align-items:center;gap:10px;margin:12px 0}
.switch-row input{width:auto;margin:0;transform:scale(1.35)}
@media(min-width:760px){nav.tabs{left:50%;right:auto;transform:translateX(-50%);width:min(880px,calc(100% - 28px))}}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){
header,nav.tabs,.card.glass,.banner{background:rgba(17,22,34,.97)}
}
@media(prefers-reduced-transparency:reduce){
header,nav.tabs,.card,.card.glass,.banner,input,select,textarea,button{background:#131926;-webkit-backdrop-filter:none;backdrop-filter:none}
.aurora{display:none}
}
@media(prefers-reduced-motion:reduce){
.aurora i{animation:none}button{transition:none}
}
</style></head>
<body>
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
<header><h1>HTML-to-App</h1><span class="badge" id="role-badge" hidden></span><span class="who" id="who"></span></header>
<div id="banner"></div>
<main id="app"></main>
<nav class="tabs" id="tabs" hidden></nav>
<button id="fab" hidden aria-label="\u4E0A\u50B3\u65B0\u5C08\u6848">\uFF0B</button>
<script nonce="__NONCE__">
"use strict";
const CONFIG = __CONFIG__;
const app = document.getElementById("app");
const tabsEl = document.getElementById("tabs");
const fab = document.getElementById("fab");
let me = null, projects = [], currentTab = "projects";

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function btn(label, cls, onclick) {
  const b = el("button", cls || "", label);
  b.type = "button"; b.onclick = onclick; return b;
}
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { "x-requested-with": "fetch", ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data.error && data.error.message) || ("HTTP " + r.status));
  return data;
}
const apiJson = (path, method, body) => api(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
const fmtBytes = (n) => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
const fmtTime = (s) => s ? new Date(s).toLocaleString("zh-TW", { hour12: false }) : "-";

let maint = null;
async function boot() {
  const status = await api("/api/bootstrap-status").catch(() => ({}));
  maint = status.maintenance || null;
  try { me = (await api("/api/me")).principal; }
  catch {
    if (maint && maint.active && !status.needsSetup) return renderMaintenance();
    return renderLogin(status);
  }
  if (maint && maint.active && me.role !== "admin") return renderMaintenance();
  if (maint && maint.active && me.role === "admin") {
    const b = el("div", "banner", "\u26A0\uFE0F \u7DAD\u8B77\u6A21\u5F0F\u958B\u555F\u4E2D\uFF1A\u4E00\u822C\u4F7F\u7528\u8005\u76EE\u524D\u7121\u6CD5\u5B58\u53D6\u5F8C\u53F0\uFF0C\u8A18\u5F97\u7DAD\u8B77\u5B8C\u5230\u7E3D\u89BD\u95DC\u9589\u3002");
    document.getElementById("banner").replaceChildren(b);
  }
  document.getElementById("who").textContent = me.username;
  const badge = document.getElementById("role-badge");
  badge.hidden = false; badge.textContent = me.legacy ? "\u820A\u5BC6\u78BC" : me.role;
  renderTabs();
  if (me.mustChangePassword) return renderSettings("\u9996\u6B21\u767B\u5165\u8ACB\u5148\u8B8A\u66F4\u5BC6\u78BC");
  showTab(location.pathname === "/admin" && me.role === "admin" ? "overview" : "projects");
}

function renderTabs() {
  tabsEl.hidden = false; fab.hidden = false;
  fab.onclick = () => showTab("upload");
  const defs = [["projects", "\u{1F4F1} \u5C08\u6848"], ["upload", "\u2B06\uFE0F \u4E0A\u50B3"], ["backups", "\u{1F4BE} \u5099\u4EFD"]];
  if (me.role === "admin") defs.push(["overview", "\u{1F4CA} \u7E3D\u89BD"], ["accounts", "\u{1F465} \u5E33\u865F"]);
  defs.push(["settings", "\u2699\uFE0F \u8A2D\u5B9A"]);
  tabsEl.replaceChildren(...defs.map(([id, label]) => {
    const b = btn(label, id === currentTab ? "active" : "", () => showTab(id));
    b.dataset.tab = id; return b;
  }));
}
function showTab(id) {
  currentTab = id;
  for (const b of tabsEl.children) b.className = b.dataset.tab === id ? "active" : "";
  ({ projects: renderProjects, upload: renderUpload, backups: renderBackups, overview: renderOverview,
     accounts: renderAccounts, settings: () => renderSettings() })[id]();
  window.scrollTo(0, 0);
}

// ---------- \u767B\u5165 / \u521D\u59CB\u8A2D\u5B9A ----------
async function renderLogin(status) {
  tabsEl.hidden = true; fab.hidden = true;
  status = status || await api("/api/bootstrap-status").catch(() => ({}));
  const card = el("div", "card glass login-wrap");
  if (status.needsSetup) {
    card.append(el("h2", "", "\u5EFA\u7ACB\u7B2C\u4E00\u500B\u7BA1\u7406\u54E1\u5E33\u865F"),
      el("p", "muted", "\u7528\u73FE\u6709\u4E0A\u50B3\u5BC6\u78BC\u9A57\u8B49\u8EAB\u5206\uFF0C\u5EFA\u7ACB\u5F8C\u5373\u4EE5\u5E33\u865F\u5BC6\u78BC\u767B\u5165\u3002\u5E33\u865F\u53EA\u80FD\u7531\u7BA1\u7406\u54E1\u5728\u5F8C\u53F0\u65B0\u589E\uFF0C\u4E0D\u958B\u653E\u8A3B\u518A\u3002"));
    const legacy = el("input"); legacy.type = "password"; legacy.placeholder = "\u73FE\u6709\u4E0A\u50B3\u5BC6\u78BC"; legacy.autocomplete = "current-password";
    const user = el("input"); user.placeholder = "\u7BA1\u7406\u54E1\u5E33\u865F\uFF08\u82F1\u6578/._-\uFF0C2-32 \u5B57\uFF09"; user.autocomplete = "username";
    const pw = el("input"); pw.type = "password"; pw.placeholder = "\u65B0\u5BC6\u78BC\uFF08\u81F3\u5C11 10 \u5B57\uFF09"; pw.autocomplete = "new-password";
    const errBox = el("div", "err");
    card.append(legacy, user, pw, errBox, btn("\u5EFA\u7ACB\u7BA1\u7406\u54E1\u4E26\u767B\u5165", "primary", async () => {
      try {
        await apiJson("/api/setup", "POST", { legacyPassword: legacy.value, username: user.value.trim(), password: pw.value });
        boot();
      } catch (e) { errBox.textContent = e.message; }
    }));
  } else {
    card.append(el("h2", "", "\u767B\u5165"));
    const user = el("input"); user.placeholder = "\u5E33\u865F"; user.autocomplete = "username";
    const pw = el("input"); pw.type = "password"; pw.placeholder = "\u5BC6\u78BC"; pw.autocomplete = "current-password";
    const errBox = el("div", "err");
    const doLogin = async () => {
      try { await apiJson("/api/login", "POST", { username: user.value.trim(), password: pw.value }); boot(); }
      catch (e) { errBox.textContent = e.message; }
    };
    pw.onkeydown = (e) => { if (e.key === "Enter") doLogin(); };
    card.append(user, pw, errBox, btn("\u767B\u5165", "primary", doLogin));
    if (status.legacyEnabled) {
      const legacyPw = el("input"); legacyPw.type = "password"; legacyPw.placeholder = "\u820A\u4E0A\u50B3\u5BC6\u78BC\uFF08\u9077\u79FB\u671F\uFF09";
      card.append(el("h3", "", "\u820A\u5BC6\u78BC\u767B\u5165"), legacyPw, btn("\u4EE5\u820A\u5BC6\u78BC\u767B\u5165", "", async () => {
        try { await apiJson("/login", "POST", { password: legacyPw.value }); boot(); }
        catch (e) { errBox.textContent = e.message; }
      }));
    }
  }
  app.replaceChildren(card);
}

// ---------- \u5C08\u6848\u6E05\u55AE ----------
async function renderProjects() {
  app.replaceChildren(el("p", "muted", "\u8F09\u5165\u4E2D\u2026"));
  try { projects = (await api("/api/projects")).projects; }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const search = el("input"); search.placeholder = "\u{1F50D} \u641C\u5C0B\u5C08\u6848\u540D\u7A31\u6216\u64C1\u6709\u8005";
  const list = el("div");
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = projects.filter((p) => !q || p.title.toLowerCase().includes(q) || (p.owner || "").toLowerCase().includes(q));
    list.replaceChildren(...(rows.length ? rows.map(projectCard) : [el("div", "card", "\u5C1A\u7121\u5C08\u6848\uFF0C\u9EDE\u53F3\u4E0B \uFF0B \u4E0A\u50B3\u7B2C\u4E00\u500B HTML\u3002")]));
  };
  search.oninput = draw;
  app.replaceChildren(el("h2", "", "\u5C08\u6848\uFF08" + projects.length + "\uFF09"), search, list);
  draw();
}
function projectCard(p) {
  const card = el("div", "card proj");
  const img = el("img"); img.src = p.iconUrl; img.alt = "";
  const grow = el("div", "grow");
  const titleRow = el("div", "row");
  titleRow.append(el("span", "title", p.title));
  if (p.disabled) titleRow.append(el("span", "badge off", "\u5DF2\u505C\u7528"));
  grow.append(titleRow, el("div", "muted",
    "v" + p.currentVersion + " \xB7 " + fmtBytes(p.size) + " \xB7 " + (p.owner || "\u820A\u5C08\u6848") + " \xB7 " + fmtTime(p.updatedAt)));
  const actions = el("div", "actions");
  const open = btn("\u958B\u555F", "small", () => window.open(p.url, "_blank"));
  const copy = btn("\u8907\u88FD\u9023\u7D50", "small", async () => { await navigator.clipboard.writeText(p.url); copy.textContent = "\u5DF2\u8907\u88FD"; });
  const detail = btn("\u7248\u672C", "small", () => renderDetail(p));
  const dl = btn("\u4E0B\u8F09 HTML", "small", () => { location.href = "/api/projects/" + p.id + "/download"; });
  actions.append(open, copy, dl, detail);
  card.append(img, grow, actions);
  return card;
}

// ---------- \u5C08\u6848\u8A73\u60C5 / \u7248\u672C ----------
async function renderDetail(p) {
  app.replaceChildren(el("p", "muted", "\u8F09\u5165\u4E2D\u2026"));
  let d;
  try { d = await api("/api/projects/" + p.id); }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const proj = d.project;
  const head = el("div", "card");
  const img = el("img"); img.src = proj.iconUrl; img.width = 56; img.height = 56; img.style.borderRadius = "14px";
  const link = el("a", "", proj.url); link.href = proj.url; link.target = "_blank";
  const errBox = el("div", "err");
  const titleInput = el("input"); titleInput.value = proj.title;
  const row = el("div", "row");
  row.append(
    btn("\u2190 \u8FD4\u56DE", "small", () => showTab("projects")),
    btn("\u66F4\u65B0\u65B0\u7248", "small", () => renderUpload(proj)),
    btn(proj.disabled ? "\u555F\u7528" : "\u505C\u7528", "small", async () => {
      try { await apiJson("/api/projects/" + proj.id, "PATCH", { disabled: !proj.disabled, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }),
    btn("\u4E0B\u8F09 HTML", "small", () => { location.href = "/api/projects/" + proj.id + "/download"; }),
    btn("\u5099\u4EFD\u6B64\u5C08\u6848", "small", async () => {
      const includeVersions = confirm("\u5099\u4EFD\u300C" + proj.title + "\u300D\u5230\u500B\u4EBA\u5099\u4EFD\u7A7A\u9593\uFF0810MB \u914D\u984D\uFF09\uFF1F\\n\u6309\u78BA\u5B9A = \u542B\u5168\u90E8\u7248\u672C\uFF1B\u6309\u53D6\u6D88 = \u53EA\u5099\u76EE\u524D\u7248\u672C\u3002");
      try {
        const d = await apiJson("/api/backups", "POST", { projectId: proj.id, includeVersions });
        alert("\u5099\u4EFD\u5B8C\u6210\uFF0C\u7528\u91CF " + fmtBytes(d.usedBytes) + " / " + fmtBytes(d.quotaBytes));
      } catch (e) { errBox.textContent = e.message; }
    }),
    btn("\u522A\u9664\u5C08\u6848", "small danger", async () => {
      if (!confirm("\u78BA\u5B9A\u522A\u9664\u300C" + proj.title + "\u300D\uFF1F\u6240\u6709\u7248\u672C\u5C07\u4E00\u4F75\u522A\u9664\uFF0C\u9023\u7D50\u5931\u6548\u3002")) return;
      try { await api("/api/projects/" + proj.id, { method: "DELETE" }); showTab("projects"); }
      catch (e) { errBox.textContent = e.message; }
    }));
  head.append(img, el("h2", "", proj.title), link,
    el("p", "muted", "\u64C1\u6709\u8005 " + (proj.owner || "\u820A\u5C08\u6848") + " \xB7 \u5EFA\u7ACB " + fmtTime(proj.createdAt) + " \xB7 \u7E3D\u91CF " + fmtBytes(proj.totalBytes)),
    el("label", "", "\u540D\u7A31\uFF08\u6539\u540D\u5F8C\u4E3B\u756B\u9762\u5716\u793A\u9700\u91CD\u65B0\u52A0\u5165\u624D\u6703\u66F4\u65B0\uFF09"), titleInput,
    btn("\u5132\u5B58\u540D\u7A31", "small", async () => {
      try { await apiJson("/api/projects/" + proj.id, "PATCH", { title: titleInput.value, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }), errBox, row);

  const tl = el("div", "card");
  tl.append(el("h2", "", "\u7248\u672C\u6B77\u53F2\uFF08\u4FDD\u7559\u6700\u8FD1 10 \u7248\uFF09"));
  const timeline = el("div", "timeline");
  for (const v of [...d.versions].reverse()) {
    const row = el("div", "ver" + (v.current ? " current" : ""));
    row.append(el("div", "", "v" + v.v + (v.current ? "\uFF08\u76EE\u524D\u7248\u672C\uFF09" : "") + (v.note ? " \xB7 " + v.note : "")),
      el("div", "muted", fmtTime(v.createdAt) + " \xB7 " + fmtBytes(v.size) + " \xB7 " + (v.by || "-") + " \xB7 sha " + (v.sha256 || "").slice(0, 8)));
    if (!v.current) row.append(btn("\u56DE\u6EFE\u5230\u6B64\u7248", "small", async () => {
      if (!confirm("\u56DE\u6EFE\u5230 v" + v.v + "\uFF1F\u9023\u7D50\u4E0D\u8B8A\uFF0C\u5167\u5BB9\u63DB\u56DE\u8A72\u7248\u3002")) return;
      try { await apiJson("/api/projects/" + proj.id + "/rollback", "POST", { version: v.v, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }));
    timeline.append(row);
  }
  tl.append(timeline);
  app.replaceChildren(head, tl);
}

// ---------- \u4E0A\u50B3 ----------
async function renderUpload(target) {
  if (!projects.length) projects = (await api("/api/projects").catch(() => ({ projects: [] }))).projects;
  const card = el("div", "card");
  card.append(el("h2", "", target ? "\u66F4\u65B0\u300C" + target.title + "\u300D" : "\u4E0A\u50B3 HTML"));
  const select = el("select");
  const optNew = el("option", "", "\uFF0B \u65B0\u5C08\u6848"); optNew.value = "";
  select.append(optNew, ...projects.map((p) => {
    const o = el("option", "", "\u66F4\u65B0\uFF1A" + p.title + "\uFF08v" + p.currentVersion + "\uFF09");
    o.value = p.id; o.dataset.rev = p.rev; return o;
  }));
  if (target) select.value = target.id;
  const file = el("input"); file.type = "file"; file.accept = ".html,.htm,text/html";
  const title = el("input"); title.placeholder = "\u81EA\u8A02\u540D\u7A31\uFF08\u9078\u586B\uFF0C\u7559\u7A7A\u7528 <title>\uFF09";
  const note = el("input"); note.placeholder = "\u7248\u672C\u5099\u8A3B\uFF08\u9078\u586B\uFF09";
  const icon = el("input"); icon.type = "file"; icon.accept = "image/*";
  const bg = el("input"); bg.type = "color"; bg.value = "#111111"; bg.style.width = "80px";
  const prev = el("img"); prev.width = 72; prev.height = 72; prev.style.borderRadius = "16px"; prev.hidden = true;
  const out = el("div"); const errBox = el("div", "err");
  let iconBlobs = null;
  async function normalizeIcon(f, bgColor) {
    const bmp = await createImageBitmap(f).catch(() => null);
    let img = bmp;
    if (!img) img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
    const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2;
    const make = (size) => new Promise((r) => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d"); x.fillStyle = bgColor; x.fillRect(0, 0, size, size);
      x.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      c.toBlob(r, "image/png");
    });
    return { icon180: await make(180), icon512: await make(512) };
  }
  const refreshIcon = async () => {
    const f = icon.files[0];
    if (!f) { iconBlobs = null; prev.hidden = true; return; }
    try {
      iconBlobs = await normalizeIcon(f, bg.value);
      prev.src = URL.createObjectURL(iconBlobs.icon180); prev.hidden = false;
    } catch { iconBlobs = null; prev.hidden = true; errBox.textContent = "\u5716\u6A19\u8B80\u53D6\u5931\u6557\uFF0C\u8ACB\u6539\u9078 JPG/PNG"; }
  };
  icon.onchange = refreshIcon; bg.onchange = refreshIcon;
  const go = btn(target ? "\u4E0A\u50B3\u65B0\u7248" : "\u4E0A\u50B3\u4E26\u7522\u751F\u9023\u7D50", "primary", async () => {
    errBox.textContent = ""; out.replaceChildren();
    if (!file.files[0]) { errBox.textContent = "\u8ACB\u5148\u9078\u64C7 HTML \u6A94\u6848"; return; }
    go.disabled = true; go.textContent = "\u4E0A\u50B3\u4E2D\u2026";
    try {
      const fd = new FormData();
      fd.append("file", file.files[0]);
      if (select.value) {
        fd.append("projectId", select.value);
        fd.append("expectedRev", select.selectedOptions[0].dataset.rev || "");
      }
      if (title.value.trim()) fd.append("title", title.value.trim());
      if (note.value.trim()) fd.append("note", note.value.trim());
      if (iconBlobs) { fd.append("icon180", iconBlobs.icon180, "icon.png"); fd.append("icon512", iconBlobs.icon512, "icon-512.png"); }
      const d = await api("/upload", { method: "POST", body: fd });
      const link = el("a", "", d.url); link.href = d.url; link.target = "_blank";
      out.append(el("p", "ok", "\u5B8C\u6210\uFF08v" + d.version + "\uFF09\uFF1A"), link,
        el("p", "muted", "\u7528 Safari \u958B\u555F\u5F8C\uFF0C\u5206\u4EAB \u2192 \u52A0\u5165\u4E3B\u756B\u9762\u3002" +
          (d.warnings && d.warnings.length ? " \u8B66\u544A\uFF1A\u5F15\u7528\u672C\u6A5F\u76F8\u5C0D\u8DEF\u5F91\uFF08" + d.warnings.join(", ") + "\uFF09\uFF0C\u55AE\u6A94\u7121\u6CD5\u5305\u542B\u3002" : "")));
      projects = [];
    } catch (e) { errBox.textContent = e.message; }
    go.disabled = false; go.textContent = target ? "\u4E0A\u50B3\u65B0\u7248" : "\u4E0A\u50B3\u4E26\u7522\u751F\u9023\u7D50";
  });
  card.append(el("label", "", "\u76EE\u6A19"), select,
    el("label", "", "HTML \u6A94\u6848\uFF08\u4E0A\u9650 2MB\uFF09"), file,
    el("label", "", "\u540D\u7A31"), title,
    el("label", "", "\u7248\u672C\u5099\u8A3B"), note,
    el("label", "", "\u81EA\u8A02\u5716\u6A19\uFF08\u9078\u586B\uFF0C\u66F4\u65B0\u6642\u7559\u7A7A\u6CBF\u7528\u820A\u5716\u6A19\uFF09"), icon,
    el("label", "", "\u5716\u6A19\u80CC\u666F\u8272"), bg, prev, errBox, go, out);
  app.replaceChildren(card);
}

// ---------- \u7E3D\u89BD ----------
async function renderOverview() {
  app.replaceChildren(el("p", "muted", "\u8F09\u5165\u4E2D\u2026"));
  let s, audit;
  try {
    s = (await api("/api/admin/stats")).stats;
    audit = (await api("/api/admin/audit")).events;
  } catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const pct = Math.min(100, s.totalBytes / s.quotaBytes * 100);
  const card = el("div", "card");
  const gauge = el("div", "gauge"); const fill = el("div"); fill.style.width = Math.max(pct, 0.5) + "%"; gauge.append(fill);
  const grid = el("div", "stat-grid");
  for (const [label, value] of [["\u5C08\u6848", s.projects], ["\u7248\u672C\u7E3D\u6578", s.versions],
      ["HTML \u7E3D\u91CF", fmtBytes(s.htmlBytes)], ["\u5716\u6A19\u7E3D\u91CF", fmtBytes(s.iconBytes)]]) {
    const st = el("div", "stat"); st.append(el("b", "", String(value)), el("span", "muted", label)); grid.append(st);
  }
  card.append(el("h2", "", "\u5132\u5B58\u7A7A\u9593"), gauge,
    el("p", "muted", fmtBytes(s.totalBytes) + " / 1 GB\uFF08" + pct.toFixed(2) + "%\uFF09\xB7 " + s.note), grid,
    el("h3", "", "\u5404\u4F7F\u7528\u8005\u7528\u91CF"),
    ...Object.entries(s.byOwner).map(([o, b]) => el("div", "row", o + "\uFF1A" + fmtBytes(b))));
  const auditCard = el("div", "card");
  auditCard.append(el("h2", "", "\u6700\u8FD1\u6D3B\u52D5"),
    ...(audit.length ? audit.map((e) => el("div", "muted", fmtTime(e.at) + " \xB7 " + e.actor + " \xB7 " + e.action)) : [el("p", "muted", "\u5C1A\u7121\u7D00\u9304")]));
  app.replaceChildren(card, await adminBackupsCard(), await systemBackupCard(), await maintenanceCard(), auditCard);
}

// ---------- \u5E33\u865F\u7BA1\u7406 ----------
async function renderAccounts() {
  app.replaceChildren(el("p", "muted", "\u8F09\u5165\u4E2D\u2026"));
  let users;
  try { users = (await api("/api/admin/users")).users; }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const errBox = el("div", "err");
  const create = el("div", "card");
  const uName = el("input"); uName.placeholder = "\u65B0\u5E33\u865F\uFF08\u82F1\u6578/._-\uFF09";
  const uPw = el("input"); uPw.type = "password"; uPw.placeholder = "\u81E8\u6642\u5BC6\u78BC\uFF08\u81F3\u5C11 10 \u5B57\uFF09";
  const uRole = el("select");
  for (const r of ["user", "admin"]) { const o = el("option", "", r); o.value = r; uRole.append(o); }
  create.append(el("h2", "", "\u65B0\u589E\u5E33\u865F\uFF08\u4E0D\u958B\u653E\u8A3B\u518A\uFF09"), uName, uPw, uRole,
    btn("\u5EFA\u7ACB\u5E33\u865F", "primary", async () => {
      try {
        await apiJson("/api/admin/users", "POST", { username: uName.value.trim(), password: uPw.value, role: uRole.value });
        renderAccounts();
      } catch (e) { errBox.textContent = e.message; }
    }), errBox);
  const list = el("div", "card");
  list.append(el("h2", "", "\u5E33\u865F\uFF08" + users.length + "\uFF09"));
  for (const u of users) {
    const row = el("div", "row");
    row.append(el("b", "", u.username), el("span", "badge", u.role),
      ...(u.disabled ? [el("span", "badge off", "\u5DF2\u505C\u7528")] : []),
      el("span", "muted", "\u6700\u5F8C\u767B\u5165 " + fmtTime(u.lastLoginAt)));
    const actions = el("div", "row");
    actions.append(
      btn(u.disabled ? "\u555F\u7528" : "\u505C\u7528", "small", async () => {
        try { await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH", { disabled: !u.disabled }); renderAccounts(); }
        catch (e) { errBox.textContent = e.message; }
      }),
      btn(u.role === "admin" ? "\u964D\u70BA user" : "\u5347\u70BA admin", "small", async () => {
        try { await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH", { role: u.role === "admin" ? "user" : "admin" }); renderAccounts(); }
        catch (e) { errBox.textContent = e.message; }
      }),
      btn("\u91CD\u8A2D\u5BC6\u78BC", "small", async () => {
        const pw = prompt("\u8F38\u5165 " + u.username + " \u7684\u65B0\u81E8\u6642\u5BC6\u78BC\uFF08\u81F3\u5C11 10 \u5B57\uFF09");
        if (!pw) return;
        try { await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH", { password: pw }); alert("\u5DF2\u91CD\u8A2D\uFF0C\u8A72\u5E33\u865F\u6240\u6709\u767B\u5165\u5DF2\u5931\u6548"); }
        catch (e) { errBox.textContent = e.message; }
      }),
      btn("\u5099\u4EFD\u914D\u984D", "small", async () => {
        const mb = prompt("\u8F38\u5165 " + u.username + " \u7684\u5099\u4EFD\u914D\u984D\uFF08MB\uFF0C\u9810\u8A2D 10\uFF09",
          String(Math.round((u.backupQuotaBytes || 10485760) / 1048576)));
        if (mb == null) return;
        try {
          await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH",
            { backupQuotaBytes: Math.round(Number(mb) * 1048576) });
          renderAccounts();
        } catch (e) { errBox.textContent = e.message; }
      }),
      btn("\u522A\u9664", "small danger", async () => {
        if (!confirm("\u522A\u9664\u5E33\u865F " + u.username + "\uFF1F\u5176\u5C08\u6848\u4FDD\u7559\uFF0C\u6B78\u7BA1\u7406\u54E1\u7BA1\u7406\u3002")) return;
        try { await api("/api/admin/users/" + encodeURIComponent(u.username), { method: "DELETE" }); renderAccounts(); }
        catch (e) { errBox.textContent = e.message; }
      }));
    list.append(row, actions, el("hr"));
  }
  app.replaceChildren(create, list);
}

// ---------- \u8A2D\u5B9A ----------
function renderSettings(notice) {
  const card = el("div", "card");
  card.append(el("h2", "", "\u8A2D\u5B9A"),
    el("p", "muted", "\u5E33\u865F " + me.username + " \xB7 \u89D2\u8272 " + me.role + (me.legacy ? "\uFF08\u820A\u5BC6\u78BC\u767B\u5165\uFF0C\u8ACB\u5118\u5FEB\u5EFA\u7ACB\u7BA1\u7406\u54E1\u5E33\u865F\uFF09" : "")));
  const errBox = el("div", "err"); const okBox = el("div", "ok");
  if (notice) card.append(el("p", "err", notice));
  if (!me.legacy) {
    const cur = el("input"); cur.type = "password"; cur.placeholder = "\u76EE\u524D\u5BC6\u78BC"; cur.autocomplete = "current-password";
    const next = el("input"); next.type = "password"; next.placeholder = "\u65B0\u5BC6\u78BC\uFF08\u81F3\u5C11 10 \u5B57\uFF09"; next.autocomplete = "new-password";
    card.append(el("h3", "", "\u8B8A\u66F4\u5BC6\u78BC"), cur, next,
      btn("\u8B8A\u66F4\u5BC6\u78BC", "primary", async () => {
        try {
          await apiJson("/api/change-password", "POST", { current: cur.value, next: next.value });
          okBox.textContent = "\u5BC6\u78BC\u5DF2\u8B8A\u66F4\uFF0C\u5176\u4ED6\u88DD\u7F6E\u767B\u5165\u5DF2\u5931\u6548";
          me.mustChangePassword = false;
        } catch (e) { errBox.textContent = e.message; }
      }));
  }
  card.append(errBox, okBox, el("h3", "", "\u767B\u51FA"),
    btn("\u767B\u51FA", "", async () => { await apiJson("/api/logout", "POST", {}).catch(() => {}); location.reload(); }));
  app.replaceChildren(card);
}


// ---------- \u5099\u4EFD\u7A7A\u9593 ----------
async function renderBackups() {
  app.replaceChildren(el("p", "muted", "\u8F09\u5165\u4E2D\u2026"));
  let d;
  try { d = await api("/api/backups"); }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const pct = Math.min(100, d.usedBytes / d.quotaBytes * 100);
  const head = el("div", "card");
  const gauge = el("div", "gauge"); const fill = el("div");
  fill.style.width = Math.max(pct, 0.5) + "%"; gauge.append(fill);
  head.append(el("h2", "", "\u500B\u4EBA\u5099\u4EFD\u7A7A\u9593"), gauge,
    el("p", "muted", fmtBytes(d.usedBytes) + " / " + fmtBytes(d.quotaBytes) +
      "\uFF08" + pct.toFixed(1) + "%\uFF0Cgzip \u58D3\u7E2E\u5F8C\u8A08\uFF09\xB7 \u5171 " + d.backups.length + " \u500B\u5099\u4EFD"),
    el("p", "muted", "\u5728\u5C08\u6848\u8A73\u60C5\u9801\u6309\u300C\u5099\u4EFD\u6B64\u5C08\u6848\u300D\u5EFA\u7ACB\u5FEB\u7167\u3002"));
  const errBox = el("div", "err");
  const cards = [head, errBox];
  if (!d.backups.length) cards.push(el("div", "card", "\u5C1A\u7121\u5099\u4EFD\u3002"));
  for (const b of d.backups) {
    const card = el("div", "card");
    card.append(el("h2", "", b.title),
      el("p", "muted", "v" + b.version + (b.includeVersions ? "\uFF08\u542B\u5168\u90E8\u7248\u672C\uFF09" : "") +
        " \xB7 " + fmtTime(b.createdAt) + " \xB7 " + fmtBytes(b.storedBytes) +
        "\uFF08\u539F\u59CB " + fmtBytes(b.rawBytes) + "\uFF09" + (b.note ? " \xB7 " + b.note : "")));
    const row = el("div", "row");
    row.append(
      btn("\u9084\u539F\u6210\u65B0\u5C08\u6848", "small", async () => {
        if (!confirm("\u628A\u300C" + b.title + "\u300Dv" + b.version + " \u9084\u539F\u6210\u65B0\u5C08\u6848\uFF08\u65B0\u9023\u7D50\uFF09\uFF1F")) return;
        try {
          const r = await apiJson("/api/backups/" + b.id + "/restore", "POST", { mode: "new" });
          alert("\u5DF2\u9084\u539F\uFF1A" + r.project.url); showTab("projects");
        } catch (e) { errBox.textContent = e.message; }
      }),
      btn("\u8986\u84CB\u539F\u9023\u7D50", "small", async () => {
        if (!confirm("\u628A\u5099\u4EFD\u5167\u5BB9\u4F5C\u70BA\u65B0\u7248\u672C\u8986\u84CB\u539F\u5C08\u6848\u540C\u9023\u7D50\uFF1F\u7248\u672C\u6B77\u53F2\u4FDD\u7559\uFF0C\u53EF\u518D\u56DE\u6EFE\u3002")) return;
        try {
          const r = await apiJson("/api/backups/" + b.id + "/restore", "POST", { mode: "overwrite" });
          alert("\u5DF2\u8986\u84CB\uFF0C\u76EE\u524D v" + r.project.currentVersion + "\uFF1A" + r.project.url);
        } catch (e) { errBox.textContent = e.message; }
      }),
      btn("\u4E0B\u8F09", "small", () => { location.href = "/api/backups/" + b.id + "/download"; }),
      btn("\u522A\u9664", "small danger", async () => {
        if (!confirm("\u522A\u9664\u6B64\u5099\u4EFD\uFF1F")) return;
        try { await api("/api/backups/" + b.id, { method: "DELETE" }); renderBackups(); }
        catch (e) { errBox.textContent = e.message; }
      }));
    card.append(row);
    cards.push(card);
  }
  app.replaceChildren(...cards);
}

async function adminBackupsCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "\u5099\u4EFD\u7A7A\u9593\u7528\u91CF"));
  try {
    const d = await api("/api/admin/backups");
    card.append(el("p", "muted", "\u7E3D\u7528\u91CF " + fmtBytes(d.totalUsedBytes) +
      " \xB7 \u5DF2\u627F\u8AFE\u914D\u984D " + fmtBytes(d.totalCommittedBytes) + "\uFF08\u5E33\u865F\u6578 \xD7 \u5404\u81EA\u914D\u984D\uFF09"),
      ...d.users.map((u) => el("div", "row",
        u.username + "\uFF1A" + fmtBytes(u.usedBytes) + " / " + fmtBytes(u.quotaBytes) +
        "\uFF08" + u.backups + " \u500B\u5099\u4EFD\uFF09")));
  } catch (e) { card.append(el("p", "err", e.message)); }
  return card;
}


async function systemBackupCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "\u5168\u7CFB\u7D71\u5099\u4EFD"));
  try {
    const d = await api("/api/admin/system-backup");
    card.append(el("p", "muted", d.last
      ? "\u4E0A\u6B21\u5099\u4EFD\u5230\u79C1\u4EBA GitHub repo\uFF1A" + fmtTime(d.last.at) + " \xB7 " + d.last.keyCount +
        " keys \xB7 " + fmtBytes(d.last.bytes) + " \xB7 commit " + String(d.last.commit || "").slice(0, 8)
      : "\u5C1A\u672A\u5099\u4EFD\u5230\u79C1\u4EBA GitHub repo\u3002\u8DDF Agent \u8AAA\u300C\u5099\u4EFD\u5230 GitHub\u300D\u5373\u53EF\u57F7\u884C\u52A0\u5BC6\u5099\u4EFD\u3002"));
  } catch (e) { card.append(el("p", "err", e.message)); }
  card.append(btn("\u4E0B\u8F09\u5168\u91CF\u5099\u4EFD JSON\uFF08\u672A\u52A0\u5BC6\uFF0C\u59A5\u5584\u4FDD\u7BA1\uFF09", "small",
    () => { location.href = "/api/admin/system-backup/export"; }));
  return card;
}

// ---------- \u7DAD\u8B77\u6A21\u5F0F ----------
function renderMaintenance() {
  tabsEl.hidden = true; fab.hidden = true;
  const card = el("div", "card glass maint-wrap");
  card.append(el("div", "maint-gear", "\u2699\uFE0F"), el("h2", "", "\u7CFB\u7D71\u7DAD\u8B77\u4E2D"),
    el("p", "", (maint && maint.message) || "\u7CFB\u7D71\u7DAD\u8B77\u4E2D\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66"),
    el("p", "muted", maint && maint.endsAt ? "\u9810\u8A08\u6062\u5FA9\uFF1A" + fmtTime(maint.endsAt) : "\u6062\u5FA9\u6642\u9593\u672A\u5B9A"),
    el("p", "muted", maint && maint.contentMaintenance
      ? "\u5F71\u97FF\u7BC4\u570D\uFF1A\u5F8C\u53F0\u8207\u5DF2\u767C\u5E03 App \u66AB\u6642\u7121\u6CD5\u958B\u555F" : "\u5F71\u97FF\u7BC4\u570D\uFF1A\u5F8C\u53F0\u66AB\u6642\u7121\u6CD5\u4F7F\u7528\uFF0C\u5DF2\u767C\u5E03 App \u4E0D\u53D7\u5F71\u97FF"),
    el("p", "muted", "\u6B64\u9801\u6703\u81EA\u52D5\u91CD\u8A66\u2026"));
  const retry = btn("\u7ACB\u5373\u91CD\u8A66", "primary", () => location.reload());
  const adminLogin = btn("\u7BA1\u7406\u54E1\u767B\u5165", "small", () => renderLogin());
  card.append(retry, el("p", ""), adminLogin);
  app.replaceChildren(card);
  setTimeout(() => location.reload(), 30000);
}

async function maintenanceCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "\u7CFB\u7D71\u7DAD\u8B77\u6A21\u5F0F"));
  let cfg;
  try { cfg = (await api("/api/admin/maintenance")).maintenance; }
  catch (e) { card.append(el("p", "err", e.message)); return card; }
  const errBox = el("div", "err"); const okBox = el("div", "ok");
  const mkSwitch = (label, checked) => {
    const row = el("div", "switch-row");
    const box = el("input"); box.type = "checkbox"; box.checked = !!checked;
    row.append(box, el("span", "", label));
    return { row, box };
  };
  const sw = mkSwitch("\u958B\u555F\u7DAD\u8B77\u6A21\u5F0F\uFF08\u4E00\u822C\u4F7F\u7528\u8005\u770B\u5230\u7DAD\u8B77\u756B\u9762\uFF0CAPI \u56DE 503\uFF09", cfg.enabled);
  const swContent = mkSwitch("\u540C\u6642\u66AB\u505C\u5DF2\u767C\u5E03 App\uFF08\u5167\u5BB9\u7AEF\u4E5F\u986F\u793A\u7DAD\u8B77\u9801\uFF09", cfg.contentMaintenance);
  const msg = el("textarea"); msg.rows = 2; msg.maxLength = 500;
  msg.placeholder = "\u7DAD\u8B77\u8A0A\u606F\uFF08\u986F\u793A\u5728\u7DAD\u8B77\u756B\u9762\uFF09"; msg.value = cfg.message || "";
  const starts = el("input"); starts.type = "datetime-local";
  const ends = el("input"); ends.type = "datetime-local";
  const toLocal = (iso) => iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  starts.value = toLocal(cfg.startsAt); ends.value = toLocal(cfg.endsAt);
  card.append(sw.row, swContent.row, el("label", "", "\u7DAD\u8B77\u8A0A\u606F"), msg,
    el("label", "", "\u6392\u7A0B\u958B\u59CB\uFF08\u9078\u586B\uFF0C\u7559\u7A7A\u7ACB\u5373\uFF09"), starts,
    el("label", "", "\u9810\u8A08\u6062\u5FA9\uFF08\u9078\u586B\uFF09"), ends, errBox, okBox,
    btn("\u5132\u5B58\u7DAD\u8B77\u8A2D\u5B9A", "primary", async () => {
      try {
        const d = await apiJson("/api/admin/maintenance", "PUT", {
          enabled: sw.box.checked, contentMaintenance: swContent.box.checked,
          message: msg.value.trim(),
          startsAt: starts.value ? new Date(starts.value).toISOString() : null,
          endsAt: ends.value ? new Date(ends.value).toISOString() : null,
        });
        okBox.textContent = d.active ? "\u5DF2\u5132\u5B58\uFF0C\u7DAD\u8B77\u6A21\u5F0F\u751F\u6548\u4E2D\uFF08\u7D04 60 \u79D2\u5168\u7403\u751F\u6548\uFF09" : "\u5DF2\u5132\u5B58\uFF0C\u7DAD\u8B77\u6A21\u5F0F\u672A\u751F\u6548";
        errBox.textContent = "";
      } catch (e) { errBox.textContent = e.message; }
    }),
    el("p", "muted", "\u7BA1\u7406\u54E1\u767B\u5165\u5F8C\u53EF\u7E5E\u904E\u7DAD\u8B77\u6A21\u5F0F\uFF1B\u958B\u95DC\u7D04 60 \u79D2\u5167\u5168\u7403\u751F\u6548\u3002"));
  if (cfg.enabled) {
    const endBtn = btn("\u7D50\u675F\u7DAD\u8B77\u6A21\u5F0F", "primary", async () => {
      if (!confirm("\u78BA\u5B9A\u7D50\u675F\u7DAD\u8B77\u6A21\u5F0F\uFF1F\u4E00\u822C\u4F7F\u7528\u8005\u5C07\u53EF\u7ACB\u5373\u5B58\u53D6\u5F8C\u53F0\u3002")) return;
      endBtn.disabled = true;
      try {
        await apiJson("/api/admin/maintenance", "PUT", {
          enabled: false, contentMaintenance: false,
          message: cfg.message || "", startsAt: null, endsAt: null,
        });
        location.reload();
      } catch (e) { errBox.textContent = e.message; endBtn.disabled = false; }
    });
    endBtn.style.background = "linear-gradient(160deg,rgba(90,220,160,.95),rgba(30,170,110,.9))";
    endBtn.style.marginTop = "10px";
    card.append(endBtn);
  }
  return card;
}

boot();
<\/script>
</body></html>`;

// workers/backups.js
var DEFAULT_BACKUP_QUOTA = 10 * 1024 * 1024;
var MAX_DECOMPRESSED = 32 * 1024 * 1024;
var b64encode = (bytes) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192)
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
};
var b64decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_DECOMPRESSED) throw new Error("BACKUP_TOO_LARGE");
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}
async function sha256Hex2(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function backupQuota(env, username) {
  const u = await getUser(env, username);
  return u && u.backupQuotaBytes || DEFAULT_BACKUP_QUOTA;
}
async function listBackups(env, username) {
  const listed = await env.APPS_KV.list({ prefix: `backupmeta:${username}:`, limit: 1e3 });
  const metas = [];
  for (const k of listed.keys) {
    const raw = await env.APPS_KV.get(k.name);
    if (raw) metas.push(JSON.parse(raw));
  }
  metas.sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
  return metas;
}
var usedBytes = (metas) => metas.reduce((s, m) => s + (m.storedBytes || 0), 0);
async function saveIndex(env, username) {
  const metas = await listBackups(env, username);
  await env.APPS_KV.put(
    `backupindex:${username}`,
    JSON.stringify({ ids: metas.map((m) => m.id), usedBytes: usedBytes(metas) })
  );
  return metas;
}
async function createBackup(env, principal2, { projectId, note, includeVersions }) {
  const meta = await getMeta(env, projectId);
  if (!meta || meta.deleted) return { error: ["VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404] };
  const migrated = await ensureMigrated(env, meta);
  const m = normalizeMeta(migrated);
  const readHtml = (v) => env.APPS_KV.get(`html:${projectId}:v${v}`);
  const html = await readHtml(m.currentVersion);
  if (!html) return { error: ["STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528", 503] };
  const cur = m.versions.find((v) => v.v === m.currentVersion);
  let icons = null;
  if (cur && cur.iconVersion) {
    const i180 = await env.APPS_KV.get(`icon180:${projectId}:v${cur.iconVersion}`, "arrayBuffer");
    const i512 = await env.APPS_KV.get(`icon512:${projectId}:v${cur.iconVersion}`, "arrayBuffer");
    if (i180 && i512) icons = { icon180: b64encode(new Uint8Array(i180)), icon512: b64encode(new Uint8Array(i512)) };
  }
  const payload = {
    title: m.title,
    projectId,
    version: m.currentVersion,
    html,
    icons,
    versions: null
  };
  if (includeVersions) {
    payload.versions = [];
    for (const v of m.versions) {
      const vh = v.v === m.currentVersion ? html : await readHtml(v.v);
      if (vh) payload.versions.push({ v: v.v, html: vh, note: v.note || "", createdAt: v.createdAt });
    }
  }
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const gz = await gzip(raw);
  const quota = await backupQuota(env, principal2.username);
  const used = usedBytes(await listBackups(env, principal2.username));
  if (used + gz.length > quota)
    return {
      error: [
        "BACKUP_QUOTA",
        `\u5099\u4EFD\u7A7A\u9593\u4E0D\u8DB3\uFF1A\u5DF2\u7528 ${used} / ${quota} bytes\uFF0C\u6B64\u5099\u4EFD\u9700 ${gz.length} bytes\uFF0C\u8ACB\u5148\u522A\u9664\u820A\u5099\u4EFD`,
        409
      ],
      usedBytes: used,
      quotaBytes: quota,
      neededBytes: gz.length
    };
  const id = newAppId();
  const bmeta = {
    id,
    username: principal2.username,
    projectId,
    title: m.title,
    version: m.currentVersion,
    includeVersions: !!includeVersions,
    note: String(note || "").slice(0, 200),
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    rawBytes: raw.length,
    storedBytes: gz.length,
    sha256: await sha256Hex2(raw),
    hasIcon: !!icons
  };
  await env.APPS_KV.put(`backup:${principal2.username}:${id}`, gz);
  await env.APPS_KV.put(`backupmeta:${principal2.username}:${id}`, JSON.stringify(bmeta));
  await saveIndex(env, principal2.username);
  await audit(
    env,
    principal2.username,
    "backup.create",
    { id, projectId, storedBytes: gz.length }
  );
  return { backup: bmeta, usedBytes: used + gz.length, quotaBytes: quota };
}
async function getBackupMeta(env, username, id) {
  const raw = await env.APPS_KV.get(`backupmeta:${username}:${id}`);
  return raw ? JSON.parse(raw) : null;
}
async function readBackupPayload(env, username, id) {
  const bmeta = await getBackupMeta(env, username, id);
  if (!bmeta) return null;
  const gz = await env.APPS_KV.get(`backup:${username}:${id}`, "arrayBuffer");
  if (!gz) throw new Error("BACKUP_MISSING");
  const raw = await gunzip(new Uint8Array(gz));
  if (await sha256Hex2(raw) !== bmeta.sha256) throw new Error("BACKUP_CORRUPT");
  return { bmeta, payload: JSON.parse(new TextDecoder().decode(raw)) };
}
async function restoreBackup(env, principal2, id, { mode, expectedRev }) {
  const { bmeta, payload } = await readBackupPayload(env, principal2.username, id);
  const icons = payload.icons ? {
    icon180Bytes: b64decode(payload.icons.icon180),
    icon512Bytes: b64decode(payload.icons.icon512)
  } : null;
  const htmlBytes = new TextEncoder().encode(payload.html).length;
  if (mode === "overwrite") {
    const existing = await getMeta(env, payload.projectId);
    if (!existing || existing.deleted)
      return { error: ["VALIDATE", "\u539F\u5C08\u6848\u5DF2\u4E0D\u5B58\u5728\uFF0C\u53EA\u80FD\u9084\u539F\u6210\u65B0\u5C08\u6848", 404] };
    if (principal2.role !== "admin" && existing.owner !== principal2.username)
      return { error: ["FORBIDDEN", "\u7121\u6B0A\u8986\u84CB\u6B64\u5C08\u6848", 403] };
    const meta2 = await publishVersion(env, principal2, {
      id: existing.id,
      existingMeta: existing,
      html: payload.html,
      fileSize: htmlBytes,
      fileName: "backup.html",
      title: payload.title,
      note: `\u9084\u539F\u5099\u4EFD v${bmeta.version}`,
      icons,
      expectedRev
    });
    await audit(env, principal2.username, "backup.restore", { id, mode, projectId: meta2.id });
    return { project: meta2, mode };
  }
  const newId = newAppId();
  const meta = await publishVersion(env, principal2, {
    id: newId,
    existingMeta: null,
    html: payload.html,
    fileSize: htmlBytes,
    fileName: "backup.html",
    title: (payload.title + "\uFF08\u9084\u539F\uFF09").slice(0, 120),
    note: `\u9084\u539F\u5099\u4EFD v${bmeta.version}`,
    icons
  });
  await audit(env, principal2.username, "backup.restore", { id, mode: "new", projectId: meta.id });
  return { project: meta, mode: "new" };
}
async function deleteBackup(env, actor, username, id) {
  const bmeta = await getBackupMeta(env, username, id);
  if (!bmeta) return false;
  await env.APPS_KV.delete(`backup:${username}:${id}`);
  await env.APPS_KV.delete(`backupmeta:${username}:${id}`);
  await saveIndex(env, username);
  await audit(env, actor, "backup.delete", { id, username });
  return true;
}
async function deleteAllBackups(env, username) {
  const metas = await listBackups(env, username);
  for (const m of metas) {
    await env.APPS_KV.delete(`backup:${username}:${m.id}`);
    await env.APPS_KV.delete(`backupmeta:${username}:${m.id}`);
  }
  await env.APPS_KV.delete(`backupindex:${username}`);
  return metas.length;
}

// workers/maintenance.js
var cache = null;
async function getMaintenance(env) {
  if (cache && Date.now() - cache.at < 1e4) return cache.cfg;
  let cfg = null;
  try {
    const raw = await env.APPS_KV.get("maintenance:config");
    if (raw) cfg = JSON.parse(raw);
  } catch {
    cfg = null;
  }
  cache = { at: Date.now(), cfg };
  return cfg;
}
function clearMaintenanceCache() {
  cache = null;
}
function maintenanceActive(cfg, now = Date.now()) {
  if (!cfg || !cfg.enabled) return false;
  if (cfg.startsAt && now < Date.parse(cfg.startsAt)) return false;
  if (cfg.endsAt && now > Date.parse(cfg.endsAt)) return false;
  return true;
}
function publicMaintenance(cfg) {
  const active = maintenanceActive(cfg);
  return {
    active,
    contentMaintenance: !!(active && cfg.contentMaintenance),
    message: active ? cfg.message || "" : "",
    startsAt: cfg ? cfg.startsAt || null : null,
    endsAt: cfg ? cfg.endsAt || null : null
  };
}
function retryAfterSeconds(cfg, now = Date.now()) {
  if (cfg && cfg.endsAt) {
    const s = Math.ceil((Date.parse(cfg.endsAt) - now) / 1e3);
    if (s > 0) return Math.min(s, 3600);
  }
  return 300;
}

// workers/upload.js
var appsOrigin = (env) => env.APPS_ORIGIN || "";
function pageResponse(env) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  let imgSrc = "'self' data: blob:";
  try {
    imgSrc += " " + new URL(appsOrigin(env)).origin;
  } catch {
  }
  return new Response(renderPage(nonce, { appsOrigin: appsOrigin(env) }), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": `default-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src ${imgSrc}; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }
  });
}
var readJson = (req) => req.json().catch(() => ({}));
async function handleUpload(req, env, rid) {
  const auth = await requireAuth(req, env, rid, { mutation: true });
  if (auth.response) return auth.response;
  const p = auth.principal;
  const form = await req.formData().catch(() => null);
  const file = form && form.get("file");
  if (!file || typeof file === "string") return err("VALIDATE", "\u7F3A\u5C11\u6A94\u6848", 400, rid);
  if (!/\.html?$/i.test(file.name || "")) return err("VALIDATE", "\u53EA\u63A5\u53D7 .html / .htm \u6A94\u6848", 400, rid);
  if (file.size === 0) return err("VALIDATE", "\u7A7A\u6A94\u6848", 400, rid);
  if (file.size > MAX_BYTES) return err("VALIDATE", `\u6A94\u6848\u8D85\u904E ${MAX_BYTES / 1048576}MB \u4E0A\u9650`, 413, rid);
  const html = await file.text();
  if (!/<(!doctype|html|head|body)[\s>]/i.test(html))
    return err("VALIDATE", "\u5167\u5BB9\u4E0D\u50CF HTML \u6587\u4EF6", 400, rid);
  let icons = null;
  const icon180 = form.get("icon180"), icon512 = form.get("icon512");
  if (icon180 && typeof icon180 !== "string" || icon512 && typeof icon512 !== "string") {
    if (!icon180 || typeof icon180 === "string" || !icon512 || typeof icon512 === "string")
      return err("ICON_VALIDATE", "\u5716\u6A19\u4E0D\u5B8C\u6574\uFF0C\u8ACB\u91CD\u65B0\u9078\u64C7\u5716\u7247", 400, rid);
    if (icon180.size > MAX_ICON_BYTES || icon512.size > MAX_ICON_BYTES)
      return err("ICON_TOO_LARGE", "\u5716\u6A19\u8D85\u904E 512KB \u4E0A\u9650", 413, rid);
    const icon180Bytes = new Uint8Array(await icon180.arrayBuffer());
    const icon512Bytes = new Uint8Array(await icon512.arrayBuffer());
    if (!validatePngIcon(icon180Bytes, 180) || !validatePngIcon(icon512Bytes, 512))
      return err("ICON_VALIDATE", "\u5716\u6A19\u5FC5\u9808\u662F 180x180 \u8207 512x512 PNG", 400, rid);
    icons = { icon180Bytes, icon512Bytes };
  }
  const projectId = form.get("projectId");
  const title = (form.get("title") || "").toString().trim().slice(0, 120) || null;
  const note = (form.get("note") || "").toString().trim().slice(0, 200);
  try {
    if (projectId) {
      const existing = await getMeta(env, String(projectId));
      if (!existing || existing.deleted) return err("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404, rid);
      if (!canAccessProject(p, existing)) return err("FORBIDDEN", "\u7121\u6B0A\u66F4\u65B0\u6B64\u5C08\u6848", 403, rid);
      const meta2 = await publishVersion(env, p, {
        id: existing.id,
        existingMeta: existing,
        html,
        fileSize: file.size,
        fileName: file.name,
        title,
        note,
        icons,
        expectedRev: form.get("expectedRev") || null
      });
      return json({
        ok: true,
        id: meta2.id,
        title: meta2.title,
        version: meta2.currentVersion,
        rev: meta2.rev,
        url: `${appsOrigin(env)}/a/${meta2.id}`,
        warnings: relativeRefWarnings(html)
      });
    }
    const id = newAppId();
    const meta = await publishVersion(env, p, {
      id,
      existingMeta: null,
      html,
      fileSize: file.size,
      fileName: file.name,
      title,
      note,
      icons
    });
    return json({
      ok: true,
      id,
      title: meta.title,
      size: file.size,
      version: 1,
      icon: !!icons,
      sha256_prefix: meta.sha256.slice(0, 12),
      url: `${appsOrigin(env)}/a/${id}`,
      warnings: relativeRefWarnings(html)
    });
  } catch (e) {
    if (e.code === "CONFLICT")
      return err("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406\u5F8C\u518D\u8A66", 409, rid);
    if (e.message === "STORE_VERIFY")
      return err("STORE", "\u5BEB\u5165\u5F8C\u8B80\u56DE\u9A57\u8B49\u5931\u6557\uFF0C\u8ACB\u91CD\u8A66", 503, rid);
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
  return admins <= 1 ? err("VALIDATE", "\u4E0D\u53EF\u505C\u7528/\u522A\u9664/\u964D\u7D1A\u6700\u5F8C\u4E00\u500B\u7BA1\u7406\u54E1", 400, rid) : null;
}
var upload_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const rid = newRequestId();
    const path = url.pathname;
    try {
      if (path === "/healthz")
        return json({ ok: true, service: "upload", version: "1.5.2", time: (/* @__PURE__ */ new Date()).toISOString() });
      if ((path === "/" || path === "/admin") && req.method === "GET")
        return pageResponse(env);
      if (path === "/api/bootstrap-status" && req.method === "GET") {
        const names = await listUsernames(env);
        return json({
          ok: true,
          needsSetup: names.length === 0,
          legacyEnabled: legacyEnabled(env),
          maintenance: publicMaintenance(await getMaintenance(env))
        });
      }
      const maintCfg = await getMaintenance(env);
      if (maintenanceActive(maintCfg) && !["/", "/admin", "/api/login", "/login", "/api/logout", "/api/setup"].includes(path)) {
        const auth = await requireAuth(req, env, rid);
        if (!auth.principal || auth.principal.role !== "admin") {
          return json(
            {
              ok: false,
              error: {
                code: "MAINTENANCE",
                message: maintCfg.message || "\u7CFB\u7D71\u7DAD\u8B77\u4E2D\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66",
                requestId: rid
              },
              maintenance: publicMaintenance(maintCfg)
            },
            503,
            { "retry-after": String(retryAfterSeconds(maintCfg)) }
          );
        }
      }
      if (path === "/api/setup" && req.method === "POST") {
        if (!csrfOk(req)) return err("CSRF", "\u7F3A\u5C11\u5B89\u5168\u6A19\u982D\u6216\u4F86\u6E90\u4E0D\u7B26", 403, rid);
        if ((await listUsernames(env)).length > 0)
          return err("FORBIDDEN", "\u521D\u59CB\u8A2D\u5B9A\u5DF2\u5B8C\u6210", 403, rid);
        const { legacyPassword, username, password } = await readJson(req);
        if (!await legacyPasswordOk(env, legacyPassword))
          return err("AUTH", "\u820A\u5BC6\u78BC\u932F\u8AA4", 401, rid);
        if (!validUsername(username)) return err("VALIDATE", "\u5E33\u865F\u683C\u5F0F\u4E0D\u7B26\uFF08\u82F1\u6578/._-\uFF0C2-32 \u5B57\uFF09", 400, rid);
        if (!validPassword(password)) return err("VALIDATE", "\u5BC6\u78BC\u81F3\u5C11 10 \u5B57", 400, rid);
        const user = {
          username,
          role: "admin",
          disabled: false,
          sessionVersion: 1,
          mustChangePassword: false,
          pw: await hashPassword(env, password),
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          createdBy: "(setup)",
          lastLoginAt: null
        };
        await saveUser(env, user);
        await audit(env, username, "account.setup", {});
        return json(
          { ok: true, principal: { username, role: "admin" } },
          200,
          { "set-cookie": await createSession(env, user) }
        );
      }
      if (path === "/api/login" && req.method === "POST") {
        if (!csrfOk(req)) return err("CSRF", "\u7F3A\u5C11\u5B89\u5168\u6A19\u982D\u6216\u4F86\u6E90\u4E0D\u7B26", 403, rid);
        const { username, password } = await readJson(req);
        const name = String(username || "");
        const limit = await rateLimitState(req, env, name);
        if (limit.locked)
          return err("RATE_LIMIT", `\u5617\u8A66\u6B21\u6578\u904E\u591A\uFF0C\u8ACB ${Math.ceil(limit.retryAfterMs / 6e4)} \u5206\u9418\u5F8C\u518D\u8A66`, 429, rid);
        const user = validUsername(name) ? await getUser(env, name) : null;
        const ok = user && !user.disabled && await verifyPassword(env, String(password || ""), user.pw);
        if (!ok) {
          if (!user) await verifyPassword(env, String(password || ""), null);
          await recordLoginFailure(req, env, name);
          await audit(env, name || "(unknown)", "login.fail", {});
          return err("AUTH", "\u5E33\u865F\u6216\u5BC6\u78BC\u932F\u8AA4", 401, rid);
        }
        await clearLoginFailures(req, env, name);
        user.lastLoginAt = (/* @__PURE__ */ new Date()).toISOString();
        await saveUser(env, user);
        await audit(env, name, "login.ok", {});
        return json(
          { ok: true, principal: {
            username: name,
            role: user.role,
            mustChangePassword: !!user.mustChangePassword
          } },
          200,
          { "set-cookie": await createSession(env, user) }
        );
      }
      if (path === "/login" && req.method === "POST") {
        if (!csrfOk(req)) return err("CSRF", "\u7F3A\u5C11\u5B89\u5168\u6A19\u982D\u6216\u4F86\u6E90\u4E0D\u7B26", 403, rid);
        const { password } = await readJson(req);
        if (!await legacyPasswordOk(env, password))
          return err("AUTH", "\u5BC6\u78BC\u932F\u8AA4", 401, rid);
        return json({ ok: true }, 200, { "set-cookie": await legacyCookie(env) });
      }
      if (path === "/api/me" && req.method === "GET") {
        const auth = await requireAuth(req, env, rid);
        if (auth.response) return auth.response;
        return json({ ok: true, principal: auth.principal });
      }
      if (path === "/api/logout" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        await destroySession(req, env);
        const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        for (const c of clearCookies()) headers.append("set-cookie", c);
        return new Response(JSON.stringify({ ok: true }), { headers });
      }
      if (path === "/api/change-password" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        if (auth.principal.legacy)
          return err("VALIDATE", "\u820A\u5BC6\u78BC\u767B\u5165\u7121\u6CD5\u8B8A\u66F4\u5BC6\u78BC\uFF0C\u8ACB\u5148\u5EFA\u7ACB\u5E33\u865F", 400, rid);
        const { current, next } = await readJson(req);
        if (!validPassword(next)) return err("VALIDATE", "\u65B0\u5BC6\u78BC\u81F3\u5C11 10 \u5B57", 400, rid);
        const user = await getUser(env, auth.principal.username);
        if (!await verifyPassword(env, String(current || ""), user.pw))
          return err("AUTH", "\u76EE\u524D\u5BC6\u78BC\u932F\u8AA4", 401, rid);
        user.pw = await hashPassword(env, next);
        user.mustChangePassword = false;
        user.sessionVersion = (user.sessionVersion || 1) + 1;
        await saveUser(env, user);
        await audit(env, user.username, "account.change-password", {});
        return json({ ok: true }, 200, { "set-cookie": await createSession(env, user) });
      }
      if (path === "/upload" && req.method === "POST") return handleUpload(req, env, rid);
      if (path === "/api/projects" && req.method === "GET") {
        const auth = await requireAuth(req, env, rid);
        if (auth.response) return auth.response;
        return json({ ok: true, projects: await listProjects(env, auth.principal, appsOrigin(env)) });
      }
      const proj = path.match(/^\/api\/projects\/([A-Za-z0-9_-]{16,})(\/rollback|\/download)?$/);
      if (proj) {
        const [, id, sub] = proj;
        const auth = await requireAuth(req, env, rid, { mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        const meta = await getMeta(env, id);
        if (!meta || meta.deleted) return err("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "\u7121\u6B0A\u5B58\u53D6\u6B64\u5C08\u6848", 403, rid);
        if (!sub && req.method === "GET") {
          const migrated = await ensureMigrated(env, meta);
          return json({
            ok: true,
            project: publicMeta(migrated, appsOrigin(env)),
            versions: publicVersions(migrated)
          });
        }
        if (sub === "/download" && req.method === "GET") {
          const m = normalizeMeta(meta);
          const html = await env.APPS_KV.get(
            meta.versions ? `html:${id}:v${m.currentVersion}` : `html:${id}`
          );
          if (!html) return err("STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528", 503, rid);
          await audit(env, auth.principal.username, "project.download", { id });
          const safeName = (m.title || id).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 80) || id;
          return new Response(html, { headers: {
            "content-type": "text/html; charset=utf-8",
            "content-disposition": `attachment; filename="${id}.html"; filename*=UTF-8''${encodeURIComponent(safeName)}.html`,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff"
          } });
        }
        if (!sub && req.method === "PATCH") {
          const body = await readJson(req);
          const m = await ensureMigrated(env, meta);
          if (body.expectedRev != null && Number(body.expectedRev) !== (m.rev || 1))
            return err("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406", 409, rid);
          if (typeof body.title === "string" && body.title.trim())
            m.title = body.title.trim().slice(0, 120);
          if (typeof body.disabled === "boolean") m.disabled = body.disabled;
          m.rev = (m.rev || 1) + 1;
          m.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          await saveMeta(env, m);
          await audit(
            env,
            auth.principal.username,
            "project.patch",
            { id, disabled: m.disabled, title: m.title }
          );
          return json({ ok: true, project: publicMeta(m, appsOrigin(env)) });
        }
        if (!sub && req.method === "DELETE") {
          await deleteProject(env, auth.principal, meta);
          return json({ ok: true, id, deleted: true });
        }
        if (sub === "/rollback" && req.method === "POST") {
          const body = await readJson(req);
          try {
            const m = await rollbackVersion(env, auth.principal, meta, body.version, body.expectedRev);
            if (!m) return err("VALIDATE", "\u7248\u672C\u4E0D\u5B58\u5728", 404, rid);
            return json({
              ok: true,
              project: publicMeta(m, appsOrigin(env)),
              versions: publicVersions(m)
            });
          } catch (e) {
            if (e.code === "CONFLICT")
              return err("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406", 409, rid);
            throw e;
          }
        }
        return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
      }
      const del = path.match(/^\/a\/([A-Za-z0-9_-]{16,})$/);
      if (del && req.method === "DELETE") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const meta = await getMeta(env, del[1]);
        if (!meta) return err("VALIDATE", "\u9023\u7D50\u4E0D\u5B58\u5728", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "\u7121\u6B0A\u522A\u9664\u6B64\u5C08\u6848", 403, rid);
        await deleteProject(env, auth.principal, meta);
        return json({ ok: true, id: del[1], deleted: true });
      }
      if (path === "/api/backups" && req.method === "GET") {
        const auth = await requireAuth(req, env, rid);
        if (auth.response) return auth.response;
        const metas = await listBackups(env, auth.principal.username);
        return json({
          ok: true,
          backups: metas,
          usedBytes: usedBytes(metas),
          quotaBytes: await backupQuota(env, auth.principal.username)
        });
      }
      if (path === "/api/backups" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const body = await readJson(req);
        const meta = body.projectId ? await getMeta(env, String(body.projectId)) : null;
        if (!meta || meta.deleted) return err("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "\u7121\u6B0A\u5099\u4EFD\u6B64\u5C08\u6848", 403, rid);
        const r = await createBackup(env, auth.principal, {
          projectId: meta.id,
          note: body.note,
          includeVersions: !!body.includeVersions
        });
        if (r.error) return err(r.error[0], r.error[1], r.error[2], rid);
        return json({ ok: true, backup: r.backup, usedBytes: r.usedBytes, quotaBytes: r.quotaBytes });
      }
      const bk = path.match(/^\/api\/backups\/([A-Za-z0-9_-]{16,})(\/restore|\/download)?$/);
      if (bk) {
        const [, bid, sub] = bk;
        const auth = await requireAuth(req, env, rid, { mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        try {
          if (!sub && req.method === "DELETE") {
            const okDel = await deleteBackup(env, auth.principal.username, auth.principal.username, bid);
            if (!okDel) return err("VALIDATE", "\u5099\u4EFD\u4E0D\u5B58\u5728", 404, rid);
            const metas = await listBackups(env, auth.principal.username);
            return json({
              ok: true,
              deleted: bid,
              usedBytes: usedBytes(metas),
              quotaBytes: await backupQuota(env, auth.principal.username)
            });
          }
          if (sub === "/download" && req.method === "GET") {
            const got = await readBackupPayload(env, auth.principal.username, bid);
            if (!got) return err("VALIDATE", "\u5099\u4EFD\u4E0D\u5B58\u5728", 404, rid);
            const isBundle = !!got.payload.versions;
            return new Response(isBundle ? JSON.stringify(got.payload, null, 2) : got.payload.html, {
              headers: {
                "content-type": isBundle ? "application/json" : "text/html; charset=utf-8",
                "content-disposition": `attachment; filename="backup-${bid}.${isBundle ? "json" : "html"}"`,
                "cache-control": "no-store",
                "x-content-type-options": "nosniff"
              }
            });
          }
          if (sub === "/restore" && req.method === "POST") {
            const body = await readJson(req);
            const r = await restoreBackup(
              env,
              auth.principal,
              bid,
              { mode: body.mode === "overwrite" ? "overwrite" : "new", expectedRev: body.expectedRev }
            );
            if (r.error) return err(r.error[0], r.error[1], r.error[2], rid);
            return json({
              ok: true,
              mode: r.mode,
              project: publicMeta(r.project, appsOrigin(env))
            });
          }
        } catch (e) {
          if (e.code === "CONFLICT")
            return err("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406", 409, rid);
          if (e.message === "BACKUP_CORRUPT" || e.message === "BACKUP_MISSING")
            return err("STORE", "\u5099\u4EFD\u8CC7\u6599\u640D\u58DE\u6216\u907A\u5931", 503, rid);
          if (e.message === "BACKUP_TOO_LARGE")
            return err("VALIDATE", "\u5099\u4EFD\u89E3\u58D3\u5F8C\u8D85\u904E\u4E0A\u9650", 413, rid);
          throw e;
        }
        return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
      }
      if (path.startsWith("/api/admin/")) {
        const auth = await requireAuth(
          req,
          env,
          rid,
          { role: "admin", mutation: req.method !== "GET" }
        );
        if (auth.response) return auth.response;
        const p = auth.principal;
        if (path === "/api/admin/maintenance" && req.method === "GET")
          return json({
            ok: true,
            maintenance: await getMaintenance(env) || { enabled: false },
            active: maintenanceActive(await getMaintenance(env))
          });
        if (path === "/api/admin/maintenance" && req.method === "PUT") {
          const body = await readJson(req);
          const startsAt = body.startsAt || null, endsAt = body.endsAt || null;
          if (startsAt && isNaN(Date.parse(startsAt)) || endsAt && isNaN(Date.parse(endsAt)))
            return err("VALIDATE", "\u6392\u7A0B\u6642\u9593\u683C\u5F0F\u4E0D\u7B26", 400, rid);
          if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt))
            return err("VALIDATE", "\u7D50\u675F\u6642\u9593\u5FC5\u9808\u665A\u65BC\u958B\u59CB\u6642\u9593", 400, rid);
          const cfg = {
            enabled: !!body.enabled,
            contentMaintenance: !!body.contentMaintenance,
            message: String(body.message || "").slice(0, 500),
            startsAt,
            endsAt,
            updatedBy: p.username,
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          await env.APPS_KV.put("maintenance:config", JSON.stringify(cfg));
          clearMaintenanceCache();
          await audit(
            env,
            p.username,
            "maintenance.update",
            { enabled: cfg.enabled, contentMaintenance: cfg.contentMaintenance }
          );
          return json({ ok: true, maintenance: cfg, active: maintenanceActive(cfg) });
        }
        if (path === "/api/admin/backups" && req.method === "GET") {
          const rows = [];
          let totalUsed = 0, totalCommitted = 0;
          for (const n of await listUsernames(env)) {
            const metas = await listBackups(env, n);
            const quota = await backupQuota(env, n);
            const used = usedBytes(metas);
            totalUsed += used;
            totalCommitted += quota;
            rows.push({ username: n, backups: metas.length, usedBytes: used, quotaBytes: quota });
          }
          return json({
            ok: true,
            users: rows,
            totalUsedBytes: totalUsed,
            totalCommittedBytes: totalCommitted
          });
        }
        const adminBk = path.match(/^\/api\/admin\/backups\/([A-Za-z0-9_.-]{2,32})\/([A-Za-z0-9_-]{16,})$/);
        if (adminBk && req.method === "DELETE") {
          const okDel = await deleteBackup(env, p.username, adminBk[1], adminBk[2]);
          if (!okDel) return err("VALIDATE", "\u5099\u4EFD\u4E0D\u5B58\u5728", 404, rid);
          return json({ ok: true, deleted: adminBk[2] });
        }
        if (path === "/api/admin/system-backup" && req.method === "GET") {
          const raw = await env.APPS_KV.get("systembackup:last");
          return json({ ok: true, last: raw ? JSON.parse(raw) : null });
        }
        if (path === "/api/admin/system-backup/export" && req.method === "GET") {
          const ALLOW = [
            "meta:",
            "html:",
            "icon180:",
            "icon512:",
            "user:",
            "users:index",
            "backup:",
            "backupmeta:",
            "backupindex:",
            "maintenance:config"
          ];
          const listed = await env.APPS_KV.list({ limit: 1e3 });
          const entries = {};
          for (const k of listed.keys) {
            if (!ALLOW.some((pre) => k.name.startsWith(pre))) continue;
            const v = await env.APPS_KV.get(k.name, "arrayBuffer");
            if (!v) continue;
            const bytes = new Uint8Array(v);
            let text = null;
            try {
              text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
            } catch {
            }
            if (text != null && !k.name.startsWith("backup:") && !k.name.startsWith("icon"))
              entries[k.name] = { encoding: "utf8", data: text, bytes: bytes.length };
            else {
              let bin = "";
              for (let i = 0; i < bytes.length; i += 8192)
                bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
              entries[k.name] = { encoding: "base64", data: btoa(bin), bytes: bytes.length };
            }
          }
          const payload = JSON.stringify({
            exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
            keyCount: Object.keys(entries).length,
            entries
          });
          await audit(env, p.username, "systembackup.export", { keys: Object.keys(entries).length });
          return new Response(payload, { headers: {
            "content-type": "application/json",
            "content-disposition": 'attachment; filename="html-to-app-backup.json"',
            "cache-control": "no-store",
            "x-content-type-options": "nosniff"
          } });
        }
        if (path === "/api/admin/stats" && req.method === "GET")
          return json({ ok: true, stats: await storageStats(env) });
        if (path === "/api/admin/audit" && req.method === "GET") {
          const listed = await env.APPS_KV.list({ prefix: "audit:", limit: 1e3 });
          const names = listed.keys.map((k) => k.name).sort().reverse().slice(0, 50);
          const events = [];
          for (const n of names) {
            const raw = await env.APPS_KV.get(n);
            if (raw) events.push(JSON.parse(raw));
          }
          return json({ ok: true, events });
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
          if (!validUsername(username)) return err("VALIDATE", "\u5E33\u865F\u683C\u5F0F\u4E0D\u7B26\uFF08\u82F1\u6578/._-\uFF0C2-32 \u5B57\uFF09", 400, rid);
          if (!validPassword(password)) return err("VALIDATE", "\u5BC6\u78BC\u81F3\u5C11 10 \u5B57", 400, rid);
          if (!["admin", "user"].includes(role)) return err("VALIDATE", "\u89D2\u8272\u4E0D\u7B26", 400, rid);
          if (await getUser(env, username)) return err("CONFLICT", "\u5E33\u865F\u5DF2\u5B58\u5728", 409, rid);
          const user = {
            username,
            role,
            disabled: false,
            sessionVersion: 1,
            mustChangePassword: true,
            pw: await hashPassword(env, password),
            createdAt: (/* @__PURE__ */ new Date()).toISOString(),
            createdBy: p.username,
            lastLoginAt: null
          };
          await saveUser(env, user);
          await audit(env, p.username, "account.create", { username, role });
          return json({ ok: true, user: publicUser(user) });
        }
        const userPath = path.match(/^\/api\/admin\/users\/([A-Za-z0-9_.-]{2,32})$/);
        if (userPath && (req.method === "PATCH" || req.method === "DELETE")) {
          const target = await getUser(env, userPath[1]);
          if (!target) return err("VALIDATE", "\u5E33\u865F\u4E0D\u5B58\u5728", 404, rid);
          if (req.method === "DELETE") {
            if (target.username === p.username)
              return err("VALIDATE", "\u4E0D\u53EF\u522A\u9664\u81EA\u5DF1\u7684\u5E33\u865F", 400, rid);
            const guard = await guardLastAdmin(env, target, rid);
            if (guard) return guard;
            await deleteAllBackups(env, target.username);
            await removeUser(env, target.username);
            await audit(env, p.username, "account.delete", { username: target.username });
            return json({ ok: true, deleted: target.username });
          }
          const body = await readJson(req);
          const demoting = body.role && body.role !== "admin" && target.role === "admin";
          const disabling = body.disabled === true && !target.disabled;
          if ((demoting || disabling) && target.username === p.username)
            return err("VALIDATE", "\u4E0D\u53EF\u505C\u7528\u6216\u964D\u7D1A\u81EA\u5DF1", 400, rid);
          if (demoting || disabling) {
            const guard = await guardLastAdmin(env, target, rid);
            if (guard) return guard;
          }
          if (body.role && ["admin", "user"].includes(body.role)) target.role = body.role;
          if (typeof body.disabled === "boolean") target.disabled = body.disabled;
          if (body.backupQuotaBytes != null) {
            const q = Number(body.backupQuotaBytes);
            if (!Number.isFinite(q) || q < 0 || q > 1024 * 1024 * 1024)
              return err("VALIDATE", "\u5099\u4EFD\u914D\u984D\u4E0D\u7B26", 400, rid);
            target.backupQuotaBytes = Math.floor(q);
          }
          if (body.password) {
            if (!validPassword(body.password)) return err("VALIDATE", "\u5BC6\u78BC\u81F3\u5C11 10 \u5B57", 400, rid);
            target.pw = await hashPassword(env, body.password);
            target.mustChangePassword = true;
          }
          target.sessionVersion = (target.sessionVersion || 1) + 1;
          await saveUser(env, target);
          await audit(
            env,
            p.username,
            "account.update",
            { username: target.username, role: target.role, disabled: target.disabled }
          );
          return json({ ok: true, user: publicUser(target) });
        }
        return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
      }
      return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
    } catch (e) {
      return err("STORE", "\u4F3A\u670D\u5668\u932F\u8AA4\uFF1A" + e.message, 500, rid);
    }
  }
};
export {
  upload_default as default
};
