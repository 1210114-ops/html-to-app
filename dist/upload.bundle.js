// workers/shared.js
var VERSION = "2.5.1.0";
var MAX_BYTES = 10 * 1024 * 1024;
var MAX_ICON_BYTES = 512 * 1024;
async function listAllKeys(env, prefix = "") {
  const names = [];
  let cursor;
  for (; ; ) {
    const page = await env.APPS_KV.list({ prefix, limit: 1e3, ...cursor ? { cursor } : {} });
    for (const k of page.keys) names.push(k.name);
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return names;
}
function looksLikeHtml(html) {
  if (typeof html !== "string" || !html.trim()) return false;
  if (html.includes("\0")) return false;
  return /<(!doctype|html|head|body)[\s>]/i.test(html) || /<\/?[a-zA-Z][a-zA-Z0-9-]*(\s[^>]*)?\/?>/.test(html);
}
var normalizeTitle = (t) => typeof t === "string" && t.trim() ? t.trim().slice(0, 120) : null;
var normalizeNote = (n) => typeof n === "string" ? n.trim().slice(0, 500) : "";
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
var needsRehash = (stored) => !stored || (stored.iterations || 0) < PBKDF2_ITERATIONS;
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
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function listUsernames(env) {
  if (env.DB && env.READ_META_D1 === "on") {
    try {
      const { results } = await env.DB.prepare("SELECT username FROM users").all();
      if (results.length) return results.map((r) => r.username).sort();
    } catch {
    }
  }
  const names = await listAllKeys(env, "user:");
  return names.map((k) => k.slice(5)).filter(Boolean).sort();
}
async function saveUser(env, user) {
  await env.APPS_KV.put(`user:${user.username}`, JSON.stringify(user));
  if (env.DB) {
    const { pw, ...safe } = user;
    try {
      await env.DB.prepare("INSERT OR REPLACE INTO users VALUES (?,?,?,?,?)").bind(
        user.username,
        user.role,
        user.disabled ? 1 : 0,
        user.lastLoginAt || null,
        JSON.stringify(safe)
      ).run();
    } catch {
    }
  }
}
async function removeUser(env, username) {
  await env.APPS_KV.delete(`user:${username}`);
}
var publicUser = (u) => ({
  username: u.username,
  role: u.role,
  disabled: !!u.disabled,
  mustChangePassword: !!u.mustChangePassword,
  createdAt: u.createdAt,
  createdBy: u.createdBy,
  lastLoginAt: u.lastLoginAt || null,
  backupQuotaBytes: u.backupQuotaBytes ?? null
});
async function audit(env, actor, action, detail = {}) {
  try {
    const key = `audit:${(/* @__PURE__ */ new Date()).toISOString()}:${randomToken(6)}`;
    await env.APPS_KV.put(key, JSON.stringify({
      at: (/* @__PURE__ */ new Date()).toISOString(),
      actor,
      action,
      detail
    }), { expirationTtl: AUDIT_TTL });
    if (env.DB) await env.DB.prepare("INSERT INTO audit(at,actor,action,detail) VALUES (?,?,?,?)").bind((/* @__PURE__ */ new Date()).toISOString(), actor, action, JSON.stringify(detail)).run();
  } catch {
  }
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
  `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
];
async function tokenPrincipal(req, env) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer hta_")) return null;
  const token = auth.slice(7).trim();
  const raw = await env.APPS_KV.get(`apitoken:${await sha256Hex(token)}`);
  if (!raw) return null;
  let rec;
  try {
    rec = JSON.parse(raw);
  } catch {
    return null;
  }
  if (rec.revoked) return null;
  if (rec.expiresAt && Date.now() > Date.parse(rec.expiresAt)) return null;
  const user = await getUser(env, rec.owner);
  if (!user || user.disabled) return null;
  if (!rec.lastUsedAt || Date.now() - Date.parse(rec.lastUsedAt) > 36e5) {
    rec.lastUsedAt = (/* @__PURE__ */ new Date()).toISOString();
    await env.APPS_KV.put(`apitoken:${await sha256Hex(token)}`, JSON.stringify(rec));
  }
  return {
    username: rec.owner,
    role: "user",
    legacy: false,
    mustChangePassword: false,
    token: { id: rec.id, name: rec.name, scopes: rec.scopes || [] }
  };
}
var principalCache = /* @__PURE__ */ new Map();
function clearPrincipalCache() {
  principalCache.clear();
}
async function principal(req, env) {
  const tp = await tokenPrincipal(req, env);
  if (tp) return tp;
  const token = cookieValue(req, SESSION_COOKIE);
  if (token) {
    const hit = principalCache.get(token);
    if (hit && hit.exp > Date.now()) return hit.p;
  }
  if (token) {
    const raw = await env.APPS_KV.get(`session:${await sha256Hex(token)}`);
    if (raw) {
      let session;
      try {
        session = JSON.parse(raw);
      } catch {
        return null;
      }
      if (session.expiresAt > Date.now()) {
        const user = await getUser(env, session.username);
        if (user && !user.disabled && (user.sessionVersion || 1) === session.sessionVersion) {
          const p = {
            username: user.username,
            role: user.role,
            legacy: false,
            mustChangePassword: !!user.mustChangePassword
          };
          if (principalCache.size > 200) principalCache.clear();
          principalCache.set(token, { p, exp: Date.now() + 1e4 });
          return p;
        }
      }
    }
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
  const isBearer = (req.headers.get("authorization") || "").startsWith("Bearer ");
  if (mutation && !isBearer && !csrfOk(req))
    return { response: err("CSRF", "\u7F3A\u5C11\u5B89\u5168\u6A19\u982D\u6216\u4F86\u6E90\u4E0D\u7B26", 403, rid) };
  const p = await principal(req, env);
  if (!p) {
    if (isBearer) {
      try {
        const ip = req.headers.get("cf-connecting-ip") || "unknown";
        const key = `bearerfail:${ip}`;
        const cur = Number(await env.APPS_KV.get(key)) || 0;
        if (cur >= 20) return { response: err("RATE", "\u5617\u8A66\u6B21\u6578\u904E\u591A\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 429, rid) };
        await env.APPS_KV.put(key, String(cur + 1), { expirationTtl: 900 });
      } catch {
      }
    }
    return { response: err("AUTH", "\u672A\u767B\u5165\u6216\u767B\u5165\u5DF2\u5931\u6548", 401, rid) };
  }
  if (p.mustChangePassword) {
    const path = new URL(req.url).pathname;
    if (!["/api/me", "/api/change-password", "/api/logout"].includes(path))
      return { response: err("FORBIDDEN", "\u9996\u6B21\u767B\u5165\u8ACB\u5148\u8B8A\u66F4\u5BC6\u78BC", 403, rid) };
  }
  if (role === "admin" && p.role !== "admin")
    return { response: err("FORBIDDEN", "\u9700\u8981\u7BA1\u7406\u54E1\u6B0A\u9650", 403, rid) };
  return { principal: p };
}
var canAccessProject = (p, meta) => p.token ? meta.owner && meta.owner === p.username : p.role === "admin" || meta.owner && meta.owner === p.username;
var clientIp = (req) => req.headers.get("cf-connecting-ip") || "unknown";
var rateKeys = (req, username) => [`ratelimit:${clientIp(req)}:${username}`, `ratelimit:acct:${username}`];
async function rateLimitState(req, env, username) {
  let retryAfterMs = 0;
  for (const key of rateKeys(req, username)) {
    const raw = await env.APPS_KV.get(key);
    if (!raw) continue;
    let rec;
    try {
      rec = JSON.parse(raw);
    } catch {
      continue;
    }
    if (rec.lockedUntil > Date.now())
      retryAfterMs = Math.max(retryAfterMs, rec.lockedUntil - Date.now());
  }
  return { locked: retryAfterMs > 0, retryAfterMs };
}
async function recordLoginFailure(req, env, username) {
  for (const key of rateKeys(req, username)) {
    const raw = await env.APPS_KV.get(key);
    let rec = { count: 0, lockedUntil: 0 };
    if (raw) {
      try {
        rec = JSON.parse(raw);
      } catch {
      }
    }
    rec.count += 1;
    if (rec.count >= MAX_FAILS) {
      rec.lockedUntil = Date.now() + LOCK_MS * Math.min(8, 2 ** (rec.count - MAX_FAILS));
    }
    await env.APPS_KV.put(key, JSON.stringify(rec), { expirationTtl: 3600 });
  }
}
async function clearLoginFailures(req, env, username) {
  for (const key of rateKeys(req, username)) await env.APPS_KV.delete(key);
}

// workers/projects.js
var MAX_VERSIONS = 3;
var MAX_PROJECTS_PER_USER = 100;
var MAX_USER_BYTES = 200 * 1024 * 1024;
var randSuffix = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");
var blobKeyFor = (id, version) => version && version.blob || `html:${id}:v${version ? version.v : 1}`;
var iconKeyFor = (kind, id, version) => version && (kind === "icon180" ? version.iconKey180 : version.iconKey512) || `${kind}:${id}:v${version ? version.iconVersion : 1}`;
async function getMeta(env, id) {
  if (env.DB && env.READ_META_D1 === "on") {
    try {
      const row = await env.DB.prepare("SELECT meta_json FROM projects WHERE id=?").bind(id).first();
      if (row) return JSON.parse(row.meta_json);
    } catch {
    }
  }
  const raw = await env.APPS_KV.get(`meta:${id}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function saveMeta(env, meta) {
  await env.APPS_KV.put(`meta:${meta.id}`, JSON.stringify(meta));
  if (env.DB) {
    try {
      await env.DB.prepare("INSERT OR REPLACE INTO projects VALUES (?,?,?,?,?,?,?,?,?)").bind(
        meta.id,
        meta.owner || null,
        meta.title || null,
        meta.slug || null,
        meta.disabled ? 1 : 0,
        meta.deleted ? 1 : 0,
        meta.expiresAt || null,
        meta.updatedAt || null,
        JSON.stringify(meta)
      ).run();
    } catch {
    }
  }
}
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
    expiresAt: m.expiresAt || null,
    expired: !!(m.expiresAt && Date.now() > Date.parse(m.expiresAt)),
    tags: m.tags || [],
    pinned: !!m.pinned,
    slug: m.slug || null,
    shortUrl: m.slug ? `${appsOrigin2}/a/${m.slug}` : null,
    retention: m.retention || MAX_VERSIONS,
    pinnedVersions: m.pinnedVersions || [],
    createdAt: m.createdAt,
    updatedAt: m.updatedAt || m.createdAt,
    totalBytes: m.versions.reduce((s, v) => s + (v.size || 0) + (v.iconBytes || 0), 0)
  };
}
var publicVersions = (meta) => normalizeMeta(meta).versions.map((v) => {
  const { blob, iconKey180, iconKey512, ...pub } = v;
  return {
    ...pub,
    current: v.v === meta.currentVersion,
    pinned: (meta.pinnedVersions || []).includes(v.v)
  };
});
async function writeVersionBlobs(env, id, v, html, icons) {
  const suffix = randSuffix();
  const keys = { blob: `html:${id}:v${v}:${suffix}`, iconKey180: null, iconKey512: null };
  await env.APPS_KV.put(keys.blob, html);
  if (icons) {
    keys.iconKey180 = `icon180:${id}:v${v}:${suffix}`;
    keys.iconKey512 = `icon512:${id}:v${v}:${suffix}`;
    await env.APPS_KV.put(keys.iconKey180, icons.icon180Bytes);
    await env.APPS_KV.put(keys.iconKey512, icons.icon512Bytes);
  }
  return keys;
}
async function clearLegacyMirrors(env, id, { iconsOnly = false } = {}) {
  if (!iconsOnly) await env.APPS_KV.delete(`html:${id}`);
  await env.APPS_KV.delete(`icon180:${id}`);
  await env.APPS_KV.delete(`icon512:${id}`);
}
function planPrune(meta) {
  const retention = Math.max(1, Math.min(100, meta.retention || MAX_VERSIONS));
  const pinnedSet = new Set(meta.pinnedVersions || []);
  const sorted = [...meta.versions].sort((a, b) => a.v - b.v);
  const keepSet = new Set(sorted.filter((v) => v.v === meta.currentVersion || pinnedSet.has(v.v)).map((v) => v.v));
  for (const v of sorted.slice(-retention)) keepSet.add(v.v);
  const removed = sorted.filter((v) => !keepSet.has(v.v));
  meta.versions = meta.versions.filter((v) => keepSet.has(v.v));
  return removed;
}
async function deletePrunedBlobs(env, meta, removed) {
  for (const old of removed) {
    await env.APPS_KV.delete(blobKeyFor(meta.id, old));
    const iconStillUsed = meta.versions.some((v) => v.iconVersion === old.iconVersion && v.iconKey180 === old.iconKey180);
    if (old.iconVersion && !iconStillUsed) {
      await env.APPS_KV.delete(iconKeyFor("icon180", meta.id, old));
      await env.APPS_KV.delete(iconKeyFor("icon512", meta.id, old));
    }
  }
}
async function checkQuota(env, principal2, { isNew, addBytes }) {
  if (principal2.role === "admin" && !principal2.token) return;
  let count = 0, bytes = 0;
  const metaNames = await listAllKeys(env, "meta:");
  const metaRaws = await Promise.all(metaNames.map((n) => env.APPS_KV.get(n)));
  for (const raw of metaRaws) {
    if (!raw) continue;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      continue;
    }
    if (m.deleted || m.owner !== principal2.username) continue;
    count++;
    bytes += normalizeMeta(m).versions.reduce((sum, v) => sum + (v.size || 0) + (v.iconBytes || 0), 0);
  }
  const fail = (msg) => {
    const e = new Error(msg);
    e.code = "QUOTA";
    throw e;
  };
  if (isNew && count >= MAX_PROJECTS_PER_USER)
    fail(`\u5C08\u6848\u6578\u5DF2\u9054\u4E0A\u9650 ${MAX_PROJECTS_PER_USER} \u500B`);
  if (bytes + addBytes > MAX_USER_BYTES)
    fail(`\u5C08\u6848\u7E3D\u91CF\u5C07\u8D85\u904E ${MAX_USER_BYTES / 1048576}MB \u4E0A\u9650\uFF08\u76EE\u524D ${(bytes / 1048576).toFixed(1)}MB\uFF09`);
}
async function verifyBlob(env, key, sha) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const back = await env.APPS_KV.get(key);
    if (back && await sha256Hex(back) === sha) return true;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 300));
  }
  return false;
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
  expectedRev,
  requestId
}) {
  const sha = await sha256Hex(html);
  const iconSha = icons ? await sha256BytesHex(icons.icon180Bytes) : null;
  const iconBytes = icons ? icons.icon180Bytes.length + icons.icon512Bytes.length : 0;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await checkQuota(env, principal2, { isNew: !existingMeta, addBytes: fileSize + iconBytes });
  if (!existingMeta) {
    const keys2 = await writeVersionBlobs(env, id, 1, html, icons);
    if (!await verifyBlob(env, keys2.blob, sha)) throw new Error("STORE_VERIFY");
    const meta2 = {
      id,
      title: title || extractTitle(html, (fileName || "Web App").replace(/\.html?$/i, "")),
      owner: principal2.username,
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
        iconBytes,
        ...keys2
      }]
    };
    await saveMeta(env, meta2);
    await audit(env, principal2.username, "project.create", { id, title: meta2.title, request_id: requestId || null });
    return meta2;
  }
  let meta = await ensureMigrated(env, existingMeta);
  if (expectedRev == null || Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT");
    e.code = "CONFLICT";
    throw e;
  }
  const prev = currentVersion(meta);
  const v = Math.max(...meta.versions.map((x) => x.v)) + 1;
  const keys = await writeVersionBlobs(env, id, v, html, icons);
  if (!await verifyBlob(env, keys.blob, sha)) throw new Error("STORE_VERIFY");
  const version = {
    v,
    size: fileSize,
    sha256: sha,
    createdAt: now,
    by: principal2.username,
    note: note || "",
    iconSha: icons ? iconSha : prev ? prev.iconSha : null,
    iconVersion: icons ? v : prev ? prev.iconVersion : null,
    iconBytes: icons ? iconBytes : 0,
    blob: keys.blob,
    iconKey180: icons ? keys.iconKey180 : prev ? prev.iconKey180 || null : null,
    iconKey512: icons ? keys.iconKey512 : prev ? prev.iconKey512 || null : null
  };
  meta.versions.push(version);
  meta.currentVersion = v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = now;
  meta.size = fileSize;
  meta.sha256 = sha;
  meta.icon = !!version.iconSha;
  meta.iconSha = version.iconSha;
  if (title) meta.title = title;
  const removed = planPrune(meta);
  await saveMeta(env, meta);
  await deletePrunedBlobs(env, meta, removed);
  await clearLegacyMirrors(env, id);
  await audit(env, principal2.username, "project.update", { id, version: v, request_id: requestId || null });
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
  const html = await env.APPS_KV.get(blobKeyFor(meta.id, target));
  if (!html) return null;
  meta.currentVersion = target.v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.size = target.size;
  meta.sha256 = target.sha256;
  meta.icon = !!target.iconSha;
  meta.iconSha = target.iconSha;
  await saveMeta(env, meta);
  await clearLegacyMirrors(env, meta.id);
  await audit(env, principal2.username, "project.rollback", { id: meta.id, version: target.v });
  return meta;
}
async function deleteProject(env, principal2, meta) {
  meta = normalizeMeta(meta);
  for (const v of meta.versions) {
    await env.APPS_KV.delete(blobKeyFor(meta.id, v));
    if (v.iconVersion) {
      await env.APPS_KV.delete(iconKeyFor("icon180", meta.id, v));
      await env.APPS_KV.delete(iconKeyFor("icon512", meta.id, v));
    }
  }
  await env.APPS_KV.delete(`stats:${meta.id}`);
  await env.APPS_KV.delete(`html:${meta.id}`);
  await env.APPS_KV.delete(`icon180:${meta.id}`);
  await env.APPS_KV.delete(`icon512:${meta.id}`);
  meta.deleted = true;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  await saveMeta(env, meta);
  if (meta.slug) await env.APPS_KV.delete(`slug:${meta.slug}`).catch(() => {
  });
  await audit(env, principal2.username, "project.delete", { id: meta.id });
  return meta;
}
var d1Fail = { n: 0, until: 0 };
async function listProjects(env, principal2, appsOrigin2) {
  if (env.DB && env.READ_META_D1 === "on" && Date.now() > d1Fail.until) {
    try {
      const { results } = await env.DB.prepare(
        "SELECT meta_json FROM projects WHERE deleted=0"
      ).all();
      const metas2 = results.map((r) => JSON.parse(r.meta_json)).filter((m) => canAccessProject(principal2, m));
      const stats2 = await Promise.all(metas2.map((m) => env.APPS_KV.get(`stats:${m.id}`)));
      const out2 = metas2.map((meta, i) => {
        const pm = publicMeta(meta, appsOrigin2);
        try {
          const st = stats2[i] ? JSON.parse(stats2[i]) : null;
          pm.opens = st ? st.opens || 0 : 0;
          pm.lastOpenAt = st ? st.lastOpenAt : null;
        } catch {
          pm.opens = 0;
          pm.lastOpenAt = null;
        }
        return pm;
      });
      out2.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
      return out2;
    } catch {
      d1Fail.n++;
      if (d1Fail.n >= 3) {
        d1Fail.until = Date.now() + 6e4;
        d1Fail.n = 0;
      }
    }
  }
  let names;
  try {
    names = await listAllKeys(env, "meta:");
  } catch {
    return [];
  }
  const raws = await Promise.all(names.map((n) => env.APPS_KV.get(n)));
  const metas = [];
  for (const raw of raws) {
    if (!raw) continue;
    let meta;
    try {
      meta = JSON.parse(raw);
    } catch {
      continue;
    }
    if (meta.deleted || !canAccessProject(principal2, meta)) continue;
    metas.push(meta);
  }
  const stats = await Promise.all(metas.map((m) => env.APPS_KV.get(`stats:${m.id}`)));
  const out = metas.map((meta, i) => {
    const pm = publicMeta(meta, appsOrigin2);
    try {
      const st = stats[i] ? JSON.parse(stats[i]) : null;
      pm.opens = st ? st.opens || 0 : 0;
      pm.lastOpenAt = st ? st.lastOpenAt : null;
    } catch {
      pm.opens = 0;
      pm.lastOpenAt = null;
    }
    return pm;
  });
  out.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return out;
}
var statsCache = { at: 0, val: null };
async function storageStats(env) {
  if (statsCache.val && Date.now() - statsCache.at < 45e3) return statsCache.val;
  if (env.DB && env.READ_META_D1 === "on") {
    try {
      const { results } = await env.DB.prepare(
        "SELECT meta_json FROM projects WHERE deleted=0"
      ).all();
      let projects2 = 0, versions2 = 0, htmlBytes2 = 0, iconBytes2 = 0;
      const byOwner2 = {};
      for (const r of results) {
        const meta = normalizeMeta(JSON.parse(r.meta_json));
        projects2++;
        let ob = 0;
        for (const v of meta.versions) {
          versions2++;
          htmlBytes2 += v.size || 0;
          iconBytes2 += v.iconBytes || 0;
          ob += (v.size || 0) + (v.iconBytes || 0);
        }
        byOwner2[meta.owner || "(legacy)"] = (byOwner2[meta.owner || "(legacy)"] || 0) + ob;
      }
      const ac = await env.DB.prepare("SELECT COUNT(*) c FROM audit").first();
      const val = {
        projects: projects2,
        versions: versions2,
        htmlBytes: htmlBytes2,
        iconBytes: iconBytes2,
        totalOpens: 0,
        backupBytes: 0,
        auditKeys: ac ? ac.c : 0,
        totalBytes: htmlBytes2 + iconBytes2,
        quotaBytes: 1024 * 1024 * 1024,
        byOwner: byOwner2,
        note: "D1 \u7D71\u8A08\uFF08\u4E0D\u542B\u5099\u4EFD\u7A7A\u9593\u7D30\u9805\uFF09"
      };
      statsCache = { at: Date.now(), val };
      return val;
    } catch {
    }
  }
  let projects = 0, versions = 0, htmlBytes = 0, iconBytes = 0;
  const byOwner = {};
  const metaNames = await listAllKeys(env, "meta:");
  for (const raw of await Promise.all(metaNames.map((n) => env.APPS_KV.get(n)))) {
    if (!raw) continue;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const meta = normalizeMeta(parsed);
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
  let totalOpens = 0;
  const statsNames = await listAllKeys(env, "stats:");
  for (const raw of await Promise.all(statsNames.map((n) => env.APPS_KV.get(n)))) {
    if (!raw) continue;
    try {
      totalOpens += JSON.parse(raw).opens || 0;
    } catch {
    }
  }
  let backupBytes = 0;
  const bkNames = await listAllKeys(env, "backupmeta:");
  for (const raw of await Promise.all(bkNames.map((n) => env.APPS_KV.get(n)))) {
    if (!raw) continue;
    try {
      backupBytes += JSON.parse(raw).storedBytes || 0;
    } catch {
    }
  }
  const auditKeys = (await listAllKeys(env, "audit:")).length;
  return {
    projects,
    versions,
    htmlBytes,
    iconBytes,
    totalOpens,
    backupBytes,
    auditKeys,
    totalBytes: htmlBytes + iconBytes + backupBytes,
    quotaBytes: 1024 * 1024 * 1024,
    byOwner,
    note: "\u4F30\u7B97\u503C\uFF1A\u5C08\u6848\u7248\u672C\uFF0B\u5716\u6A19\uFF0B\u5099\u4EFD\u7A7A\u9593\uFF08gzip \u5F8C\uFF09\uFF1B\u4E0D\u542B audit \u5167\u5BB9\u3001session \u8207 KV \u5167\u90E8\u958B\u92B7"
  };
}

// workers/ui-a.js
var PAGE_A = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070A12">
<script nonce="__NONCE__">try{var t0=localStorage.getItem("hta-theme");if(t0)document.documentElement.dataset.theme=t0;}catch(e){}<\/script>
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
input,select,textarea{width:100%;max-width:100%;min-width:0;box-sizing:border-box;font-size:16px;padding:13px 14px;border-radius:16px;border:1px solid var(--line);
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
.proj-icon{cursor:pointer;transition:transform .18s cubic-bezier(.34,1.56,.64,1),filter .18s,box-shadow .18s;-webkit-tap-highlight-color:transparent}
.proj-icon:active{transform:scale(.88);filter:brightness(1.35) saturate(1.3);box-shadow:0 0 0 4px rgba(76,141,255,.45),0 6px 18px rgba(76,141,255,.5)}
@media (hover:hover){.proj-icon:hover{transform:scale(1.06)}}
@media (prefers-reduced-motion:reduce){.proj-icon{transition:none}.proj-icon:active,.proj-icon:hover{transform:none}}
.proj{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.proj img{width:56px;height:56px;border-radius:16px;flex:0 0 auto;background:rgba(255,255,255,.08);box-shadow:var(--hi)}
.proj .grow{flex:1 1 180px;min-width:0}
.proj .grow .muted{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.proj .actions{flex:1 1 100%;display:flex;gap:8px;flex-wrap:wrap}.proj .title{font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.badge{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted);background:rgba(255,255,255,.06)}
.badge.tag{background:rgba(62,207,142,.18);color:#3ECF8E}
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
.card{overflow-wrap:anywhere;word-break:break-word}
.card canvas{max-width:100%;height:auto;display:block}
.stat{background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.04));border:1px solid var(--line);border-radius:18px;padding:14px;box-shadow:var(--hi)}
.stat b{font-size:22px;display:block}
.timeline{border-left:2px solid var(--line);margin-left:8px;padding-left:18px}
.timeline .ver{position:relative;padding:10px 0}
.timeline .ver::before{content:"";position:absolute;left:-25px;top:16px;width:12px;height:12px;border-radius:50%;background:#1A2130;border:2px solid var(--muted)}
.timeline .ver.current::before{background:var(--accent);border-color:var(--accent)}
h2{font-size:17px;margin:4px 0 12px}h3{font-size:15px;margin:16px 0 8px}
.banner{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 14px 0;padding:12px 16px;border-radius:18px;color:#FFD9A0;font-size:14px;
background:rgba(255,179,64,.14);border:1px solid rgba(255,179,64,.45);box-shadow:var(--hi);
-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%)}
.qr-overlay{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:20px;background:rgba(4,6,12,.6);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.qr-card{max-width:380px;width:100%;text-align:center}
.qr-canvas{width:min(300px,80vw);height:auto;border-radius:16px;margin:10px auto;display:block}
.qr-card .row{justify-content:center}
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
.chip-row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.chip{border-radius:999px}
.chip-on{background:linear-gradient(135deg,#4C8DFF,#7C5CFF);color:#fff}
.guide-step{text-align:left;margin:8px 4px}
.pressing{transform:scale(.985);filter:brightness(1.12)}
.sheet-overlay{align-items:end;padding:0}
.sheet{max-width:520px;width:100%;border-radius:28px 28px 0 0;text-align:center;animation:sheet-up .28s cubic-bezier(.34,1.3,.64,1)}
@keyframes sheet-up{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
.sheet-item{display:block;width:100%;margin:8px 0;padding:14px;border-radius:16px}
@media (prefers-reduced-motion:reduce){.sheet{animation:none}.pressing{transform:none}}
html[data-theme="light"]{--bg:#EEF2F9;--line:rgba(20,30,60,.14);--text:#14203C;--muted:#5B6B8C}
html[data-theme="light"] body{background:radial-gradient(60% 50% at 20% 10%,rgba(76,141,255,.28),transparent),radial-gradient(50% 40% at 85% 90%,rgba(150,90,255,.22),transparent),radial-gradient(40% 40% at 70% 20%,rgba(0,200,180,.18),transparent),#EEF2F9}
html[data-theme="light"] .card{background:linear-gradient(160deg,rgba(255,255,255,.75),rgba(255,255,255,.45));border-color:rgba(255,255,255,.8);box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 12px 32px rgba(30,50,100,.14)}
html[data-theme="light"] input,html[data-theme="light"] select,html[data-theme="light"] textarea{background:rgba(255,255,255,.7);color:var(--text)}
html[data-theme="light"] .tabs,html[data-theme="light"] #fab{background:rgba(255,255,255,.55)}
html[data-theme="light"] header,html[data-theme="light"] .card.glass{background:rgba(255,255,255,.6);border-color:rgba(255,255,255,.85);box-shadow:inset 0 1px 0 rgba(255,255,255,.95),0 12px 32px rgba(30,50,100,.16)}
html[data-theme="light"] .banner{color:#8A5A00;background:rgba(255,179,64,.22)}
html[data-theme="light"] .skel-line{background:linear-gradient(90deg,rgba(20,40,90,.08),rgba(20,40,90,.2),rgba(20,40,90,.08));background-size:200% 100%}
html[data-theme="light"] nav.tabs button.active{color:#14203C;background:rgba(255,255,255,.85)}
html[data-theme="light"] a{color:#1D5FD6}
html[data-theme="light"] .badge{background:rgba(255,255,255,.55)}
html[data-theme="light"] button{background:linear-gradient(160deg,rgba(255,255,255,.85),rgba(255,255,255,.5))}
html[data-theme="light"] .stat{background:rgba(255,255,255,.55)}
html[data-theme="light"] .gauge{background:rgba(20,40,90,.12)}
.skel-line{height:16px;border-radius:8px;margin:10px 0;background:linear-gradient(90deg,rgba(255,255,255,.08),rgba(255,255,255,.22),rgba(255,255,255,.08));background-size:200% 100%;animation:shimmer 1.2s infinite}
.skel-line.w60{width:60%}.skel-line.w40{width:40%}.skel-line.w80{width:80%}
@keyframes shimmer{from{background-position:200% 0}to{background-position:-200% 0}}
.pull-hint{text-align:center;transition:transform .15s}
.preview{width:100%;height:320px;border:1px solid var(--line);border-radius:16px;background:#fff;margin:10px 0}
.dragging{outline:2px dashed var(--accent);outline-offset:-8px}
.token-out{word-break:break-all;font-family:ui-monospace,monospace;background:rgba(255,179,64,.15);padding:12px;border-radius:12px}
@media (prefers-reduced-motion:reduce){.skel-line{animation:none}}
.notice-card{position:relative;text-align:left}
.notice-close{position:absolute;top:12px;right:12px;border-radius:50%;width:36px;height:36px;padding:0}
.notice-body{white-space:pre-wrap;line-height:1.7}
.toast{position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translate(-50%,16px);opacity:0;transition:all .3s;z-index:80;background:rgba(20,26,42,.85);backdrop-filter:blur(18px) saturate(180%);-webkit-backdrop-filter:blur(18px) saturate(180%);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:10px 18px;font-size:14px;max-width:88vw;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.toast.show{transform:translate(-50%,0);opacity:1}
@media (prefers-reduced-motion:reduce){.toast{transition:none}}
</style></head>
<body>
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
<header><h1>HTML-to-App</h1><span class="badge">v__VERSION__</span><span class="badge" id="role-badge" hidden></span><span class="who" id="who"></span></header>
<div id="banner"></div>
<div id="pull-hint" class="muted" style="text-align:center;display:none;height:0;overflow:hidden"></div><main id="app"></main>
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
  const ctl = new AbortController();
  const timeoutMs = opts.timeout === undefined ? 15000 : opts.timeout;
  const timer = timeoutMs ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  let r;
  try {
    const { timeout, timeoutMessage, ...fetchOpts } = opts;
    r = await fetch(path, { ...fetchOpts, signal: ctl.signal,
      headers: { "x-requested-with": "fetch", ...(opts.headers || {}) } });
  } catch (e) {
    const timedOut = e && e.name === "AbortError";
    const err = new Error(timedOut
      ? (opts.timeoutMessage || "\u9023\u7DDA\u903E\u6642\uFF0C\u8ACB\u6AA2\u67E5\u7DB2\u8DEF\u5F8C\u91CD\u8A66")
      : "\u7DB2\u8DEF\u932F\u8AA4\uFF0C\u8ACB\u6AA2\u67E5\u7DB2\u8DEF\u5F8C\u91CD\u8A66");
    err.timeout = timedOut;
    err.network = !timedOut;
    throw err;
  } finally { if (timer) clearTimeout(timer); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error((data.error && data.error.message) || ("HTTP " + r.status));
    err.status = r.status;
    err.code = data.error && data.error.code;
    err.requestId = data.error && (data.error.request_id || data.error.requestId);
    // Session expired mid-use: go back to login instead of a dead UI.
    if (r.status === 401 && me) { me = null; renderLogin(); }
    if (r.status === 503 && data.maintenance && me && me.role !== "admin") {
      maint = data.maintenance; renderMaintenance();
    }
    throw err;
  }
  return data;
}
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); if (okMsg) alert(okMsg); return true; }
  catch { alert("\u8907\u88FD\u5931\u6557\uFF0C\u8ACB\u9577\u6309\u9023\u7D50\u624B\u52D5\u8907\u88FD"); return false; }
}
const apiJson = (path, method, body) => api(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
const fmtBytes = (n) => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
const fmtTime = (s) => s ? new Date(s).toLocaleString("zh-TW", { hour12: false }) : "-";

let maint = null;
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === "light" ? "#EEF2F9" : "#070A12";
  try { localStorage.setItem("hta-theme", t); } catch {}
}
function initTheme() {
  let t = null;
  try { t = localStorage.getItem("hta-theme"); } catch {}
  if (!t) t = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  applyTheme(t);
}
async function boot() {
  initTheme();
  app.replaceChildren(skeletonCards());
  const status = await api("/api/bootstrap-status").catch(() => ({}));
  maint = status.maintenance || null;
  let pendingNotice = null;
  try { const d = await api("/api/me"); me = d.principal; pendingNotice = d.notice; }
  catch {
    if (maint && maint.active && !status.needsSetup) return renderMaintenance();
    return renderLogin(status);
  }
  if (maint && maint.active && me.role !== "admin") return renderMaintenance();
  if (maint && maint.active && me.role === "admin") {
    const b = el("div", "banner");
    b.append(el("span", "", "\u26A0\uFE0F \u7DAD\u8B77\u6A21\u5F0F\u958B\u555F\u4E2D\uFF1A\u4E00\u822C\u4F7F\u7528\u8005\u76EE\u524D\u7121\u6CD5\u5B58\u53D6\u5F8C\u53F0\u3002"),
      btn("\u7D50\u675F\u7DAD\u8B77\u6A21\u5F0F", "small", async () => {
        if (!confirm("\u78BA\u5B9A\u7D50\u675F\u7DAD\u8B77\u6A21\u5F0F\uFF1F\u4E00\u822C\u4F7F\u7528\u8005\u5C07\u53EF\u7ACB\u5373\u5B58\u53D6\u5F8C\u53F0\u3002")) return;
        try {
          await apiJson("/api/admin/maintenance", "PUT",
            { enabled: false, contentMaintenance: false, message: "", startsAt: null, endsAt: null });
          location.reload();
        } catch (e) { alert(e.message); }
      }));
    document.getElementById("banner").replaceChildren(b);
  }
  if (pendingNotice) showNotice(pendingNotice);
  document.getElementById("who").textContent = me.username;
  const badge = document.getElementById("role-badge");
  badge.hidden = false; badge.textContent = me.role;
  if (me.mustChangePassword) {
    tabsEl.hidden = true; fab.hidden = true;
    return renderSettings("\u9996\u6B21\u767B\u5165\u8ACB\u5148\u8B8A\u66F4\u5BC6\u78BC");
  }
  renderTabs();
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
  pullState.reload = id === "upload" ? null : () => showTab(id);
  pullState.hint = document.getElementById("pull-hint");
  attachPullRefresh(pullState.hint, pullState.reload);
  for (const b of tabsEl.children) b.className = b.dataset.tab === id ? "active" : "";
  const r = ({ projects: renderProjects, upload: renderUpload, backups: renderBackups,
     overview: renderOverview, accounts: renderAccounts,
     settings: () => renderSettings() })[id]();
  if (r && r.catch) r.catch((e) => {
    const card = el("div", "card");
    card.append(el("p", "err", e.message), btn("\u91CD\u8A66", "small", () => showTab(id)));
    app.replaceChildren(card);
  });
  window.scrollTo(0, 0);
}

// ---------- \u767B\u5165 / \u521D\u59CB\u8A2D\u5B9A ----------
async function renderLogin(status) {
  tabsEl.hidden = true; fab.hidden = true;
  status = status || await api("/api/bootstrap-status").catch(() => ({}));
  const card = el("div", "card glass login-wrap");
  if (status.needsSetup) {
    card.append(el("h2", "", "\u5EFA\u7ACB\u7B2C\u4E00\u500B\u7BA1\u7406\u54E1\u5E33\u865F"),
      el("p", "muted", "\u7528\u90E8\u7F72\u6642\u8A2D\u5B9A\u7684\u8A2D\u5B9A\u5BC6\u78BC\u9A57\u8B49\u8EAB\u5206\uFF0C\u5EFA\u7ACB\u5F8C\u5373\u4EE5\u5E33\u865F\u5BC6\u78BC\u767B\u5165\u3002\u5E33\u865F\u53EA\u80FD\u7531\u7BA1\u7406\u54E1\u5728\u5F8C\u53F0\u65B0\u589E\uFF0C\u4E0D\u958B\u653E\u8A3B\u518A\u3002"));
    const legacy = el("input"); legacy.type = "password"; legacy.placeholder = "\u8A2D\u5B9A\u5BC6\u78BC"; legacy.autocomplete = "current-password";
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
    card.append(user, pw, errBox, btn("\u767B\u5165", "primary", doLogin),
      el("p", "muted", "\u63D0\u793A\uFF1AiPhone \u4E0A Safari \u8207\u4E3B\u756B\u9762 App \u7684\u767B\u5165\u72C0\u614B\u4E92\u4E0D\u76F8\u901A\uFF0C\u8ACB\u5728\u540C\u4E00\u500B\u74B0\u5883\uFF08\u90FD\u5728 Safari \u6216\u90FD\u5728\u4E3B\u756B\u9762 App\uFF09\u767B\u5165\u4E26\u4F7F\u7528\uFF0C\u907F\u514D\u770B\u4F3C\u4E00\u76F4\u8981\u91CD\u65B0\u767B\u5165\u3002\u7BA1\u7406\u54E1\u767B\u5165\u6709\u6548\u671F 24 \u5C0F\u6642\u3001\u4E00\u822C\u4F7F\u7528\u8005 7 \u5929\u3002"));
  }
  app.replaceChildren(card);
}

function skeletonCards() {
  const wrap = el("div");
  for (let i = 0; i < 3; i++) {
    const c = el("div", "card skel");
    c.append(el("div", "skel-line w60"), el("div", "skel-line w40"), el("div", "skel-line w80"));
    wrap.append(c);
  }
  return wrap;
}
const pullState = { hint: null, reload: null, startY: null, registered: false };
function attachPullRefresh(hint, reload) {
  pullState.hint = hint; pullState.reload = reload;
  if (pullState.registered) return; // register document listeners only once
  pullState.registered = true;
  document.addEventListener("touchstart", (e) => {
    if (window.scrollY <= 0 && pullState.hint && pullState.hint.isConnected)
      pullState.startY = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (pullState.startY == null || !pullState.hint) return;
    const dy = e.touches[0].clientY - pullState.startY;
    if (dy > 10) { pullState.hint.style.display = "block"; pullState.hint.style.height = "auto"; }
    pullState.hint.textContent = dy > 70 ? "\u653E\u958B\u91CD\u65B0\u6574\u7406" : "\u2193 \u4E0B\u62C9\u91CD\u65B0\u6574\u7406";
    pullState.hint.style.transform = "translateY(" + Math.min(dy / 3, 30) + "px)";
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (pullState.startY != null &&
        e.changedTouches[0].clientY - pullState.startY > 70 && pullState.reload)
      pullState.reload();
    pullState.startY = null;
    if (pullState.hint) { pullState.hint.style.transform = "";
      pullState.hint.style.display = "none"; pullState.hint.style.height = "0"; }
  }, { passive: true });
}
// ---------- \u5C08\u6848\u6E05\u55AE ----------
const projView = { q: "", sort: "updated", tag: null };
async function renderProjects() {
  const cacheKey = "hta-projects-" + (me ? me.username : "");
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(cacheKey) || "null"); } catch {}
  if (cached && cached.length) { projects = cached; }
  else app.replaceChildren(skeletonCards());
  try {
    projects = (await api("/api/projects")).projects;
    try { localStorage.setItem(cacheKey, JSON.stringify(projects)); } catch {}
  } catch (e) {
    if (e.status === 401) { try { localStorage.removeItem(cacheKey); } catch {} }
    if (!cached || !cached.length) { app.replaceChildren(el("p", "err", e.message)); return; }
    showToast("\u{1F4F4} \u96E2\u7DDA/\u8F09\u5165\u5931\u6557\uFF0C\u986F\u793A\u4E0A\u6B21\u5217\u8868");
  }
  const search = el("input"); search.placeholder = "\u{1F50D} \u641C\u5C0B\u540D\u7A31\u3001\u64C1\u6709\u8005\u6216\u6A19\u7C64";
  search.value = projView.q;
  const sortSel = el("select");
  for (const [v, t] of [["updated", "\u6700\u8FD1\u66F4\u65B0"], ["title", "\u540D\u7A31"], ["size", "\u5927\u5C0F"], ["created", "\u5EFA\u7ACB\u6642\u9593"]]) {
    const o = el("option", "", "\u6392\u5E8F\uFF1A" + t); o.value = v; sortSel.append(o);
  }
  const list = el("div");
  const chipRow = el("div", "chip-row");
  const allTags = [...new Set(projects.flatMap((p) => p.tags || []))];
  let activeTag = projView.tag;
  sortSel.value = projView.sort;
  const resultInfo = el("p", "muted");
  const drawChips = () => {
    chipRow.replaceChildren(...allTags.map((t) => {
      const c = btn(t, "small chip" + (activeTag === t ? " chip-on" : ""), () => {
        activeTag = activeTag === t ? null : t; projView.tag = activeTag; drawChips(); draw();
      });
      return c;
    }));
  };
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    let rows = projects.filter((p) => (!q || p.title.toLowerCase().includes(q)
      || (p.owner || "").toLowerCase().includes(q)
      || (p.tags || []).some((t) => t.toLowerCase().includes(q)))
      && (!activeTag || (p.tags || []).includes(activeTag)));
    const key = sortSel.value;
    rows = [...rows].sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      if (key === "title") return a.title.localeCompare(b.title, "zh-Hant");
      if (key === "size") return (b.size || 0) - (a.size || 0);
      if (key === "created") return (b.createdAt || "").localeCompare(a.createdAt || "");
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
    resultInfo.textContent = (q || activeTag)
      ? "\u627E\u5230 " + rows.length + " \u500B\u5C08\u6848" : "";
    list.replaceChildren(...(rows.length ? rows.map(projectCard)
      : [el("div", "card", (q || activeTag) ? "\u6C92\u6709\u7B26\u5408\u7684\u5C08\u6848\uFF0C\u63DB\u500B\u95DC\u9375\u5B57\u6216\u6E05\u9664\u7BE9\u9078\u3002" : "\u5C1A\u7121\u5C08\u6848\uFF0C\u9EDE\u53F3\u4E0B \uFF0B \u4E0A\u50B3\u7B2C\u4E00\u500B HTML\u3002")]));
  };
  const clearBtn = btn("\u6E05\u9664\u641C\u5C0B", "small", () => {
    search.value = ""; activeTag = null;
    projView.q = ""; projView.tag = null;
    drawChips(); draw(); search.focus();
  });
  let searchTimer = null;
  search.oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { projView.q = search.value; draw(); }, 200);
  };
  sortSel.onchange = () => { projView.sort = sortSel.value; draw(); };
  drawChips();
  const soon = projects.filter((p) => p.expiresAt && !p.expired
    && Date.parse(p.expiresAt) - Date.now() < 7 * 86400000);
  const expiredList = projects.filter((p) => p.expired);
  const notices = [];
  if (expiredList.length) notices.push(el("div", "banner",
    "\u23F0 " + expiredList.length + " \u500B\u5C08\u6848\u9023\u7D50\u5DF2\u5230\u671F\uFF1A" + expiredList.map((p) => p.title).join("\u3001")));
  if (soon.length) notices.push(el("div", "banner",
    "\u23F0 " + soon.length + " \u500B\u5C08\u6848\u5C07\u5728 7 \u5929\u5167\u5230\u671F\uFF1A" + soon.map((p) => p.title).join("\u3001")));
  const pullHint = el("p", "muted pull-hint", "\u2193 \u4E0B\u62C9\u91CD\u65B0\u6574\u7406");

  const batchBar = el("div", "card row");
  window.updateBatchBar = () => {
    batchBar.replaceChildren(
      btn(batchMode ? "\u7D50\u675F\u591A\u9078" : "\u2611\uFE0F \u6279\u6B21\u64CD\u4F5C", "small", () => {
        batchMode = !batchMode; if (!batchMode) batchSel.clear(); renderProjects();
      }),
      ...(batchMode ? [
        el("span", "muted", "\u5DF2\u9078 " + batchSel.size + " \u500B"),
        btn("\u6279\u6B21\u5099\u4EFD", "small", async () => {
          let ok = 0; const fails = [];
          for (const id of batchSel) {
            try { await apiJson("/api/backups", "POST", { projectId: id }); ok++; }
            catch (e) { fails.push(id + ": " + (e.message || e)); }
          }
          showToast("\u{1F4BE} \u5DF2\u5099\u4EFD " + ok + " \u500B\u5C08\u6848" + (fails.length ? "\uFF0C\u5931\u6557 " + fails.length : ""));
          if (fails.length) alert("\u6279\u6B21\u5099\u4EFD\u5931\u6557\u6E05\u55AE:" + String.fromCharCode(10) + fails.join(String.fromCharCode(10)));
        }),
        btn("\u6279\u6B21\u52A0\u6A19\u7C64", "small", async () => {
          const tag = prompt("\u8F38\u5165\u8981\u52A0\u4E0A\u7684\u6A19\u7C64");
          if (!tag) return;
          let ok = 0;
          for (const id of batchSel) {
            const proj = projects.find((x) => x.id === id);
            if (!proj) continue;
            try {
              await apiJson("/api/projects/" + id, "PATCH", {
                tags: [...new Set([...(proj.tags || []), tag.trim()])], expectedRev: proj.rev });
              ok++;
            } catch {}
          }
          showToast("\u{1F3F7}\uFE0F \u5DF2\u70BA " + ok + " \u500B\u5C08\u6848\u52A0\u6A19\u7C64"); renderProjects();
        }),
        btn("\u6279\u6B21\u522A\u9664", "small danger", async () => {
          if (!batchSel.size || !confirm("\u78BA\u5B9A\u522A\u9664\u5DF2\u9078 " + batchSel.size + " \u500B\u5C08\u6848\uFF1F\u9023\u7D50\u5C07\u5931\u6548\u3002")) return;
          let ok = 0; const fails = [];
          for (const id of [...batchSel]) {
            try { await api("/api/projects/" + id, { method: "DELETE" }); ok++; }
            catch (e) { fails.push(id + ": " + (e.message || e)); }
          }
          batchSel.clear(); batchMode = false;
          showToast("\u{1F5D1}\uFE0F \u5DF2\u522A\u9664 " + ok + " \u500B\u5C08\u6848" + (fails.length ? "\uFF0C\u5931\u6557 " + fails.length : ""));
          if (fails.length) alert("\u6279\u6B21\u522A\u9664\u5931\u6557\u6E05\u55AE:" + String.fromCharCode(10) + fails.join(String.fromCharCode(10)));
          renderProjects();
        }),
      ] : []));
  };
  updateBatchBar();
  app.replaceChildren(el("h2", "", "\u5C08\u6848\uFF08" + projects.length + "\uFF09"), ...notices, pullHint, batchBar, search, chipRow, sortSel, clearBtn, resultInfo, list);
  attachPullRefresh(pullHint, () => renderProjects());
  draw();
}
const batchSel = new Set();
let batchMode = false;
function projectCard(p) {
  const card = el("div", "card proj");
  if (batchMode) {
    const cb = el("input"); cb.type = "checkbox"; cb.checked = batchSel.has(p.id);
    cb.style.width = "26px"; cb.style.height = "26px";
    cb.onchange = () => { cb.checked ? batchSel.add(p.id) : batchSel.delete(p.id); updateBatchBar(); };
    card.append(cb);
  }
  const img = el("img", "proj-icon"); img.src = p.iconUrl; img.alt = "";
  img.title = "\u958B\u555F\u5C08\u6848";
  img.onclick = () => window.open(p.url, "_blank");
  const grow = el("div", "grow");
  const titleRow = el("div", "row");
  titleRow.append(el("span", "title", (p.pinned ? "\u{1F4CC} " : "") + p.title));
  if (p.disabled) titleRow.append(el("span", "badge off", "\u5DF2\u505C\u7528"));
  if (p.expired) titleRow.append(el("span", "badge off", "\u5DF2\u5230\u671F"));
  else if (p.expiresAt) titleRow.append(el("span", "badge", "\u5230\u671F " + fmtTime(p.expiresAt)));
  for (const t of p.tags || []) titleRow.append(el("span", "badge tag", t));
  grow.append(titleRow, el("div", "muted",
    "v" + p.currentVersion + " \xB7 " + fmtBytes(p.size) + " \xB7 " + (p.owner || "\u820A\u5C08\u6848") + " \xB7 " + fmtTime(p.updatedAt)
    + " \xB7 \u7D04\u958B\u555F " + (p.opens || 0) + " \u6B21"));
  const actions = el("div", "actions");
  const open = btn("\u958B\u555F", "small", () => window.open(p.url, "_blank"));
  const copy = btn("\u8907\u88FD\u9023\u7D50", "small", async () => {
    if (await copyText(p.url)) copy.textContent = "\u5DF2\u8907\u88FD";
  });
  const detail = btn("\u7248\u672C", "small", () => renderDetail(p));
  const dl = btn("\u4E0B\u8F09 HTML", "small", () => { location.href = "/api/projects/" + p.id + "/download"; });
  const qrBtn = btn("QR Code", "small", () => showQr(p));
  const pinBtn = btn(p.pinned ? "\u53D6\u6D88\u91D8\u9078" : "\u91D8\u9078", "small", async () => {
    try { await apiJson("/api/projects/" + p.id, "PATCH", { pinned: !p.pinned, expectedRev: p.rev }); renderProjects(); }
    catch (e) { alert(e.message); }
  });
  const guideBtn = btn("\u52A0\u5165\u4E3B\u756B\u9762", "small", () => showHomeGuide(p));
  actions.append(open, copy, dl, qrBtn, guideBtn, pinBtn, detail);
  card.append(img, grow, actions);
  attachLongPress(card, p);
  return card;
}

// ---------- \u5C08\u6848\u8A73\u60C5 / \u7248\u672C ----------
async function renderDetail(p) {
  app.replaceChildren(skeletonCards());
  let d;
  try { d = await api("/api/projects/" + p.id); }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const proj = d.project;
  const head = el("div", "card");
  const img = el("img", "proj-icon"); img.src = proj.iconUrl; img.width = 56; img.height = 56; img.style.borderRadius = "14px";
  img.title = "\u958B\u555F\u5C08\u6848";
  img.onclick = () => window.open(proj.url, "_blank");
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
    btn("QR Code", "small", () => showQr(proj)),
    btn("\u5099\u4EFD\u6B64\u5C08\u6848", "small", async () => {
      const includeVersions = confirm("\u5099\u4EFD\u300C" + proj.title + "\u300D\u5230\u500B\u4EBA\u5099\u4EFD\u7A7A\u9593\uFF0810MB \u914D\u984D\uFF09\uFF1F\\n\u6309\u78BA\u5B9A = \u542B\u5168\u90E8\u7248\u672C\uFF1B\u6309\u53D6\u6D88 = \u53EA\u5099\u76EE\u524D\u7248\u672C\u3002");
      try {
        const d = await apiJson("/api/backups", "POST", { projectId: proj.id, includeVersions });
        alert("\u5099\u4EFD\u5B8C\u6210\uFF0C\u7528\u91CF " + fmtBytes(d.usedBytes) + " / " + fmtBytes(d.quotaBytes) +
          (d.warnings && d.warnings.length ? "\\n\u8B66\u544A\uFF1A" + d.warnings.join("\uFF1B") : ""));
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
  const settings = el("div", "card");
  settings.append(el("h2", "", "\u5C08\u6848\u8A2D\u5B9A"));
  const expInput = el("input"); expInput.type = "datetime-local";
  if (proj.expiresAt) {
    const d = new Date(proj.expiresAt);
    expInput.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const tagInput = el("input"); tagInput.value = (proj.tags || []).join(", ");
  tagInput.placeholder = "\u6A19\u7C64\uFF0C\u9017\u865F\u5206\u9694\uFF08\u6700\u591A 10 \u500B\uFF09";
  const retInput = el("input"); retInput.type = "number";
  retInput.min = "1"; retInput.max = me.role === "admin" ? "100" : "10";
  retInput.value = proj.retention || 3;
  const slugInput = el("input"); slugInput.value = proj.slug || "";
  slugInput.placeholder = "\u81EA\u8A02\u77ED\u9023\u7D50\uFF083\u201332 \u5B57\u5C0F\u5BEB\u82F1\u6578/\u9023\u5B57\u865F\uFF0C\u7559\u7A7A\u53D6\u6D88\uFF09";
  settings.append(
    el("label", "", "\u9023\u7D50\u5230\u671F\u6642\u9593\uFF08\u7559\u7A7A = \u6C38\u4E0D\u5230\u671F\uFF1B\u5230\u671F\u5F8C\u5167\u5BB9\u56DE 410\uFF09"), expInput,
    el("label", "", "\u6A19\u7C64"), tagInput,
    el("label", "", "\u4FDD\u7559\u7248\u672C\u6578\uFF08\u4E00\u822C\u5E33\u865F 1\u201310\uFF0C\u7BA1\u7406\u54E1 1\u2013100\uFF1B\u91D8\u9078\u8A08\u5165\u984D\u5EA6\uFF09"), retInput,
    el("label", "", "\u81EA\u8A02\u77ED\u9023\u7D50\uFF08\u597D\u8A18\u4F46\u53EF\u88AB\u731C\u6E2C\uFF0C\u52FF\u653E\u654F\u611F\u5167\u5BB9\uFF1B\u96A8\u6A5F\u9023\u7D50\u4ECD\u53EF\u7528\uFF09"), slugInput,
    btn("\u5132\u5B58\u8A2D\u5B9A", "primary", async () => {
      try {
        await apiJson("/api/projects/" + proj.id, "PATCH", {
          expiresAt: expInput.value ? new Date(expInput.value).toISOString() : null,
          tags: tagInput.value.split(",").map((t) => t.trim()).filter(Boolean),
          retention: Number(retInput.value), expectedRev: proj.rev,
          slug: slugInput.value.trim() || null,
        });
        renderDetail(proj);
      } catch (e) { errBox.textContent = e.message; }
    }));
  tl.append(el("h2", "", "\u7248\u672C\u6B77\u53F2\uFF08\u4FDD\u7559\u6700\u8FD1 " + (proj.retention || 3) + " \u7248\uFF0C\u91D8\u9078\u4E0D\u4FEE\u526A\uFF09"));
  const timeline = el("div", "timeline");
  for (const v of [...d.versions].reverse()) {
    const row = el("div", "ver" + (v.current ? " current" : ""));
    row.append(el("div", "", "v" + v.v + (v.current ? "\uFF08\u76EE\u524D\u7248\u672C\uFF09" : "") + (v.pinned ? " \u{1F4CC}" : "") + (v.note ? " \xB7 " + v.note : "")),
      el("div", "muted", fmtTime(v.createdAt) + " \xB7 " + fmtBytes(v.size) + " \xB7 " + (v.by || "-") + " \xB7 sha " + (v.sha256 || "").slice(0, 8)));
    row.append(btn(v.pinned ? "\u53D6\u6D88\u91D8\u9078" : "\u91D8\u9078\u6B64\u7248", "small", async () => {
      try { await apiJson("/api/projects/" + proj.id + "/pin-version", "POST",
        { version: v.v, pinned: !v.pinned, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }));
    if (!v.current) row.append(btn("\u56DE\u6EFE\u5230\u6B64\u7248", "small", async () => {
      if (!confirm("\u56DE\u6EFE\u5230 v" + v.v + "\uFF1F\u9023\u7D50\u4E0D\u8B8A\uFF0C\u5167\u5BB9\u63DB\u56DE\u8A72\u7248\u3002")) return;
      try { await apiJson("/api/projects/" + proj.id + "/rollback", "POST", { version: v.v, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }));
    timeline.append(row);
  }
  tl.append(timeline);
  app.replaceChildren(head, settings, tl);
}

// ---------- \u4E0A\u50B3 ----------
async function renderUpload(target) {
  app.replaceChildren(skeletonCards());
  try {
    projects = (await api("/api/projects")).projects;
  } catch (e) {
    // Never fall back to an empty list: a missing target would silently
    // become "new project" and the user would create a duplicate.
    const card = el("div", "card");
    card.append(el("h2", "", "\u4E0A\u50B3 HTML"),
      el("p", "err", "\u5C08\u6848\u6E05\u55AE\u8F09\u5165\u5931\u6557\uFF0C\u7121\u6CD5\u78BA\u8A8D\u66F4\u65B0\u76EE\u6A19\uFF0C\u8ACB\u91CD\u8A66\uFF1A" + e.message
        + (e.requestId ? "\uFF08request_id: " + e.requestId + "\uFF09" : "")),
      btn("\u91CD\u8A66", "primary", () => renderUpload(target)));
    app.replaceChildren(card);
    return;
  }
  if (target && !projects.some((p) => p.id === target.id)) {
    const card = el("div", "card");
    card.append(el("h2", "", "\u4E0A\u50B3 HTML"),
      el("p", "err", "\u76EE\u6A19\u5C08\u6848\u300C" + target.title + "\u300D\u4E0D\u5728\u4F60\u7684\u5C08\u6848\u6E05\u55AE\u4E2D\uFF08\u53EF\u80FD\u5DF2\u88AB\u522A\u9664\u6216\u8F49\u79FB\uFF09\uFF0C\u5DF2\u505C\u6B62\u4E0A\u50B3\u4EE5\u514D\u8AA4\u5EFA\u65B0\u5C08\u6848\u3002"),
      btn("\u91CD\u65B0\u6574\u7406\u6E05\u55AE", "primary", () => renderUpload()));
    app.replaceChildren(card);
    return;
  }
  const card = el("div", "card");
  card.append(el("h2", "", target ? "\u66F4\u65B0\u300C" + target.title + "\u300D" : "\u4E0A\u50B3 HTML"));
  const select = el("select");
  const fillSelect = (keepId) => {
    const optNew = el("option", "", "\uFF0B \u65B0\u5C08\u6848"); optNew.value = "";
    select.replaceChildren(optNew, ...projects.map((p) => {
      const o = el("option", "", "\u66F4\u65B0\uFF1A" + p.title + "\uFF08v" + p.currentVersion + "\uFF09");
      o.value = p.id; o.dataset.rev = p.rev; return o;
    }));
    select.value = keepId || "";
  };
  fillSelect(target ? target.id : "");
  const file = el("input"); file.type = "file"; file.accept = ".html,.htm,text/html";
  const fileLabel = el("label", "", "HTML \u6A94\u6848\uFF08\u4E0A\u9650 10MB\uFF09");
  const paste = el("textarea"); paste.rows = 10;
  paste.placeholder = "\u6216\u76F4\u63A5\u8CBC\u4E0A HTML \u7A0B\u5F0F\u78BC";
  paste.style.fontFamily = "ui-monospace, monospace"; paste.style.fontSize = "13px";
  const sourceHint = el("p", "muted", "\u76EE\u524D\u4F7F\u7528\u4F86\u6E90\uFF1A\u5C1A\u672A\u9078\u64C7");
  const title = el("input"); title.placeholder = "\u81EA\u8A02\u540D\u7A31\uFF08\u9078\u586B\uFF0C\u7559\u7A7A\u7528 <title>\uFF09";
  const note = el("input"); note.placeholder = "\u7248\u672C\u5099\u8A3B\uFF08\u9078\u586B\uFF09";
  const icon = el("input"); icon.type = "file"; icon.accept = "image/*";
  const bg = el("input"); bg.type = "color"; bg.value = "#111111"; bg.style.width = "80px";
  const prev = el("img"); prev.width = 72; prev.height = 72; prev.style.borderRadius = "16px"; prev.hidden = true;
  const out = el("div"); const errBox = el("div", "err");
  const MAX_UPLOAD = 10 * 1024 * 1024;
  const pasteBytes = () => new TextEncoder().encode(paste.value).length;
  const refreshSource = () => {
    const pasted = paste.value.trim();
    if (pasted) {
      sourceHint.textContent = "\u76EE\u524D\u4F7F\u7528\u4F86\u6E90\uFF1A\u8CBC\u4E0A\u5167\u5BB9\uFF08" + fmtBytes(pasteBytes())
        + "\uFF09\uFF1B\u5DF2\u9078\u6A94\u6848\u5C07\u88AB\u5FFD\u7565\uFF0C\u6E05\u7A7A\u8CBC\u4E0A\u5340\u53EF\u6539\u7528\u6A94\u6848";
      file.style.opacity = "0.45"; fileLabel.style.opacity = "0.45";
    } else if (file.files[0]) {
      sourceHint.textContent = "\u76EE\u524D\u4F7F\u7528\u4F86\u6E90\uFF1A\u6A94\u6848 " + file.files[0].name
        + "\uFF08" + fmtBytes(file.files[0].size) + "\uFF09";
      file.style.opacity = ""; fileLabel.style.opacity = "";
    } else {
      sourceHint.textContent = "\u76EE\u524D\u4F7F\u7528\u4F86\u6E90\uFF1A\u5C1A\u672A\u9078\u64C7";
      file.style.opacity = ""; fileLabel.style.opacity = "";
    }
  };
  file.onchange = () => {
    const f = file.files[0];
    if (f && !/.html?$/i.test(f.name)) {
      errBox.textContent = "\u53EA\u63A5\u53D7 .html / .htm \u6A94\u6848\uFF0C\u5DF2\u6E05\u9664\u9078\u64C7";
      file.value = "";
    } else if (f && f.size > MAX_UPLOAD) {
      errBox.textContent = "\u6A94\u6848 " + fmtBytes(f.size) + " \u8D85\u904E 10MB \u4E0A\u9650\uFF0C\u5DF2\u6E05\u9664\u9078\u64C7";
      file.value = "";
    } else if (f && f.size === 0) {
      errBox.textContent = "\u7A7A\u6A94\u6848\uFF0C\u5DF2\u6E05\u9664\u9078\u64C7";
      file.value = "";
    } else errBox.textContent = "";
    refreshSource();
  };
  let iconBlobs = null, iconFailed = false;
  async function normalizeIcon(f, bgColor) {
    const bmp = await createImageBitmap(f).catch(() => null);
    let img = bmp;
    if (!img) img = await new Promise((res, rej) => {
      const i = new Image(); const u = URL.createObjectURL(f);
      i.onload = () => { URL.revokeObjectURL(u); res(i); };
      i.onerror = (e) => { URL.revokeObjectURL(u); rej(e); };
      i.src = u;
    });
    const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2;
    const encode = (c) => new Promise((r) => c.toBlob(r, "image/png"));
    const draw = (size, source, sSide) => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d"); x.fillStyle = bgColor; x.fillRect(0, 0, size, size);
      if (sSide) x.drawImage(source, 0, 0, sSide, sSide, 0, 0, size, size);
      else x.drawImage(source, sx, sy, side, side, 0, 0, size, size);
      return c;
    };
    const make = async (size) => {
      let canvas = draw(size, img, 0);
      let blob = await encode(canvas);
      if (!blob) throw new Error("\u5716\u6A19\u7DE8\u78BC\u5931\u6557\uFF0C\u8ACB\u6539\u9078 JPG/PNG \u5716\u7247");
      // Photos at 512px often exceed the server 512KB cap: posterize in
      // steps, then downscale-then-upscale to shed detail, retrying each.
      for (const step of [32, 64, 128]) {
        if (blob.size <= 500 * 1024) break;
        const x = canvas.getContext("2d");
        const d = x.getImageData(0, 0, size, size);
        for (let i = 0; i < d.data.length; i += 4)
          for (let j = 0; j < 3; j++) d.data[i + j] = Math.round(d.data[i + j] / step) * step;
        x.putImageData(d, 0, 0);
        blob = await encode(canvas);
        if (!blob) throw new Error("\u5716\u6A19\u7DE8\u78BC\u5931\u6557\uFF0C\u8ACB\u6539\u9078 JPG/PNG \u5716\u7247");
      }
      for (const small of [256, 160, 96]) {
        if (blob.size <= 500 * 1024 || size <= small) break;
        const shrunk = draw(small, img, 0);
        canvas = draw(size, shrunk, small);
        blob = await encode(canvas);
        if (!blob) throw new Error("\u5716\u6A19\u7DE8\u78BC\u5931\u6557\uFF0C\u8ACB\u6539\u9078 JPG/PNG \u5716\u7247");
      }
      if (blob.size > 512 * 1024)
        throw new Error("\u5716\u6A19\u58D3\u7E2E\u5F8C\u4ECD\u8D85\u904E 512KB \u4E0A\u9650");
      return blob;
    };
    return { icon180: await make(180), icon512: await make(512) };
  }
  let prevUrl = null;
  const refreshIcon = async () => {
    const f = icon.files[0];
    if (!f) { iconBlobs = null; iconFailed = false; prev.hidden = true; return; }
    try {
      iconBlobs = await normalizeIcon(f, bg.value);
      iconFailed = false;
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      prevUrl = URL.createObjectURL(iconBlobs.icon180);
      prev.src = prevUrl; prev.hidden = false;
      errBox.textContent = "";
    } catch (e) {
      iconBlobs = null; iconFailed = true; prev.hidden = true;
      errBox.textContent = (e && e.message ? e.message : "\u5716\u6A19\u8B80\u53D6\u5931\u6557\uFF0C\u8ACB\u6539\u9078 JPG/PNG")
        + "\u3002\u4E0A\u50B3\u6642\u6703\u518D\u63D0\u9192\u4F60\u9078\u64C7\u662F\u5426\u4E0D\u7528\u5716\u6A19\u4E0A\u50B3\u3002";
    }
  };
  icon.onchange = refreshIcon; bg.onchange = refreshIcon;
  const goLabel = target ? "\u4E0A\u50B3\u65B0\u7248" : "\u4E0A\u50B3\u4E26\u7522\u751F\u9023\u7D50";
  const go = btn(goLabel, "primary", async () => {
    errBox.textContent = ""; out.replaceChildren();
    const pasted = paste.value.trim();
    if (!pasted && !file.files[0]) { errBox.textContent = "\u8ACB\u9078\u64C7 HTML \u6A94\u6848\u6216\u8CBC\u4E0A\u7A0B\u5F0F\u78BC"; return; }
    if (pasted && pasteBytes() > MAX_UPLOAD) {
      errBox.textContent = "\u8CBC\u4E0A\u5167\u5BB9 " + fmtBytes(pasteBytes()) + " \u8D85\u904E 10MB \u4E0A\u9650\uFF0C\u8ACB\u522A\u6E1B\u5F8C\u518D\u4E0A\u50B3";
      return;
    }
    if (!pasted && file.files[0].size > MAX_UPLOAD) {
      errBox.textContent = "\u6A94\u6848\u8D85\u904E 10MB \u4E0A\u9650"; return;
    }
    let useIcon = iconBlobs;
    if (icon.files[0] && !iconBlobs) {
      if (!confirm("\u5716\u6A19\u7121\u6CD5\u4F7F\u7528\uFF08\u8B80\u53D6\u5931\u6557\u6216\u58D3\u7E2E\u5F8C\u4ECD\u8D85\u904E 512KB\uFF09\u3002\u8981\u4E0D\u7528\u5716\u6A19\u76F4\u63A5\u4E0A\u50B3\u55CE\uFF1F\u6309\u53D6\u6D88\u53EF\u91CD\u65B0\u9078\u64C7\u5716\u6A19\u3002"))
        return;
      useIcon = null;
    }
    go.disabled = true; go.textContent = "\u4E0A\u50B3\u4E2D\uFF0C\u8ACB\u52FF\u96E2\u958B\u6B64\u9801\u2026";
    try {
      const fd = new FormData();
      fd.append("file", pasted
        ? new File([paste.value], "pasted.html", { type: "text/html" })
        : file.files[0]);
      if (select.value) {
        fd.append("projectId", select.value);
        fd.append("expectedRev", select.selectedOptions[0].dataset.rev || "");
      }
      if (title.value.trim()) fd.append("title", title.value.trim());
      if (note.value.trim()) fd.append("note", note.value.trim());
      if (useIcon) { fd.append("icon180", useIcon.icon180, "icon.png"); fd.append("icon512", useIcon.icon512, "icon-512.png"); }
      const bar = el("div", "gauge"); const fill = el("div"); fill.style.width = "0%"; bar.append(fill);
      const stage = el("p", "muted", "\u6E96\u5099\u4E0A\u50B3\u2026");
      out.replaceChildren(stage, bar);
      const d = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/upload");
        xhr.setRequestHeader("x-requested-with", "fetch");
        xhr.timeout = 180000;
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.round(ev.loaded / ev.total * 100);
            fill.style.width = pct + "%";
            stage.textContent = pct < 100 ? "\u4E0A\u50B3\u4E2D " + pct + "%" : "\u4E0A\u50B3\u5B8C\u6210\uFF0C\u4F3A\u670D\u5668\u8655\u7406\u4E2D\u2026";
          }
        };
        xhr.onload = () => {
          let data = {}; try { data = JSON.parse(xhr.responseText); } catch {}
          if (xhr.status >= 200 && xhr.status < 300) resolve(data);
          else { const e = new Error(data.error?.message || "\u4E0A\u50B3\u5931\u6557"); e.status = xhr.status; e.code = data.error?.code; reject(e); }
        };
        xhr.onerror = () => reject(new Error("\u7DB2\u8DEF\u932F\u8AA4"));
        xhr.ontimeout = () => reject(new Error("\u4E0A\u50B3\u9023\u7DDA\u903E\u6642\uFF1A\u6A94\u6848\u53EF\u80FD\u5DF2\u4E0A\u50B3\u6210\u529F\uFF0C\u8ACB\u5148\u5230\u5C08\u6848\u6E05\u55AE\u78BA\u8A8D\uFF0C\u4E0D\u8981\u76F4\u63A5\u91CD\u8907\u4E0A\u50B3"));
        xhr.send(fd);
      });
      const link = el("a", "", d.url); link.href = d.url; link.target = "_blank";
      out.append(el("p", "ok", "\u5B8C\u6210\uFF08v" + d.version + "\uFF09\uFF1A"), link,
        el("p", "muted", "\u7528 Safari \u958B\u555F\u5F8C\uFF0C\u5206\u4EAB \u2192 \u52A0\u5165\u4E3B\u756B\u9762\u3002"
          + (d.warnings && d.warnings.length ? " \u8B66\u544A\uFF1A\u5F15\u7528\u672C\u6A5F\u76F8\u5C0D\u8DEF\u5F91\uFF08" + d.warnings.join(", ") + "\uFF09\uFF0C\u55AE\u6A94\u7121\u6CD5\u5305\u542B\u3002" : "")));
      projects = [];
    } catch (e) {
      let msg = e.message;
      if (e.status === 401)
        msg = "\u767B\u5165\u5DF2\u5931\u6548\uFF08session \u904E\u671F\uFF09\uFF1A\u8ACB\u91CD\u65B0\u767B\u5165\u5F8C\u518D\u4E0A\u50B3\u3002\u5DF2\u9078\u6A94\u6848\u8207\u8CBC\u4E0A\u5167\u5BB9\u9084\u5728\u9019\u4E00\u9801\uFF0C\u767B\u5165\u5F8C\u56DE\u5230\u4E0A\u50B3\u9801\u91CD\u65B0\u9078\u64C7\u5373\u53EF\u3002";
      else if (e.status === 503 && e.code === "MAINTENANCE")
        msg = "\u7CFB\u7D71\u7DAD\u8B77\u4E2D\uFF0C\u66AB\u6642\u7121\u6CD5\u4E0A\u50B3\uFF1A" + e.message;
      else if (e.status === 409) {
        // Refresh rev so the next press can succeed; never auto-resend,
        // that could overwrite someone else's update unnoticed.
        const keepId = select.value;
        try {
          projects = (await api("/api/projects")).projects;
          fillSelect(keepId);
          msg = "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u5DF2\u91CD\u65B0\u6574\u7406\u7248\u672C\u8CC7\u8A0A\u3002\u8ACB\u78BA\u8A8D\u5F8C\u518D\u6309\u4E00\u6B21\u4E0A\u50B3\uFF08\u672A\u81EA\u52D5\u91CD\u9001\uFF09\u3002";
        } catch { msg = "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406\u9801\u9762\u5F8C\u518D\u8A66\u3002"; }
      }
      if (e.requestId) msg += "\uFF08request_id: " + e.requestId + "\uFF09";
      errBox.textContent = "\u4E0A\u50B3\u5931\u6557\uFF1A" + msg;
      showToast("\u274C \u4E0A\u50B3\u5931\u6557");
    }
    go.disabled = false; go.textContent = goLabel;
  });
  const templates = [
    ["\u7A7A\u767D\u9801", "<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>\u6211\u7684 App</title><style>body{font-family:-apple-system,sans-serif;margin:0;padding:24px}</style></head><body><h1>\u6211\u7684 App</h1><p>\u958B\u59CB\u7DE8\u8F2F\u2026</p></body></html>"],
    ["\u8A08\u6578\u5668", "<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>\u8A08\u6578\u5668</title><style>body{font-family:-apple-system,sans-serif;text-align:center;padding:40px}button{font-size:20px;padding:14px 28px;border-radius:14px;border:0;background:#4C8DFF;color:#fff}#n{font-size:64px}</style></head><body><div id='n'>0</div><button onclick='n.textContent=++c'>+1</button><script>let c=0<\\/script></body></html>"],
    ["\u5F85\u8FA6\u6E05\u55AE", "<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>\u5F85\u8FA6\u6E05\u55AE</title><style>body{font-family:-apple-system,sans-serif;padding:24px}input{font-size:17px;padding:10px;width:70%}button{font-size:17px;padding:10px}li{margin:10px 0;font-size:18px}</style></head><body><h1>\u5F85\u8FA6\u6E05\u55AE</h1><input id='t' placeholder='\u65B0\u589E\u4E8B\u9805'><button onclick='add()'>\u52A0\u5165</button><ul id='l'></ul><script>function add(){if(!t.value)return;const li=document.createElement('li');li.textContent=t.value;li.onclick=()=>li.remove();l.append(li);t.value=''}<\\/script></body></html>"],
  ];
  const tplRow = el("div", "row");
  tplRow.append(el("span", "muted", "\u7BC4\u672C\uFF1A"),
    ...templates.map(([name, code]) => btn(name, "small", () => {
      paste.value = code;
      if (!title.value) title.value = name;
      refreshPreview(); refreshSource();
    })));
  const preview = el("iframe", "preview");
  preview.setAttribute("sandbox", "allow-scripts");
  preview.hidden = true;
  let previewTimer = null;
  const refreshPreview = () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const code = paste.value.trim();
      preview.hidden = !code;
      if (code) preview.srcdoc = paste.value;
    }, 300);
  };
  paste.oninput = () => {
    refreshPreview(); refreshSource();
    if (paste.value.trim() && pasteBytes() > MAX_UPLOAD)
      errBox.textContent = "\u8CBC\u4E0A\u5167\u5BB9 " + fmtBytes(pasteBytes()) + " \u8D85\u904E 10MB \u4E0A\u9650\uFF0C\u4E0A\u50B3\u524D\u8ACB\u522A\u6E1B";
    else if (errBox.textContent.startsWith("\u8CBC\u4E0A\u5167\u5BB9")) errBox.textContent = "";
  };
  card.ondragover = (e) => { e.preventDefault(); card.classList.add("dragging"); };
  card.ondragleave = () => card.classList.remove("dragging");
  card.ondrop = async (e) => {
    e.preventDefault(); card.classList.remove("dragging");
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (!/.html?$/i.test(f.name)) { errBox.textContent = "\u62D6\u653E\u53EA\u63A5\u53D7 .html / .htm \u6A94\u6848"; return; }
    if (f.size > MAX_UPLOAD) { errBox.textContent = "\u6A94\u6848\u8D85\u904E 10MB \u4E0A\u9650"; return; }
    paste.value = await f.text(); refreshPreview(); refreshSource();
  };
  card.append(el("label", "", "\u76EE\u6A19"), select, tplRow,
    fileLabel, file,
    el("label", "", "\u8CBC\u4E0A\u7A0B\u5F0F\u78BC\uFF08\u6216\u62D6\u653E HTML \u6A94\u5230\u6B64\u9801\uFF09"), paste, preview, sourceHint,
    el("label", "", "\u540D\u7A31"), title,
    el("label", "", "\u7248\u672C\u5099\u8A3B"), note,
    el("label", "", "\u81EA\u8A02\u5716\u6A19\uFF08\u9078\u586B\uFF0C\u66F4\u65B0\u6642\u7559\u7A7A\u6CBF\u7528\u820A\u5716\u6A19\uFF09"), icon,
    el("label", "", "\u5716\u6A19\u80CC\u666F\u8272"), bg, prev, errBox, go, out);
  app.replaceChildren(card);
}


`;

// workers/ui-b.js
var PAGE_B = `async function dashboardCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "\u{1F4CA} \u5100\u8868\u677F / \u7CFB\u7D71\u5065\u5EB7"));
  try {
    const d = await api("/api/admin/dashboard");
    const labels = Object.keys(d.days).sort().slice(-14);
    const canvas = el("canvas"); canvas.width = 640; canvas.height = 180;
    canvas.style.width = "100%";
    const x = canvas.getContext("2d");
    const max = Math.max(1, ...labels.map((l) => d.days[l].uploads + d.days[l].logins));
    labels.forEach((l, i) => {
      const bw = 640 / Math.max(labels.length, 1);
      const uh = d.days[l].uploads / max * 140, lh = d.days[l].logins / max * 140;
      x.fillStyle = "#4C8DFF"; x.fillRect(i * bw + 4, 160 - uh, bw / 2 - 4, uh);
      x.fillStyle = "#34C759"; x.fillRect(i * bw + bw / 2, 160 - lh, bw / 2 - 4, lh);
      x.fillStyle = "#888"; x.font = "10px sans-serif";
      x.fillText(l.slice(5), i * bw + 2, 175);
    });
    card.append(canvas,
      el("p", "muted", "\u85CD=\u4E0A\u50B3/\u767C\u5E03 \u7DA0=\u767B\u5165\uFF08\u8FD1 14 \u65E5\uFF09\xB7 \u932F\u8AA4\u4E8B\u4EF6 " + d.errors
        + " \xB7 \u4F7F\u7528\u8005 " + d.userCount + " \xB7 KV \u4F30\u7B97 " + fmtBytes(d.stats.totalBytes)
        + " / 1GB \xB7 \u5C08\u6848 " + d.stats.projects + " \xB7 \u7E3D\u958B\u555F " + (d.stats.totalOpens || 0)),
      el("p", "muted", "\u{1FA7A} \u5065\u5EB7\uFF1AWorkers " + d.modules.health.workers + " \xB7 KV " + d.modules.health.kv
        + " \xB7 R2 " + d.modules.health.r2 + " \xB7 D1 " + d.modules.health.d1),
      el("p", "muted", "\u{1F4E1} API\uFF1A\u8ACB\u6C42(audit) " + d.modules.api.requests + " \xB7 \u932F\u8AA4\u7387 " + d.modules.api.errorRate
        + "% \xB7 \u5EF6\u9072 " + d.modules.api.latency),
      el("p", "muted", "\u{1F465} \u4F7F\u7528\uFF1ADAU\u2248" + d.modules.usage.dauApprox + "\uFF08" + d.modules.usage.note + "\uFF09"
        + " \xB7 \u{1F916} Agent \u767C\u5E03 " + d.modules.agent.publishes
        + " \xB7 token \u52D5\u4F5C " + Object.values(d.modules.agent.tokenActions).reduce((a, b) => a + b, 0) + " \u6B21"),
      el("p", "muted", "\u{1F501} \u7248\u672C\uFF1A\u767C\u5E03 " + d.modules.versions.publishes + " \xB7 \u56DE\u6EFE " + d.modules.versions.rollbacks
        + " \xB7 \u5931\u6557 " + d.modules.versions.failures),
      el("p", "muted", "\u{1F6E1}\uFE0F \u5B89\u5168\uFF1A\u767B\u5165\u5931\u6557 " + (Object.entries(d.modules.security.loginFail)
        .map(([u, n]) => u + "\xD7" + n).join("\u3001") || "\u7121")),
      el("p", "muted", "\u{1F4BE} \u5099\u4EFD\u4E2D\u5FC3\uFF1A\u4E0A\u6B21\u7CFB\u7D71\u5099\u4EFD " + (d.modules.backup.last
        ? fmtTime(d.modules.backup.last.at || d.modules.backup.last.exportedAt)
        : "\u7121\u7D00\u9304\uFF08\u624B\u52D5\u532F\u51FA\uFF0C\u81EA\u52D5\u6392\u7A0B\u672A\u555F\u7528\uFF09")),
      el("p", "muted", d.notice
        ? "\u{1F4E2} \u767B\u5165\u901A\u77E5\uFF1A" + (d.notice.enabled ? "\u555F\u7528" : "\u505C\u7528")
          + " \xB7 \u5DF2\u8B80 " + d.notice.read + "/" + d.notice.total
        : "\u{1F4E2} \u767B\u5165\u901A\u77E5\uFF1A\u672A\u8A2D\u5B9A"));
  } catch (e) { card.append(el("p", "err", e.message)); }
  return card;
}

// ---------- \u7E3D\u89BD ----------
async function renderOverview() {
  app.replaceChildren(skeletonCards());
  let s;
  try { s = (await api("/api/admin/stats")).stats; }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const pct = Math.min(100, s.totalBytes / s.quotaBytes * 100);
  const card = el("div", "card");
  const gauge = el("div", "gauge"); const fill = el("div"); fill.style.width = Math.max(pct, 0.5) + "%"; gauge.append(fill);
  const grid = el("div", "stat-grid");
  for (const [label, value] of [["\u5C08\u6848", s.projects], ["\u7248\u672C\u7E3D\u6578", s.versions],
      ["HTML \u7E3D\u91CF", fmtBytes(s.htmlBytes)], ["\u5716\u6A19\u7E3D\u91CF", fmtBytes(s.iconBytes)], ["\u7E3D\u958B\u555F\u6B21\u6578\uFF08\u7D04\uFF09", s.totalOpens || 0]]) {
    const st = el("div", "stat"); st.append(el("b", "", String(value)), el("span", "muted", label)); grid.append(st);
  }
  card.append(el("h2", "", "\u5132\u5B58\u7A7A\u9593"), gauge,
    el("p", "muted", fmtBytes(s.totalBytes) + " / 1 GB\uFF08" + pct.toFixed(2) + "%\uFF09\xB7 " + s.note), grid,
    el("h3", "", "\u5404\u4F7F\u7528\u8005\u7528\u91CF"),
    ...Object.entries(s.byOwner).map(([o, b]) => el("div", "row", o + "\uFF1A" + fmtBytes(b))));
  const auditCard = el("div", "card");
  const auditBody = el("div");
  auditBody.hidden = true;
  let auditLoaded = false;
  const auditToggle = btn("\u6700\u8FD1\u6D3B\u52D5 \u25B8 \u9EDE\u64CA\u5C55\u958B\uFF08\u5EF6\u9072\u8F09\u5165\uFF09", "small", async () => {
    auditBody.hidden = !auditBody.hidden;
    auditToggle.textContent = auditBody.hidden ? "\u6700\u8FD1\u6D3B\u52D5 \u25B8 \u9EDE\u64CA\u5C55\u958B" : "\u6700\u8FD1\u6D3B\u52D5 \u25BE \u9EDE\u64CA\u6536\u5408";
    if (!auditLoaded && !auditBody.hidden) {
      auditLoaded = true;
      auditBody.replaceChildren(el("p", "muted", "\u8F09\u5165\u4E2D\u2026"));
      try {
        const audit = (await api("/api/admin/audit")).events;
        auditBody.replaceChildren(...(audit.length
          ? audit.map((e) => el("div", "muted", fmtTime(e.at) + " \xB7 " + e.actor + " \xB7 " + e.action
              + (e.detail ? " \xB7 " + JSON.stringify(e.detail) : "")))
          : [el("p", "muted", "\u5C1A\u7121\u7D00\u9304")]));
      } catch (e) { auditBody.replaceChildren(el("p", "err", e.message)); auditLoaded = false; }
    }
  });
  const expRow = el("div", "row");
  const expDays = el("select");
  for (const [v, t] of [["7", "\u6700\u8FD1 7 \u5929"], ["30", "\u6700\u8FD1 30 \u5929"], ["90", "\u6700\u8FD1 90 \u5929"]]) {
    const o = el("option", "", t); o.value = v; if (v === "90") o.selected = true; expDays.append(o);
  }
  const expAction = el("input"); expAction.placeholder = "\u52D5\u4F5C\u7BE9\u9078\uFF08\u9078\u586B\uFF0C\u5982 upload.fail\uFF09";
  const doExport = (format) => {
    const qs = new URLSearchParams({ format, days: expDays.value });
    if (expAction.value.trim()) qs.set("action", expAction.value.trim());
    location.href = "/api/admin/audit/export?" + qs.toString();
    showToast("\u2B07\uFE0F \u65E5\u8A8C\u532F\u51FA\u4E2D");
  };
  expRow.append(expDays, expAction,
    btn("\u532F\u51FA\u65E5\u8A8C JSON", "small", () => doExport("json")),
    btn("\u532F\u51FA\u65E5\u8A8C CSV", "small", () => doExport("csv")));
  const auditNote = el("p", "muted", "\u6D3B\u52D5\u65E5\u8A8C\u4FDD\u7559 90 \u5929\uFF0C\u532F\u51FA\u542B\u5B8C\u6574\u4E8B\u4EF6\uFF08\u6642\u9593\uFF0F\u64CD\u4F5C\u8005\uFF0F\u52D5\u4F5C\uFF0F\u8A73\u7D30\u5167\u5BB9\uFF09\u3002");
  auditCard.append(el("h2", "", "\u6D3B\u52D5\u65E5\u8A8C"), auditNote, expRow, auditToggle, auditBody);
  const [bkCard, sysCard, maintCard, ntCard] = await Promise.all(
    [adminBackupsCard(), systemBackupCard(), maintenanceCard(), noticeCard()]);
  app.replaceChildren(await dashboardCard(), card, bkCard, sysCard, maintCard, ntCard, auditCard);
}

// ---------- \u5E33\u865F\u7BA1\u7406 ----------
async function renderAccounts() {
  app.replaceChildren(skeletonCards());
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
  const batchRow = el("div", "row");
  for (const [label, action] of [["\u6279\u6B21\u505C\u7528\uFF08\u9664\u81EA\u5DF1\uFF09", "disable"], ["\u6279\u6B21\u555F\u7528", "enable"], ["\u5168\u54E1\u5F37\u5236\u767B\u51FA\uFF08\u9664\u81EA\u5DF1\uFF09", "force-logout"]]) {
    batchRow.append(btn(label, "small", async () => {
      if (!confirm(label + "\uFF1F")) return;
      try {
        const r = await apiJson("/api/admin/users/batch", "POST",
          { usernames: users.map((u) => u.username), action });
        showToast("\u2705 \u5DF2\u8655\u7406 " + r.changed + " \u500B\u5E33\u865F"); renderAccounts();
      } catch (e) { errBox.textContent = e.message; }
    }));
  }
  list.append(batchRow);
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
  app.replaceChildren(create, list, await tokenCard());
}

async function tokenCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "Agent API Token"));
  let tokens = [];
  try { tokens = (await api("/api/admin/tokens")).tokens; } catch (e) {
    card.append(el("p", "err", e.message)); return card;
  }
  for (const t of tokens) {
    const row = el("div", "row");
    row.append(el("span", "", t.name + " \xB7 " + t.prefix + "\u2026 \xB7 " + t.owner
      + " \xB7 " + t.scopes.join(",") + (t.revoked ? " \xB7 \u5DF2\u64A4\u92B7" : "")
      + (t.expiresAt ? " \xB7 \u5230\u671F " + fmtTime(t.expiresAt) : " \xB7 \u6C38\u4E0D\u5230\u671F")));
    if (!t.revoked) row.append(btn("\u64A4\u92B7", "small danger", async () => {
      if (!confirm("\u64A4\u92B7 token\u300C" + t.name + "\u300D\uFF1F")) return;
      try { await api("/api/admin/tokens/" + t.id, { method: "DELETE" }); showTab("accounts"); }
      catch (e) { alert(e.message); }
    }));
    card.append(row);
  }
  const nameI = el("input"); nameI.placeholder = "token \u540D\u7A31\uFF08\u5982 Agent\uFF09";
  const ownerI = el("input"); ownerI.placeholder = "\u7D81\u5B9A\u5E33\u865F\uFF08\u5982 Agent\uFF09";
  const scopeBoxes = ["projects:read", "projects:write", "projects:rollback"].map((sc) => {
    const label = el("label", "row");
    const box = el("input"); box.type = "checkbox"; box.checked = sc !== "projects:rollback"; box.value = sc;
    label.append(box, el("span", "", sc));
    return { label, box };
  });
  const out = el("div");
  card.append(el("h3", "", "\u5EFA\u7ACB token"), nameI, ownerI,
    ...scopeBoxes.map((x) => x.label),
    btn("\u5EFA\u7ACB\uFF08\u660E\u6587\u53EA\u986F\u793A\u4E00\u6B21\uFF09", "primary", async () => {
      try {
        const d = await apiJson("/api/admin/tokens", "POST", {
          name: nameI.value || "token", owner: ownerI.value || undefined,
          scopes: scopeBoxes.filter((x) => x.box.checked).map((x) => x.box.value),
          expiresDays: 90,
        });
        out.replaceChildren(el("p", "err", "\u8ACB\u7ACB\u5373\u4FDD\u5B58\uFF0C\u95DC\u9589\u5F8C\u4E0D\u518D\u986F\u793A\uFF1A"),
          el("p", "token-out", d.token));
      } catch (e) { out.replaceChildren(el("p", "err", e.message)); }
    }), out);
  return card;
}

// ---------- \u8A2D\u5B9A ----------
function renderSettings(notice) {
  const card = el("div", "card");
  card.append(el("h2", "", "\u8A2D\u5B9A"),
    el("p", "muted", "\u5E33\u865F " + me.username + " \xB7 \u89D2\u8272 " + me.role));
  const errBox = el("div", "err"); const okBox = el("div", "ok");
  if (notice) card.append(el("p", "err", notice));
  {
    const cur = el("input"); cur.type = "password"; cur.placeholder = "\u76EE\u524D\u5BC6\u78BC"; cur.autocomplete = "current-password";
    const next = el("input"); next.type = "password"; next.placeholder = "\u65B0\u5BC6\u78BC\uFF08\u81F3\u5C11 10 \u5B57\uFF09"; next.autocomplete = "new-password";
    card.append(el("h3", "", "\u8B8A\u66F4\u5BC6\u78BC"), cur, next,
      btn("\u8B8A\u66F4\u5BC6\u78BC", "primary", async () => {
        try {
          await apiJson("/api/change-password", "POST", { current: cur.value, next: next.value });
          if (me.mustChangePassword) { location.reload(); return; }
          okBox.textContent = "\u5BC6\u78BC\u5DF2\u8B8A\u66F4\uFF0C\u5176\u4ED6\u88DD\u7F6E\u767B\u5165\u5DF2\u5931\u6548";
          me.mustChangePassword = false;
        } catch (e) { errBox.textContent = e.message; }
      }));
  }
  const themeBtn = btn("", "small", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next);
    themeBtn.textContent = next === "light" ? "\u{1F319} \u5207\u63DB\u6DF1\u8272" : "\u2600\uFE0F \u5207\u63DB\u6DFA\u8272";
  });
  themeBtn.textContent = document.documentElement.dataset.theme === "light" ? "\u{1F319} \u5207\u63DB\u6DF1\u8272" : "\u2600\uFE0F \u5207\u63DB\u6DFA\u8272";
  card.append(el("h3", "", "\u5916\u89C0"), themeBtn);
  card.append(errBox, okBox, el("h3", "", "\u767B\u51FA"),
    btn("\u767B\u51FA", "", async () => { await apiJson("/api/logout", "POST", {}).catch(() => {}); location.reload(); }));
  app.replaceChildren(card);
}





// ---------- Overlay / \u9577\u6309\u9078\u55AE ----------
let suppressClickUntil = 0;
document.addEventListener("click", (e) => {
  if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
}, true);
function registerOverlay(overlay) {
  const onKey = (e) => {
    if (e.key === "Escape") { overlay.remove(); document.removeEventListener("keydown", onKey); }
  };
  document.addEventListener("keydown", onKey);
  const obs = new MutationObserver(() => {
    if (!overlay.isConnected) { document.removeEventListener("keydown", onKey); obs.disconnect(); }
  });
  obs.observe(document.body, { childList: true });
  return overlay;
}
function attachLongPress(node, p) {
  let timer = null, startX = 0, startY = 0;
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } node.classList.remove("pressing"); };
  node.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button,input,a,select,textarea")) return;
    startX = e.clientX; startY = e.clientY;
    node.classList.add("pressing");
    timer = setTimeout(() => {
      cancel();
      suppressClickUntil = Date.now() + 400; // swallow the release click
      showActionSheet(p);
    }, 500);
  });
  node.addEventListener("pointermove", (e) => {
    if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) cancel();
  });
  node.addEventListener("pointerup", cancel);
  node.addEventListener("pointercancel", cancel);
  node.addEventListener("contextmenu", (e) => {
    if (e.target.closest("input,textarea")) return; // keep text editing menu
    if (String(window.getSelection() || "")) return; // keep copy selection
    e.preventDefault();
  });
}
function showActionSheet(p) {
  const overlay = el("div", "qr-overlay sheet-overlay");
  const sheet = el("div", "card glass sheet");
  sheet.append(el("h2", "", p.title));
  const item = (label, fn, danger) => btn(label, "sheet-item" + (danger ? " danger" : ""), async () => {
    overlay.remove(); await fn();
  });
  sheet.append(
    item("\u958B\u555F\u5C08\u6848", () => window.open(p.url, "_blank")),
    item("\u8907\u88FD\u9023\u7D50", async () => { await copyText(p.url, "\u9023\u7D50\u5DF2\u8907\u88FD"); }),
    item("QR Code", () => showQr(p)),
    item("\u4E0B\u8F09 HTML", () => { location.href = "/api/projects/" + p.id + "/download"; }),
    item("\u52A0\u5165\u4E3B\u756B\u9762", () => showHomeGuide(p)),
    item(p.pinned ? "\u53D6\u6D88\u91D8\u9078" : "\u91D8\u9078\u7F6E\u9802", async () => {
      try { await apiJson("/api/projects/" + p.id, "PATCH", { pinned: !p.pinned, expectedRev: p.rev }); renderProjects(); }
      catch (e) { alert(e.message); }
    }),
    item("\u7248\u672C\u8207\u8A2D\u5B9A", () => renderDetail(p)),
    item("\u522A\u9664\u5C08\u6848", async () => {
      if (!confirm("\u78BA\u5B9A\u522A\u9664\u300C" + p.title + "\u300D\uFF1F\u6240\u6709\u7248\u672C\u5C07\u4E00\u4F75\u522A\u9664\u3002")) return;
      try { await api("/api/projects/" + p.id, { method: "DELETE" }); renderProjects(); }
      catch (e) { alert(e.message); }
    }, true),
    btn("\u53D6\u6D88", "sheet-item", () => overlay.remove()));
  overlay.append(sheet);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.append(registerOverlay(overlay));
}

// ---------- \u52A0\u5165\u4E3B\u756B\u9762\u5F15\u5C0E ----------
const isStandalone = () => navigator.standalone === true
  || matchMedia("(display-mode: standalone)").matches;
function showHomeGuide(p) {
  const overlay = el("div", "qr-overlay");
  const card = el("div", "card glass qr-card");
  card.append(el("h2", "", "\u52A0\u5165\u4E3B\u756B\u9762"),
    el("p", "muted", "\u628A\u300C" + p.title + "\u300D\u8B8A\u6210\u4E3B\u756B\u9762 App\uFF0C\u5168\u87A2\u5E55\u958B\u555F\u3002"));
  const steps = [
    "1. \u7528 Safari \u958B\u555F\u5C08\u6848\u9023\u7D50\uFF08\u4E0B\u65B9\u6309\u9215\uFF09",
    "2. \u9EDE\u5E95\u90E8\u300C\u5206\u4EAB\u300D\u6309\u9215\uFF08\u65B9\u6846\u52A0\u7BAD\u982D\uFF09",
    "3. \u5411\u4E0B\u6ED1\uFF0C\u9078\u300C\u52A0\u5165\u4E3B\u756B\u9762\u300D",
    "4. \u6309\u53F3\u4E0A\u89D2\u300C\u65B0\u589E\u300D\uFF0C\u5B8C\u6210",
  ];
  for (const st of steps) card.append(el("p", "guide-step", st));
  const row = el("div", "row");
  row.append(
    btn("\u958B\u555F\u5C08\u6848\u9023\u7D50", "primary", () => window.open(p.url, "_blank")),
    btn("\u77E5\u9053\u4E86", "small", () => overlay.remove()));
  card.append(row);
  overlay.append(card);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.append(registerOverlay(overlay));
}

// ---------- QR Code \u5206\u4EAB ----------
function showQr(p) {
  const overlay = el("div", "qr-overlay");
  const card = el("div", "card glass qr-card");
  card.append(el("h2", "", p.title), el("p", "muted", p.url));
  try {
    const qr = qrcode(0, "M");
    qr.addData(p.url);
    qr.make();
    const n = qr.getModuleCount(), cell = 8, quiet = 4;
    const canvas = el("canvas");
    canvas.width = canvas.height = (n + quiet * 2) * cell;
    canvas.className = "qr-canvas";
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    card.append(canvas);
    const row = el("div", "row");
    row.append(
      btn("\u4E0B\u8F09 QR \u5716", "small", () => {
        const a = el("a"); a.href = canvas.toDataURL("image/png");
        a.download = p.title + "-qr.png"; a.click();
      }),
      btn("\u5206\u4EAB\u9023\u7D50", "small", async () => {
        if (navigator.share) { try { await navigator.share({ title: p.title, url: p.url }); } catch {} }
        else await copyText(p.url, "\u9023\u7D50\u5DF2\u8907\u88FD");
      }),
      btn("\u95DC\u9589", "small", () => overlay.remove()));
    card.append(row);
  } catch (e) {
    card.append(el("p", "err", "QR \u7522\u751F\u5931\u6557\uFF1A" + e.message),
      btn("\u95DC\u9589", "small", () => overlay.remove()));
  }
  overlay.append(card);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.append(registerOverlay(overlay));
}

// ---------- \u5099\u4EFD\u7A7A\u9593 ----------
async function renderBackups() {
  app.replaceChildren(skeletonCards());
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
          const cur = (await api("/api/projects/" + b.projectId)).project;
          const r = await apiJson("/api/backups/" + b.id + "/restore", "POST",
            { mode: "overwrite", expectedRev: cur.rev });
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
  card.append(btn("\u4E0B\u8F09\u5168\u91CF\u5099\u4EFD JSON\uFF08\u672A\u52A0\u5BC6\uFF0C\u59A5\u5584\u4FDD\u7BA1\uFF09", "small", async () => {
    const password = prompt("\u532F\u51FA\u5168\u7CFB\u7D71\u5099\u4EFD\u9700\u91CD\u65B0\u8F38\u5165\u7BA1\u7406\u54E1\u5BC6\u78BC\uFF1A");
    if (!password) return;
    try {
      const r = await fetch("/api/admin/system-backup/export", {
        method: "POST",
        headers: { "x-requested-with": "fetch", "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error((d.error && d.error.message) || ("HTTP " + r.status));
      }
      const blob = await r.blob();
      const a = el("a");
      a.href = URL.createObjectURL(blob);
      a.download = "html-to-app-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { alert(e.message); }
  }));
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
  const timer = setTimeout(() => location.reload(), 30000);
  const retry = btn("\u7ACB\u5373\u91CD\u8A66", "primary", () => { clearTimeout(timer); location.reload(); });
  const adminLogin = btn("\u7BA1\u7406\u54E1\u767B\u5165", "small", () => { clearTimeout(timer); renderLogin(); });
  card.append(retry, el("p", ""), adminLogin);
  app.replaceChildren(card);
}


function showToast(text) {
  const t = el("div", "toast", text);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add("show"));
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, 2600);
}
function showNotice(notice) {
  const overlay = el("div", "qr-overlay");
  const card = el("div", "card glass qr-card notice-card");
  const close = btn("\u2715", "small notice-close", async () => {
    overlay.remove();
    if (notice.version !== "preview") showToast("\u{1F4E2} \u5DF2\u8B80\u901A\u77E5\uFF1A" + notice.title);
    try { await apiJson("/api/notice/seen", "POST", { version: notice.version }); } catch {}
  });
  card.append(close, el("h2", "", "\u{1F4E2} " + notice.title),
    el("p", "notice-body", notice.body),
    btn("\u77E5\u9053\u4E86", "primary", () => close.click()));
  overlay.append(card);
  document.body.append(overlay);
}
async function noticeCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "\u767B\u5165\u901A\u77E5"));
  let cfg = null;
  try { cfg = (await api("/api/admin/notice")).notice; } catch (e) {
    card.append(el("p", "err", e.message)); return card;
  }
  const enabled = el("input"); enabled.type = "checkbox"; enabled.checked = !!(cfg && cfg.enabled);
  const enLabel = el("label", "row"); enLabel.append(enabled, el("span", "", "\u555F\u7528\u767B\u5165\u901A\u77E5\u5F48\u7A97"));
  const title = el("input"); title.placeholder = "\u901A\u77E5\u6A19\u984C"; title.value = cfg ? cfg.title : "";
  const body = el("textarea"); body.rows = 4; body.placeholder = "\u901A\u77E5\u5167\u5BB9";
  body.value = cfg ? cfg.body : "";
  const starts = el("input"); starts.type = "datetime-local";
  if (cfg && cfg.startsAt) {
    const d = new Date(cfg.startsAt);
    starts.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const msg = el("p", "muted");
  card.append(enLabel, el("label", "", "\u6A19\u984C"), title,
    el("label", "", "\u5167\u5BB9"), body,
    el("label", "", "\u751F\u6548\u6642\u9593\uFF08\u9078\u586B\uFF0C\u7559\u7A7A\u7ACB\u5373\u751F\u6548\uFF09"), starts,
    btn("\u5132\u5B58\u901A\u77E5", "primary", async () => {
      try {
        await apiJson("/api/admin/notice", "PUT", {
          enabled: enabled.checked, title: title.value, body: body.value,
          startsAt: starts.value ? new Date(starts.value).toISOString() : null,
        });
        msg.textContent = "\u5DF2\u5132\u5B58\uFF0C\u4F7F\u7528\u8005\u4E0B\u6B21\u767B\u5165\u5C07\u770B\u5230\u5F48\u7A97\uFF08\u5DF2\u8B80\u8005\u56E0\u7248\u672C\u66F4\u65B0\u6703\u518D\u770B\u5230\uFF09\u3002";
        showToast("\u2705 \u767B\u5165\u901A\u77E5\u5DF2\u5132\u5B58");
      } catch (e) { msg.textContent = e.message; }
    }),
    btn("\u9810\u89BD", "small", () => showNotice({ title: title.value || "\uFF08\u6A19\u984C\uFF09",
      body: body.value || "\uFF08\u5167\u5BB9\uFF09", version: "preview" })),
    msg);
  return card;
}

async function maintenanceCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "\u7CFB\u7D71\u7DAD\u8B77\u6A21\u5F0F"));
  let cfg, maintActive = false;
  try {
    const d = await api("/api/admin/maintenance");
    cfg = d.maintenance; maintActive = !!d.active;
  }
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
  if (cfg.enabled || maintActive) {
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

// QR Code Generator for JavaScript (MIT, Kazuhiko Arase) - vendored, local generation only
var qrcode=(function(){var P=function(x,w){var g=236,l=17,n=x,s=O[w],t=null,r=0,h=null,i=[],v={},_=function(a,f){r=n*4+17,t=(function(e){for(var u=new Array(e),o=0;o<e;o+=1){u[o]=new Array(e);for(var d=0;d<e;d+=1)u[o][d]=null}return u})(r),B(0,0),B(r-7,0),B(0,r-7),E(),T(),m(a,f),n>=7&&N(a),h==null&&(h=nr(n,s,i)),U(h,f)},B=function(a,f){for(var e=-1;e<=7;e+=1)if(!(a+e<=-1||r<=a+e))for(var u=-1;u<=7;u+=1)f+u<=-1||r<=f+u||(0<=e&&e<=6&&(u==0||u==6)||0<=u&&u<=6&&(e==0||e==6)||2<=e&&e<=4&&2<=u&&u<=4?t[a+e][f+u]=!0:t[a+e][f+u]=!1)},y=function(){for(var a=0,f=0,e=0;e<8;e+=1){_(!0,e);var u=k.getLostPoint(v);(e==0||a>u)&&(a=u,f=e)}return f},T=function(){for(var a=8;a<r-8;a+=1)t[a][6]==null&&(t[a][6]=a%2==0);for(var f=8;f<r-8;f+=1)t[6][f]==null&&(t[6][f]=f%2==0)},E=function(){for(var a=k.getPatternPosition(n),f=0;f<a.length;f+=1)for(var e=0;e<a.length;e+=1){var u=a[f],o=a[e];if(t[u][o]==null)for(var d=-2;d<=2;d+=1)for(var c=-2;c<=2;c+=1)d==-2||d==2||c==-2||c==2||d==0&&c==0?t[u+d][o+c]=!0:t[u+d][o+c]=!1}},N=function(a){for(var f=k.getBCHTypeNumber(n),e=0;e<18;e+=1){var u=!a&&(f>>e&1)==1;t[Math.floor(e/3)][e%3+r-8-3]=u}for(var e=0;e<18;e+=1){var u=!a&&(f>>e&1)==1;t[e%3+r-8-3][Math.floor(e/3)]=u}},m=function(a,f){for(var e=s<<3|f,u=k.getBCHTypeInfo(e),o=0;o<15;o+=1){var d=!a&&(u>>o&1)==1;o<6?t[o][8]=d:o<8?t[o+1][8]=d:t[r-15+o][8]=d}for(var o=0;o<15;o+=1){var d=!a&&(u>>o&1)==1;o<8?t[8][r-o-1]=d:o<9?t[8][15-o-1+1]=d:t[8][15-o-1]=d}t[r-8][8]=!a},U=function(a,f){for(var e=-1,u=r-1,o=7,d=0,c=k.getMaskFunction(f),p=r-1;p>0;p-=2)for(p==6&&(p-=1);;){for(var b=0;b<2;b+=1)if(t[u][p-b]==null){var C=!1;d<a.length&&(C=(a[d]>>>o&1)==1);var A=c(u,p-b);A&&(C=!C),t[u][p-b]=C,o-=1,o==-1&&(d+=1,o=7)}if(u+=e,u<0||r<=u){u-=e,e=-e;break}}},H=function(a,f){for(var e=0,u=0,o=0,d=new Array(f.length),c=new Array(f.length),p=0;p<f.length;p+=1){var b=f[p].dataCount,C=f[p].totalCount-b;u=Math.max(u,b),o=Math.max(o,C),d[p]=new Array(b);for(var A=0;A<d[p].length;A+=1)d[p][A]=255&a.getBuffer()[A+e];e+=b;var R=k.getErrorCorrectPolynomial(C),I=K(d[p],R.getLength()-1),S=I.mod(R);c[p]=new Array(R.getLength()-1);for(var A=0;A<c[p].length;A+=1){var X=A+S.getLength()-c[p].length;c[p][A]=X>=0?S.getAt(X):0}}for(var Z=0,A=0;A<f.length;A+=1)Z+=f[A].totalCount;for(var J=new Array(Z),Q=0,A=0;A<u;A+=1)for(var p=0;p<f.length;p+=1)A<d[p].length&&(J[Q]=d[p][A],Q+=1);for(var A=0;A<o;A+=1)for(var p=0;p<f.length;p+=1)A<c[p].length&&(J[Q]=c[p][A],Q+=1);return J},nr=function(a,f,e){for(var u=Y.getRSBlocks(a,f),o=G(),d=0;d<e.length;d+=1){var c=e[d];o.put(c.getMode(),4),o.put(c.getLength(),k.getLengthInBits(c.getMode(),a)),c.write(o)}for(var p=0,d=0;d<u.length;d+=1)p+=u[d].dataCount;if(o.getLengthInBits()>p*8)throw"code length overflow. ("+o.getLengthInBits()+">"+p*8+")";for(o.getLengthInBits()+4<=p*8&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=p*8||(o.put(g,8),o.getLengthInBits()>=p*8));)o.put(l,8);return H(o,u)};v.addData=function(a,f){f=f||"Byte";var e=null;switch(f){case"Numeric":e=$(a);break;case"Alphanumeric":e=W(a);break;case"Byte":e=V(a);break;case"Kanji":e=q(a);break;default:throw"mode:"+f}i.push(e),h=null},v.isDark=function(a,f){if(a<0||r<=a||f<0||r<=f)throw a+","+f;return t[a][f]},v.getModuleCount=function(){return r},v.make=function(){if(n<1){for(var a=1;a<40;a++){for(var f=Y.getRSBlocks(a,s),e=G(),u=0;u<i.length;u++){var o=i[u];e.put(o.getMode(),4),e.put(o.getLength(),k.getLengthInBits(o.getMode(),a)),o.write(e)}for(var d=0,u=0;u<f.length;u++)d+=f[u].dataCount;if(e.getLengthInBits()<=d*8)break}n=a}_(!1,y())},v.createTableTag=function(a,f){a=a||2,f=typeof f>"u"?a*4:f;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+f+"px;",e+='">',e+="<tbody>";for(var u=0;u<v.getModuleCount();u+=1){e+="<tr>";for(var o=0;o<v.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+a+"px;",e+=" height: "+a+"px;",e+=" background-color: ",e+=v.isDark(u,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>",e},v.createSvgTag=function(a,f,e,u){var o={};typeof arguments[0]=="object"&&(o=arguments[0],a=o.cellSize,f=o.margin,e=o.alt,u=o.title),a=a||2,f=typeof f>"u"?a*4:f,e=typeof e=="string"?{text:e}:e||{},e.text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,u=typeof u=="string"?{text:u}:u||{},u.text=u.text||null,u.id=u.text?u.id||"qrcode-title":null;var d=v.getModuleCount()*a+f*2,c,p,b,C,A="",R;for(R="l"+a+",0 0,"+a+" -"+a+",0 0,-"+a+"z ",A+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',A+=o.scalable?"":' width="'+d+'px" height="'+d+'px"',A+=' viewBox="0 0 '+d+" "+d+'" ',A+=' preserveAspectRatio="xMinYMin meet"',A+=u.text||e.text?' role="img" aria-labelledby="'+F([u.id,e.id].join(" ").trim())+'"':"",A+=">",A+=u.text?'<title id="'+F(u.id)+'">'+F(u.text)+"</title>":"",A+=e.text?'<description id="'+F(e.id)+'">'+F(e.text)+"</description>":"",A+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',A+='<path d="',b=0;b<v.getModuleCount();b+=1)for(C=b*a+f,c=0;c<v.getModuleCount();c+=1)v.isDark(b,c)&&(p=c*a+f,A+="M"+p+","+C+R);return A+='" stroke="transparent" fill="black"/>',A+="</svg>",A},v.createDataURL=function(a,f){a=a||2,f=typeof f>"u"?a*4:f;var e=v.getModuleCount()*a+f*2,u=f,o=e-f;return er(e,e,function(d,c){if(u<=d&&d<o&&u<=c&&c<o){var p=Math.floor((d-u)/a),b=Math.floor((c-u)/a);return v.isDark(b,p)?0:1}else return 1})},v.createImgTag=function(a,f,e){a=a||2,f=typeof f>"u"?a*4:f;var u=v.getModuleCount()*a+f*2,o="";return o+="<img",o+=' src="',o+=v.createDataURL(a,f),o+='"',o+=' width="',o+=u,o+='"',o+=' height="',o+=u,o+='"',e&&(o+=' alt="',o+=F(e),o+='"'),o+="/>",o};var F=function(a){for(var f="",e=0;e<a.length;e+=1){var u=a.charAt(e);switch(u){case"<":f+="&lt;";break;case">":f+="&gt;";break;case"&":f+="&amp;";break;case'"':f+="&quot;";break;default:f+=u;break}}return f},ar=function(a){var f=1;a=typeof a>"u"?f*2:a;var e=v.getModuleCount()*f+a*2,u=a,o=e-a,d,c,p,b,C,A={"\\u2588\\u2588":"\\u2588","\\u2588 ":"\\u2580"," \\u2588":"\\u2584","  ":" "},R={"\\u2588\\u2588":"\\u2580","\\u2588 ":"\\u2580"," \\u2588":" ","  ":" "},I="";for(d=0;d<e;d+=2){for(p=Math.floor((d-u)/f),b=Math.floor((d+1-u)/f),c=0;c<e;c+=1)C="\\u2588",u<=c&&c<o&&u<=d&&d<o&&v.isDark(p,Math.floor((c-u)/f))&&(C=" "),u<=c&&c<o&&u<=d+1&&d+1<o&&v.isDark(b,Math.floor((c-u)/f))?C+=" ":C+="\\u2588",I+=a<1&&d+1>=o?R[C]:A[C];I+=\`
\`}return e%2&&a>0?I.substring(0,I.length-e-1)+Array(e+1).join("\\u2580"):I.substring(0,I.length-1)};return v.createASCII=function(a,f){if(a=a||1,a<2)return ar(f);a-=1,f=typeof f>"u"?a*2:f;var e=v.getModuleCount()*a+f*2,u=f,o=e-f,d,c,p,b,C=Array(a+1).join("\\u2588\\u2588"),A=Array(a+1).join("  "),R="",I="";for(d=0;d<e;d+=1){for(p=Math.floor((d-u)/a),I="",c=0;c<e;c+=1)b=1,u<=c&&c<o&&u<=d&&d<o&&v.isDark(p,Math.floor((c-u)/a))&&(b=0),I+=b?C:A;for(p=0;p<a;p+=1)R+=I+\`
\`}return R.substring(0,R.length-1)},v.renderTo2dContext=function(a,f){f=f||2;for(var e=v.getModuleCount(),u=0;u<e;u++)for(var o=0;o<e;o++)a.fillStyle=v.isDark(u,o)?"black":"white",a.fillRect(u*f,o*f,f,f)},v};P.stringToBytesFuncs={default:function(x){for(var w=[],g=0;g<x.length;g+=1){var l=x.charCodeAt(g);w.push(l&255)}return w}},P.stringToBytes=P.stringToBytesFuncs.default,P.createStringToBytes=function(x,w){var g=(function(){for(var n=rr(x),s=function(){var T=n.read();if(T==-1)throw"eof";return T},t=0,r={};;){var h=n.read();if(h==-1)break;var i=s(),v=s(),_=s(),B=String.fromCharCode(h<<8|i),y=v<<8|_;r[B]=y,t+=1}if(t!=w)throw t+" != "+w;return r})(),l=63;return function(n){for(var s=[],t=0;t<n.length;t+=1){var r=n.charCodeAt(t);if(r<128)s.push(r);else{var h=g[n.charAt(t)];typeof h=="number"?(h&255)==h?s.push(h):(s.push(h>>>8),s.push(h&255)):s.push(l)}}return s}};var D={MODE_NUMBER:1,MODE_ALPHA_NUM:2,MODE_8BIT_BYTE:4,MODE_KANJI:8},O={L:1,M:0,Q:3,H:2},L={PATTERN000:0,PATTERN001:1,PATTERN010:2,PATTERN011:3,PATTERN100:4,PATTERN101:5,PATTERN110:6,PATTERN111:7},k=(function(){var x=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],w=1335,g=7973,l=21522,n={},s=function(t){for(var r=0;t!=0;)r+=1,t>>>=1;return r};return n.getBCHTypeInfo=function(t){for(var r=t<<10;s(r)-s(w)>=0;)r^=w<<s(r)-s(w);return(t<<10|r)^l},n.getBCHTypeNumber=function(t){for(var r=t<<12;s(r)-s(g)>=0;)r^=g<<s(r)-s(g);return t<<12|r},n.getPatternPosition=function(t){return x[t-1]},n.getMaskFunction=function(t){switch(t){case L.PATTERN000:return function(r,h){return(r+h)%2==0};case L.PATTERN001:return function(r,h){return r%2==0};case L.PATTERN010:return function(r,h){return h%3==0};case L.PATTERN011:return function(r,h){return(r+h)%3==0};case L.PATTERN100:return function(r,h){return(Math.floor(r/2)+Math.floor(h/3))%2==0};case L.PATTERN101:return function(r,h){return r*h%2+r*h%3==0};case L.PATTERN110:return function(r,h){return(r*h%2+r*h%3)%2==0};case L.PATTERN111:return function(r,h){return(r*h%3+(r+h)%2)%2==0};default:throw"bad maskPattern:"+t}},n.getErrorCorrectPolynomial=function(t){for(var r=K([1],0),h=0;h<t;h+=1)r=r.multiply(K([1,M.gexp(h)],0));return r},n.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case D.MODE_NUMBER:return 10;case D.MODE_ALPHA_NUM:return 9;case D.MODE_8BIT_BYTE:return 8;case D.MODE_KANJI:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case D.MODE_NUMBER:return 12;case D.MODE_ALPHA_NUM:return 11;case D.MODE_8BIT_BYTE:return 16;case D.MODE_KANJI:return 10;default:throw"mode:"+t}else if(r<41)switch(t){case D.MODE_NUMBER:return 14;case D.MODE_ALPHA_NUM:return 13;case D.MODE_8BIT_BYTE:return 16;case D.MODE_KANJI:return 12;default:throw"mode:"+t}else throw"type:"+r},n.getLostPoint=function(t){for(var r=t.getModuleCount(),h=0,i=0;i<r;i+=1)for(var v=0;v<r;v+=1){for(var _=0,B=t.isDark(i,v),y=-1;y<=1;y+=1)if(!(i+y<0||r<=i+y))for(var T=-1;T<=1;T+=1)v+T<0||r<=v+T||y==0&&T==0||B==t.isDark(i+y,v+T)&&(_+=1);_>5&&(h+=3+_-5)}for(var i=0;i<r-1;i+=1)for(var v=0;v<r-1;v+=1){var E=0;t.isDark(i,v)&&(E+=1),t.isDark(i+1,v)&&(E+=1),t.isDark(i,v+1)&&(E+=1),t.isDark(i+1,v+1)&&(E+=1),(E==0||E==4)&&(h+=3)}for(var i=0;i<r;i+=1)for(var v=0;v<r-6;v+=1)t.isDark(i,v)&&!t.isDark(i,v+1)&&t.isDark(i,v+2)&&t.isDark(i,v+3)&&t.isDark(i,v+4)&&!t.isDark(i,v+5)&&t.isDark(i,v+6)&&(h+=40);for(var v=0;v<r;v+=1)for(var i=0;i<r-6;i+=1)t.isDark(i,v)&&!t.isDark(i+1,v)&&t.isDark(i+2,v)&&t.isDark(i+3,v)&&t.isDark(i+4,v)&&!t.isDark(i+5,v)&&t.isDark(i+6,v)&&(h+=40);for(var N=0,v=0;v<r;v+=1)for(var i=0;i<r;i+=1)t.isDark(i,v)&&(N+=1);var m=Math.abs(100*N/r/r-50)/5;return h+=m*10,h},n})(),M=(function(){for(var x=new Array(256),w=new Array(256),g=0;g<8;g+=1)x[g]=1<<g;for(var g=8;g<256;g+=1)x[g]=x[g-4]^x[g-5]^x[g-6]^x[g-8];for(var g=0;g<255;g+=1)w[x[g]]=g;var l={};return l.glog=function(n){if(n<1)throw"glog("+n+")";return w[n]},l.gexp=function(n){for(;n<0;)n+=255;for(;n>=256;)n-=255;return x[n]},l})();function K(x,w){if(typeof x.length>"u")throw x.length+"/"+w;var g=(function(){for(var n=0;n<x.length&&x[n]==0;)n+=1;for(var s=new Array(x.length-n+w),t=0;t<x.length-n;t+=1)s[t]=x[t+n];return s})(),l={};return l.getAt=function(n){return g[n]},l.getLength=function(){return g.length},l.multiply=function(n){for(var s=new Array(l.getLength()+n.getLength()-1),t=0;t<l.getLength();t+=1)for(var r=0;r<n.getLength();r+=1)s[t+r]^=M.gexp(M.glog(l.getAt(t))+M.glog(n.getAt(r)));return K(s,0)},l.mod=function(n){if(l.getLength()-n.getLength()<0)return l;for(var s=M.glog(l.getAt(0))-M.glog(n.getAt(0)),t=new Array(l.getLength()),r=0;r<l.getLength();r+=1)t[r]=l.getAt(r);for(var r=0;r<n.getLength();r+=1)t[r]^=M.gexp(M.glog(n.getAt(r))+s);return K(t,0).mod(n)},l}var Y=(function(){var x=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],w=function(n,s){var t={};return t.totalCount=n,t.dataCount=s,t},g={},l=function(n,s){switch(s){case O.L:return x[(n-1)*4+0];case O.M:return x[(n-1)*4+1];case O.Q:return x[(n-1)*4+2];case O.H:return x[(n-1)*4+3];default:return}};return g.getRSBlocks=function(n,s){var t=l(n,s);if(typeof t>"u")throw"bad rs block @ typeNumber:"+n+"/errorCorrectionLevel:"+s;for(var r=t.length/3,h=[],i=0;i<r;i+=1)for(var v=t[i*3+0],_=t[i*3+1],B=t[i*3+2],y=0;y<v;y+=1)h.push(w(_,B));return h},g})(),G=function(){var x=[],w=0,g={};return g.getBuffer=function(){return x},g.getAt=function(l){var n=Math.floor(l/8);return(x[n]>>>7-l%8&1)==1},g.put=function(l,n){for(var s=0;s<n;s+=1)g.putBit((l>>>n-s-1&1)==1)},g.getLengthInBits=function(){return w},g.putBit=function(l){var n=Math.floor(w/8);x.length<=n&&x.push(0),l&&(x[n]|=128>>>w%8),w+=1},g},$=function(x){var w=D.MODE_NUMBER,g=x,l={};l.getMode=function(){return w},l.getLength=function(t){return g.length},l.write=function(t){for(var r=g,h=0;h+2<r.length;)t.put(n(r.substring(h,h+3)),10),h+=3;h<r.length&&(r.length-h==1?t.put(n(r.substring(h,h+1)),4):r.length-h==2&&t.put(n(r.substring(h,h+2)),7))};var n=function(t){for(var r=0,h=0;h<t.length;h+=1)r=r*10+s(t.charAt(h));return r},s=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-48;throw"illegal char :"+t};return l},W=function(x){var w=D.MODE_ALPHA_NUM,g=x,l={};l.getMode=function(){return w},l.getLength=function(s){return g.length},l.write=function(s){for(var t=g,r=0;r+1<t.length;)s.put(n(t.charAt(r))*45+n(t.charAt(r+1)),11),r+=2;r<t.length&&s.put(n(t.charAt(r)),6)};var n=function(s){if("0"<=s&&s<="9")return s.charCodeAt(0)-48;if("A"<=s&&s<="Z")return s.charCodeAt(0)-65+10;switch(s){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+s}};return l},V=function(x){var w=D.MODE_8BIT_BYTE,g=x,l=P.stringToBytes(x),n={};return n.getMode=function(){return w},n.getLength=function(s){return l.length},n.write=function(s){for(var t=0;t<l.length;t+=1)s.put(l[t],8)},n},q=function(x){var w=D.MODE_KANJI,g=x,l=P.stringToBytesFuncs.SJIS;if(!l)throw"sjis not supported.";(function(t,r){var h=l(t);if(h.length!=2||(h[0]<<8|h[1])!=r)throw"sjis not supported."})("\\u53CB",38726);var n=l(x),s={};return s.getMode=function(){return w},s.getLength=function(t){return~~(n.length/2)},s.write=function(t){for(var r=n,h=0;h+1<r.length;){var i=(255&r[h])<<8|255&r[h+1];if(33088<=i&&i<=40956)i-=33088;else if(57408<=i&&i<=60351)i-=49472;else throw"illegal char at "+(h+1)+"/"+i;i=(i>>>8&255)*192+(i&255),t.put(i,13),h+=2}if(h<r.length)throw"illegal char at "+(h+1)},s},j=function(){var x=[],w={};return w.writeByte=function(g){x.push(g&255)},w.writeShort=function(g){w.writeByte(g),w.writeByte(g>>>8)},w.writeBytes=function(g,l,n){l=l||0,n=n||g.length;for(var s=0;s<n;s+=1)w.writeByte(g[s+l])},w.writeString=function(g){for(var l=0;l<g.length;l+=1)w.writeByte(g.charCodeAt(l))},w.toByteArray=function(){return x},w.toString=function(){var g="";g+="[";for(var l=0;l<x.length;l+=1)l>0&&(g+=","),g+=x[l];return g+="]",g},w},z=function(){var x=0,w=0,g=0,l="",n={},s=function(r){l+=String.fromCharCode(t(r&63))},t=function(r){if(!(r<0)){if(r<26)return 65+r;if(r<52)return 97+(r-26);if(r<62)return 48+(r-52);if(r==62)return 43;if(r==63)return 47}throw"n:"+r};return n.writeByte=function(r){for(x=x<<8|r&255,w+=8,g+=1;w>=6;)s(x>>>w-6),w-=6},n.flush=function(){if(w>0&&(s(x<<6-w),x=0,w=0),g%3!=0)for(var r=3-g%3,h=0;h<r;h+=1)l+="="},n.toString=function(){return l},n},rr=function(x){var w=x,g=0,l=0,n=0,s={};s.read=function(){for(;n<8;){if(g>=w.length){if(n==0)return-1;throw"unexpected end of file./"+n}var r=w.charAt(g);if(g+=1,r=="=")return n=0,-1;if(r.match(/^\\s$/))continue;l=l<<6|t(r.charCodeAt(0)),n+=6}var h=l>>>n-8&255;return n-=8,h};var t=function(r){if(65<=r&&r<=90)return r-65;if(97<=r&&r<=122)return r-97+26;if(48<=r&&r<=57)return r-48+52;if(r==43)return 62;if(r==47)return 63;throw"c:"+r};return s},tr=function(x,w){var g=x,l=w,n=new Array(x*w),s={};s.setPixel=function(i,v,_){n[v*g+i]=_},s.write=function(i){i.writeString("GIF87a"),i.writeShort(g),i.writeShort(l),i.writeByte(128),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(255),i.writeByte(255),i.writeByte(255),i.writeString(","),i.writeShort(0),i.writeShort(0),i.writeShort(g),i.writeShort(l),i.writeByte(0);var v=2,_=r(v);i.writeByte(v);for(var B=0;_.length-B>255;)i.writeByte(255),i.writeBytes(_,B,255),B+=255;i.writeByte(_.length-B),i.writeBytes(_,B,_.length-B),i.writeByte(0),i.writeString(";")};var t=function(i){var v=i,_=0,B=0,y={};return y.write=function(T,E){if(T>>>E)throw"length over";for(;_+E>=8;)v.writeByte(255&(T<<_|B)),E-=8-_,T>>>=8-_,B=0,_=0;B=T<<_|B,_=_+E},y.flush=function(){_>0&&v.writeByte(B)},y},r=function(i){for(var v=1<<i,_=(1<<i)+1,B=i+1,y=h(),T=0;T<v;T+=1)y.add(String.fromCharCode(T));y.add(String.fromCharCode(v)),y.add(String.fromCharCode(_));var E=j(),N=t(E);N.write(v,B);var m=0,U=String.fromCharCode(n[m]);for(m+=1;m<n.length;){var H=String.fromCharCode(n[m]);m+=1,y.contains(U+H)?U=U+H:(N.write(y.indexOf(U),B),y.size()<4095&&(y.size()==1<<B&&(B+=1),y.add(U+H)),U=H)}return N.write(y.indexOf(U),B),N.write(_,B),N.flush(),E.toByteArray()},h=function(){var i={},v=0,_={};return _.add=function(B){if(_.contains(B))throw"dup key:"+B;i[B]=v,v+=1},_.size=function(){return v},_.indexOf=function(B){return i[B]},_.contains=function(B){return typeof i[B]<"u"},_};return s},er=function(x,w,g){for(var l=tr(x,w),n=0;n<w;n+=1)for(var s=0;s<x;s+=1)l.setPixel(s,n,g(s,n));var t=j();l.write(t);for(var r=z(),h=t.toByteArray(),i=0;i<h.length;i+=1)r.writeByte(h[i]);return r.flush(),"data:image/gif;base64,"+r};return P})();(function(){qrcode.stringToBytesFuncs["UTF-8"]=function(P){function D(O){for(var L=[],k=0;k<O.length;k++){var M=O.charCodeAt(k);M<128?L.push(M):M<2048?L.push(192|M>>6,128|M&63):M<55296||M>=57344?L.push(224|M>>12,128|M>>6&63,128|M&63):(k++,M=65536+((M&1023)<<10|O.charCodeAt(k)&1023),L.push(240|M>>18,128|M>>12&63,128|M>>6&63,128|M&63))}return L}return D(P)}})(),(function(P){typeof define=="function"&&define.amd?define([],P):typeof exports=="object"&&(module.exports=P())})(function(){return qrcode});

boot();
<\/script>
</body></html>`;

// workers/ui.js
function renderPage(nonce, config) {
  return PAGE.replaceAll("__VERSION__", VERSION).replaceAll("__NONCE__", nonce).replace("__CONFIG__", JSON.stringify(config).replaceAll("<", "\\u003c"));
}
var PAGE = PAGE_A + PAGE_B;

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
  return (u && u.backupQuotaBytes) ?? DEFAULT_BACKUP_QUOTA;
}
async function listBackups(env, username) {
  const metas = [];
  for (const name of await listAllKeys(env, `backupmeta:${username}:`)) {
    const raw = await env.APPS_KV.get(name);
    if (!raw) continue;
    try {
      metas.push(JSON.parse(raw));
    } catch {
    }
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
  const warnings = [];
  const readHtml = (ver) => env.APPS_KV.get(blobKeyFor(projectId, ver));
  const cur = m.versions.find((v) => v.v === m.currentVersion);
  const html = await readHtml(cur);
  if (!html) return { error: ["STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528", 503] };
  let icons = null;
  if (cur && cur.iconVersion) {
    const i180 = await env.APPS_KV.get(iconKeyFor("icon180", projectId, cur), "arrayBuffer");
    const i512 = await env.APPS_KV.get(iconKeyFor("icon512", projectId, cur), "arrayBuffer");
    if (i180 && i512) icons = { icon180: b64encode(new Uint8Array(i180)), icon512: b64encode(new Uint8Array(i512)) };
    else warnings.push("\u5716\u6A19\u907A\u5931\uFF0C\u5099\u4EFD\u4E0D\u542B\u5716\u6A19");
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
      const vh = v.v === m.currentVersion ? html : await readHtml(v);
      if (vh) payload.versions.push({ v: v.v, html: vh, note: v.note || "", createdAt: v.createdAt });
      else warnings.push(`\u7248\u672C v${v.v} \u5167\u5BB9\u907A\u5931\uFF0C\u672A\u7D0D\u5165\u5099\u4EFD`);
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
    hasIcon: !!icons,
    warnings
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
  return { backup: bmeta, usedBytes: used + gz.length, quotaBytes: quota, warnings };
}
async function getBackupMeta(env, username, id) {
  const raw = await env.APPS_KV.get(`backupmeta:${username}:${id}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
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
  const got = await readBackupPayload(env, principal2.username, id);
  if (!got) return { error: ["VALIDATE", "\u5099\u4EFD\u4E0D\u5B58\u5728", 404] };
  const { bmeta, payload } = got;
  let icons = null;
  if (payload.icons) {
    const icon180Bytes = b64decode(payload.icons.icon180);
    const icon512Bytes = b64decode(payload.icons.icon512);
    if (validatePngIcon(icon180Bytes, 180) && validatePngIcon(icon512Bytes, 512))
      icons = { icon180Bytes, icon512Bytes };
  }
  const versions = Array.isArray(payload.versions) && payload.versions.length ? [...payload.versions].sort((a, b) => a.v - b.v) : [{ v: bmeta.version, html: payload.html, note: "" }];
  const bytesOf = (h) => new TextEncoder().encode(h).length;
  if (mode === "overwrite") {
    const existing = await getMeta(env, payload.projectId);
    if (!existing || existing.deleted)
      return { error: ["VALIDATE", "\u539F\u5C08\u6848\u5DF2\u4E0D\u5B58\u5728\uFF0C\u53EA\u80FD\u9084\u539F\u6210\u65B0\u5C08\u6848", 404] };
    if (principal2.role !== "admin" && existing.owner !== principal2.username)
      return { error: ["FORBIDDEN", "\u7121\u6B0A\u8986\u84CB\u6B64\u5C08\u6848", 403] };
    if (expectedRev == null || Number(expectedRev) !== (existing.rev || 1))
      return { error: ["CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406", 409] };
    let meta2 = await ensureMigrated(env, existing);
    if ((meta2.retention || 3) < versions.length) {
      meta2.retention = Math.min(100, versions.length);
      await saveMeta(env, meta2);
    }
    const mapped2 = /* @__PURE__ */ new Map();
    for (const ver of versions) {
      meta2 = await publishVersion(env, principal2, {
        id: meta2.id,
        existingMeta: meta2,
        html: ver.html,
        fileSize: bytesOf(ver.html),
        fileName: "backup.html",
        title: payload.title,
        note: `\u9084\u539F\u5099\u4EFD v${ver.v}`,
        icons: ver.v === bmeta.version ? icons : null,
        expectedRev: meta2.rev
      });
      mapped2.set(ver.v, meta2.currentVersion);
    }
    const targetNew2 = mapped2.get(bmeta.version);
    if (targetNew2 && meta2.currentVersion !== targetNew2)
      meta2 = await rollbackVersion(env, principal2, meta2, targetNew2, meta2.rev);
    if (meta2.expiresAt || meta2.disabled) {
      meta2.expiresAt = null;
      meta2.disabled = false;
      meta2.rev = (meta2.rev || 1) + 1;
      await saveMeta(env, meta2);
    }
    await audit(env, principal2.username, "backup.restore", { id, mode, projectId: meta2.id });
    return { project: meta2, mode };
  }
  const newId = newAppId();
  let meta = null;
  const mapped = /* @__PURE__ */ new Map();
  for (const ver of versions) {
    meta = await publishVersion(env, principal2, {
      id: newId,
      existingMeta: meta,
      html: ver.html,
      fileSize: bytesOf(ver.html),
      fileName: "backup.html",
      title: (payload.title + "\uFF08\u9084\u539F\uFF09").slice(0, 120),
      note: `\u9084\u539F\u5099\u4EFD v${ver.v}`,
      icons: ver.v === bmeta.version ? icons : null,
      expectedRev: meta ? meta.rev : void 0
    });
    mapped.set(ver.v, meta.currentVersion);
    if ((meta.retention || 3) < versions.length) {
      meta.retention = Math.min(100, versions.length);
      await saveMeta(env, meta);
    }
  }
  const targetNew = mapped.get(bmeta.version);
  if (targetNew && meta.currentVersion !== targetNew)
    meta = await rollbackVersion(env, principal2, meta, targetNew, meta.rev);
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
async function getMaintenance(env, fresh = false) {
  if (!fresh && cache && Date.now() - cache.at < 1e4) return cache.cfg;
  let cfg = null;
  try {
    const raw = await env.APPS_KV.get("maintenance:config");
    if (raw) cfg = JSON.parse(raw);
  } catch {
    return null;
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
    // Schedule is only public while maintenance is actually active.
    startsAt: active ? cfg.startsAt || null : null,
    endsAt: active ? cfg.endsAt || null : null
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
function pageResponse(env, req) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  let imgSrc = "'self' data: blob:";
  try {
    imgSrc += " " + new URL(appsOrigin(env)).origin;
  } catch {
  }
  const etag = `"page-${VERSION}"`;
  if (req && req.headers.get("if-none-match") === etag)
    return new Response(null, { status: 304, headers: { etag, "cache-control": "no-cache" } });
  return new Response(renderPage(nonce, { appsOrigin: appsOrigin(env) }), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      etag,
      "content-security-policy": `default-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src ${imgSrc}; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }
  });
}
var readJson = (req) => req.json().catch(() => ({}));
var TOKEN_SCOPES = ["projects:read", "projects:write", "projects:rollback", "backups:trigger"];
function tokenScopeOk(principal2, scope) {
  return !principal2.token || principal2.token.scopes.includes(scope);
}
async function handlePublish(req, env, rid) {
  const auth = await requireAuth(req, env, rid, { mutation: true });
  if (auth.response) {
    await audit(env, "(unauthenticated)", "upload.rejected", {
      reason: "auth",
      path: "/api/publish",
      status: auth.response.status,
      hasSessionCookie: /(?:^|;\s*)__Host-session=/.test(req.headers.get("cookie") || ""),
      request_id: rid
    });
    return auth.response;
  }
  const p = auth.principal;
  const actor = p.token ? `token:${p.token.name}` : p.username;
  let size = null;
  const fail = async (code, msg, status) => {
    await audit(env, actor, "project.publish.fail", {
      code,
      status,
      request_id: rid,
      size,
      ext: "html"
    });
    return err(code, msg, status, rid);
  };
  if (!tokenScopeOk(p, "projects:write"))
    return fail("FORBIDDEN", "token \u7F3A\u5C11 projects:write scope", 403);
  const clen = Number(req.headers.get("content-length"));
  if (Number.isFinite(clen) && clen > 11 * 1024 * 1024)
    return fail("VALIDATE", "\u8ACB\u6C42\u904E\u5927\uFF08\u4E0A\u9650\u7D04 11MB\uFF09", 413);
  const idemKey = req.headers.get("idempotency-key");
  if (idemKey && idemKey.length > 128)
    return fail("VALIDATE", "Idempotency-Key \u904E\u9577\uFF08\u4E0A\u9650 128\uFF09", 400);
  const body = await readJson(req);
  const payloadHash = idemKey && p.token ? await sha256Hex(JSON.stringify(body)) : null;
  if (idemKey && p.token) {
    const prev = await env.APPS_KV.get(`idem:${p.token.id}:${idemKey}`);
    if (prev) {
      const rec = JSON.parse(prev);
      if (rec.payloadHash && rec.payloadHash !== payloadHash)
        return fail("CONFLICT", "Idempotency-Key \u5DF2\u7528\u65BC\u4E0D\u540C\u5167\u5BB9", 409);
      return json(rec.response || rec);
    }
  }
  const html = typeof body.html === "string" ? body.html : "";
  if (!html) return fail("VALIDATE", "\u7F3A\u5C11 html", 400);
  size = new TextEncoder().encode(html).length;
  if (size > MAX_BYTES) return fail("VALIDATE", "\u6A94\u6848\u8D85\u904E 10MB \u4E0A\u9650", 413);
  if (html.includes("\0"))
    return fail("VALIDATE", "\u5167\u5BB9\u542B\u4E8C\u9032\u4F4D\u8CC7\u6599\uFF0C\u4E0D\u662F HTML \u6587\u5B57\u6A94", 400);
  if (!looksLikeHtml(html))
    return fail("VALIDATE", "\u5167\u5BB9\u4E0D\u50CF HTML\uFF08\u9700\u8981 HTML \u6A19\u7C64\u7D50\u69CB\uFF09", 400);
  try {
    let meta;
    if (body.projectId) {
      const existing = await getMeta(env, String(body.projectId));
      if (!existing || existing.deleted) return fail("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404);
      if (!canAccessProject(p, existing)) return fail("FORBIDDEN", "\u7121\u6B0A\u66F4\u65B0\u6B64\u5C08\u6848", 403);
      meta = await publishVersion(env, p, {
        id: existing.id,
        existingMeta: existing,
        html,
        fileSize: size,
        fileName: "publish.html",
        title: normalizeTitle(body.title),
        note: normalizeNote(body.note),
        icons: null,
        expectedRev: body.expectedRev ?? null,
        requestId: rid
      });
    } else {
      meta = await publishVersion(env, p, {
        id: newAppId(),
        existingMeta: null,
        html,
        fileSize: size,
        fileName: "publish.html",
        title: normalizeTitle(body.title),
        note: normalizeNote(body.note),
        icons: null,
        requestId: rid
      });
    }
    const out = {
      ok: true,
      id: meta.id,
      title: meta.title,
      version: meta.currentVersion,
      rev: meta.rev,
      url: `${appsOrigin(env)}/a/${meta.id}`
    };
    if (idemKey && p.token)
      await env.APPS_KV.put(
        `idem:${p.token.id}:${idemKey}`,
        JSON.stringify({ payloadHash, response: out }),
        { expirationTtl: 86400 }
      );
    await audit(
      env,
      actor,
      "project.publish",
      { id: meta.id, version: meta.currentVersion, request_id: rid, size }
    );
    return json(out);
  } catch (e) {
    if (e.code === "CONFLICT") return fail("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u66F4\u65B0\uFF0C\u8ACB\u5E36\u6700\u65B0 expectedRev \u91CD\u8A66", 409);
    if (e.code === "QUOTA") return fail("QUOTA", e.message, 413);
    if (e.message === "STORE_VERIFY")
      return fail("STORE", "\u5BEB\u5165\u5F8C\u8B80\u56DE\u9A57\u8B49\u5931\u6557\uFF0C\u8ACB\u91CD\u8A66", 503);
    await audit(
      env,
      actor,
      "project.publish.fail",
      { code: "STORE", status: 500, request_id: rid, size, ext: "html" }
    );
    throw e;
  }
}
async function handleUpload(req, env, rid) {
  const auth = await requireAuth(req, env, rid, { mutation: true });
  if (auth.response) {
    await audit(env, "(unauthenticated)", "upload.rejected", {
      reason: "auth",
      path: "/upload",
      status: auth.response.status,
      hasSessionCookie: /(?:^|;\s*)__Host-session=/.test(req.headers.get("cookie") || ""),
      request_id: rid
    });
    return auth.response;
  }
  const p = auth.principal;
  let fileSize = null, fileExt = null;
  const fail = async (code, msg, status) => {
    await audit(env, p.username, "project.upload.fail", {
      code,
      message: msg,
      status,
      request_id: rid,
      size: fileSize,
      ext: fileExt,
      ipHash: (await sha256Hex(req.headers.get("cf-connecting-ip") || "")).slice(0, 12)
    });
    return err(code, msg, status, rid);
  };
  const clen = Number(req.headers.get("content-length"));
  if (Number.isFinite(clen) && clen > 12 * 1024 * 1024)
    return fail("VALIDATE", "\u8ACB\u6C42\u904E\u5927\uFF08\u4E0A\u9650\u7D04 12MB\uFF09", 413);
  const form = await req.formData().catch(() => null);
  const file = form && form.get("file");
  if (!file || typeof file === "string") return fail("VALIDATE", "\u7F3A\u5C11\u6A94\u6848", 400);
  fileSize = file.size;
  fileExt = ((file.name || "").match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || null;
  const hasIcon = ["icon180", "icon512"].some((k) => {
    const v = form.get(k);
    return v && typeof v !== "string";
  });
  await audit(env, p.username, "upload.attempt", {
    request_id: rid,
    size: fileSize,
    ext: fileExt,
    hasIcon,
    projectId: form.get("projectId") ? String(form.get("projectId")) : null
  });
  if (!/\.html?$/i.test(file.name || "")) return fail("VALIDATE", "\u53EA\u63A5\u53D7 .html / .htm \u6A94\u6848", 400);
  if (file.size === 0) return fail("VALIDATE", "\u7A7A\u6A94\u6848", 400);
  if (file.size > MAX_BYTES) return fail("VALIDATE", `\u6A94\u6848\u8D85\u904E ${MAX_BYTES / 1048576}MB \u4E0A\u9650`, 413);
  let html;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return fail("VALIDATE", "\u6A94\u6848\u4E0D\u662F UTF-8 \u7DE8\u78BC\uFF0C\u8ACB\u8F49\u5B58 UTF-8 \u5F8C\u518D\u4E0A\u50B3", 400);
  }
  if (html.includes("\0"))
    return fail("VALIDATE", "\u5167\u5BB9\u542B\u4E8C\u9032\u4F4D\u8CC7\u6599\uFF0C\u4E0D\u662F HTML \u6587\u5B57\u6A94", 400);
  if (!looksLikeHtml(html))
    return fail("VALIDATE", "\u5167\u5BB9\u4E0D\u50CF HTML\uFF08\u9700\u8981 HTML \u6A19\u7C64\u7D50\u69CB\uFF09", 400);
  let icons = null;
  const icon180 = form.get("icon180"), icon512 = form.get("icon512");
  if (icon180 && typeof icon180 !== "string" || icon512 && typeof icon512 !== "string") {
    if (!icon180 || typeof icon180 === "string" || !icon512 || typeof icon512 === "string")
      return fail("ICON_VALIDATE", "\u5716\u6A19\u4E0D\u5B8C\u6574\uFF0C\u8ACB\u91CD\u65B0\u9078\u64C7\u5716\u7247", 400);
    if (icon180.size > MAX_ICON_BYTES || icon512.size > MAX_ICON_BYTES)
      return fail("ICON_TOO_LARGE", "\u5716\u6A19\u8D85\u904E 512KB \u4E0A\u9650", 413);
    const icon180Bytes = new Uint8Array(await icon180.arrayBuffer());
    const icon512Bytes = new Uint8Array(await icon512.arrayBuffer());
    if (!validatePngIcon(icon180Bytes, 180) || !validatePngIcon(icon512Bytes, 512))
      return fail("ICON_VALIDATE", "\u5716\u6A19\u5FC5\u9808\u662F 180x180 \u8207 512x512 PNG", 400);
    icons = { icon180Bytes, icon512Bytes };
  }
  const projectId = form.get("projectId");
  const title = normalizeTitle((form.get("title") || "").toString());
  const note = normalizeNote((form.get("note") || "").toString());
  try {
    if (projectId) {
      const existing = await getMeta(env, String(projectId));
      if (!existing || existing.deleted) return fail("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404);
      if (!canAccessProject(p, existing)) return fail("FORBIDDEN", "\u7121\u6B0A\u66F4\u65B0\u6B64\u5C08\u6848", 403);
      const meta2 = await publishVersion(env, p, {
        id: existing.id,
        existingMeta: existing,
        html,
        fileSize: file.size,
        fileName: file.name,
        title,
        note,
        icons,
        expectedRev: form.get("expectedRev") || null,
        requestId: rid
      });
      await audit(
        env,
        p.username,
        "upload.success",
        { request_id: rid, id: meta2.id, version: meta2.currentVersion, size: fileSize }
      );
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
      icons,
      requestId: rid
    });
    await audit(
      env,
      p.username,
      "upload.success",
      { request_id: rid, id, version: 1, size: fileSize }
    );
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
      return fail("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406\u5F8C\u518D\u8A66", 409);
    if (e.code === "QUOTA") return fail("QUOTA", e.message, 413);
    if (e.message === "STORE_VERIFY")
      return fail("STORE", "\u5BEB\u5165\u5F8C\u8B80\u56DE\u9A57\u8B49\u5931\u6557\uFF0C\u8ACB\u91CD\u8A66", 503);
    await audit(
      env,
      p.username,
      "project.upload.fail",
      { code: "STORE", status: 500, request_id: rid, size: fileSize, ext: fileExt }
    );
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
        return json({ ok: true, service: "upload", version: VERSION, time: (/* @__PURE__ */ new Date()).toISOString() });
      if ((path === "/" || path === "/admin") && req.method === "GET")
        return pageResponse(env, req);
      if (path === "/api/bootstrap-status" && req.method === "GET") {
        const names = await listUsernames(env);
        return json({
          ok: true,
          needsSetup: names.length === 0,
          legacyEnabled: false,
          maintenance: publicMaintenance(await getMaintenance(env))
        });
      }
      if ((req.headers.get("authorization") || "").startsWith("Bearer hta_")) {
        const allowed = path === "/api/publish" && req.method === "POST" || path === "/api/projects" && req.method === "GET" || /^\/api\/projects\/[A-Za-z0-9_-]{16,}$/.test(path) && req.method === "GET" || /^\/api\/projects\/[A-Za-z0-9_-]{16,}\/rollback$/.test(path) && req.method === "POST" || path === "/api/admin/auto-backup" && req.method === "POST";
        if (!allowed) return err("FORBIDDEN", "API token \u4E0D\u53EF\u5B58\u53D6\u6B64\u7AEF\u9EDE", 403, rid);
      }
      const maintCfg = await getMaintenance(env);
      if (maintenanceActive(maintCfg) && !["/", "/admin", "/api/login", "/api/logout", "/api/setup"].includes(path)) {
        const auth = await requireAuth(req, env, rid);
        if (!auth.principal || auth.principal.role !== "admin" || auth.principal.token) {
          await audit(
            env,
            auth.principal ? auth.principal.username : "(unauthenticated)",
            "upload.rejected",
            {
              reason: "maintenance",
              path,
              status: 503,
              hasSessionCookie: /(?:^|;\s*)__Host-session=/.test(req.headers.get("cookie") || ""),
              role: auth.principal ? auth.principal.role : null,
              request_id: rid
            }
          );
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
        if (!env.UPLOAD_PASSWORD || typeof legacyPassword !== "string" || !constantTimeEqual(legacyPassword, env.UPLOAD_PASSWORD))
          return err("AUTH", "\u8A2D\u5B9A\u5BC6\u78BC\u932F\u8AA4", 401, rid);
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
        const pwOk = user ? await verifyPassword(env, String(password || ""), user.pw) : false;
        const ok = user && !user.disabled && pwOk;
        if (!ok) {
          if (!user) await verifyPassword(env, String(password || ""), null);
          await recordLoginFailure(req, env, name);
          await audit(env, name || "(unknown)", "login.fail", {});
          return err("AUTH", "\u5E33\u865F\u6216\u5BC6\u78BC\u932F\u8AA4", 401, rid);
        }
        await clearLoginFailures(req, env, name);
        if (needsRehash(user.pw)) user.pw = await hashPassword(env, String(password || ""));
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
        } catch {
        }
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
        await destroySession(req, env);
        clearPrincipalCache();
        const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        for (const c of clearCookies()) headers.append("set-cookie", c);
        return new Response(JSON.stringify({ ok: true }), { headers });
      }
      if (path === "/api/change-password" && req.method === "POST") {
        const auth = await requireAuth(req, env, rid, { mutation: true });
        if (auth.response) return auth.response;
        const { current, next } = await readJson(req);
        if (!validPassword(next)) return err("VALIDATE", "\u65B0\u5BC6\u78BC\u81F3\u5C11 10 \u5B57", 400, rid);
        const user = await getUser(env, auth.principal.username);
        if (!await verifyPassword(env, String(current || ""), user.pw))
          return err("AUTH", "\u76EE\u524D\u5BC6\u78BC\u932F\u8AA4", 401, rid);
        user.pw = await hashPassword(env, next);
        user.mustChangePassword = false;
        user.sessionVersion = (user.sessionVersion || 1) + 1;
        clearPrincipalCache();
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
          return err("FORBIDDEN", "token \u7F3A\u5C11 projects:read scope", 403, rid);
        return json({ ok: true, projects: await listProjects(env, auth.principal, appsOrigin(env)) });
      }
      const proj = path.match(/^\/api\/projects\/([A-Za-z0-9_-]{16,})(\/rollback|\/download|\/pin-version|\/restore|\/copy)?$/);
      if (proj) {
        const [, id, sub2] = proj;
        const auth = await requireAuth(req, env, rid, { mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        const meta = await getMeta(env, id);
        if (!meta || meta.deleted && sub2 !== "/restore") return err("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "\u7121\u6B0A\u5B58\u53D6\u6B64\u5C08\u6848", 403, rid);
        if (auth.principal.token) {
          const tp = auth.principal;
          const allowed = !sub2 && req.method === "GET" && tokenScopeOk(tp, "projects:read") || sub2 === "/rollback" && req.method === "POST" && tokenScopeOk(tp, "projects:rollback");
          if (!allowed) return err("FORBIDDEN", "token scope \u4E0D\u8DB3", 403, rid);
        }
        if (!sub2 && req.method === "GET") {
          const view = normalizeMeta(meta);
          return json({
            ok: true,
            project: publicMeta(view, appsOrigin(env)),
            versions: publicVersions(view)
          });
        }
        if (sub2 === "/download" && req.method === "GET") {
          const m = normalizeMeta(meta);
          const cur = m.versions.find((v) => v.v === m.currentVersion);
          const html = await env.APPS_KV.get(
            meta.versions ? blobKeyFor(id, cur) : `html:${id}`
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
        if (!sub2 && req.method === "PATCH") {
          const body = await readJson(req);
          const m = await ensureMigrated(env, meta);
          if (body.expectedRev == null)
            return err("VALIDATE", "\u7F3A\u5C11 expectedRev", 400, rid);
          if (Number(body.expectedRev) !== (m.rev || 1))
            return err("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406", 409, rid);
          if (typeof body.title === "string" && body.title.trim())
            m.title = body.title.trim().slice(0, 120);
          if (typeof body.disabled === "boolean") m.disabled = body.disabled;
          if (body.expiresAt === null) m.expiresAt = null;
          else if (typeof body.expiresAt === "string") {
            if (isNaN(Date.parse(body.expiresAt)))
              return err("VALIDATE", "\u5230\u671F\u6642\u9593\u683C\u5F0F\u932F\u8AA4", 400, rid);
            m.expiresAt = new Date(body.expiresAt).toISOString();
          }
          if (Array.isArray(body.tags))
            m.tags = [...new Set(body.tags.map((t) => String(t).trim().slice(0, 24)).filter(Boolean))].slice(0, 10);
          if (typeof body.pinned === "boolean") m.pinned = body.pinned;
          if (body.retention != null) {
            const r = Number(body.retention);
            const cap = auth.principal.role === "admin" ? 100 : 10;
            if (!Number.isInteger(r) || r < 1 || r > cap)
              return err("VALIDATE", `\u4FDD\u7559\u7248\u672C\u6578\u9808\u70BA 1\u2013${cap}`, 400, rid);
            m.retention = r;
          }
          if (body.slug !== void 0) {
            const slug = body.slug === null ? null : String(body.slug).trim().toLowerCase();
            const RESERVED = /* @__PURE__ */ new Set(["admin", "api", "login", "logout", "upload", "healthz", "probe", "a", "assets", "static", "manifest", "icon", "favicon", "robots", "sitemap"]);
            if (slug !== null && (!/^[a-z0-9][a-z0-9-]{2,31}$/.test(slug) || RESERVED.has(slug)))
              return err("VALIDATE", "\u77ED\u9023\u7D50\u9808\u70BA 3\u201332 \u5B57\u5C0F\u5BEB\u82F1\u6578/\u9023\u5B57\u865F\uFF0C\u4E14\u4E0D\u53EF\u7528\u4FDD\u7559\u5B57", 400, rid);
            if (slug && slug !== m.slug) {
              const taken = await env.APPS_KV.get(`slug:${slug}`);
              if (taken && taken !== id) return err("CONFLICT", "\u6B64\u77ED\u9023\u7D50\u5DF2\u88AB\u4F7F\u7528", 409, rid);
            }
            if (m.slug && m.slug !== slug) await env.APPS_KV.delete(`slug:${m.slug}`);
            if (slug) await env.APPS_KV.put(`slug:${slug}`, id);
            m.slug = slug;
          }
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
        if (!sub2 && req.method === "DELETE") {
          await deleteProject(env, auth.principal, meta);
          return json({ ok: true, id, deleted: true });
        }
        if (sub2 === "/pin-version" && req.method === "POST") {
          const body = await readJson(req);
          const m = await ensureMigrated(env, meta);
          if (body.expectedRev == null)
            return err("VALIDATE", "\u7F3A\u5C11 expectedRev", 400, rid);
          if (Number(body.expectedRev) !== (m.rev || 1))
            return err("CONFLICT", "\u5C08\u6848\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406", 409, rid);
          const v = Number(body.version);
          if (!m.versions.some((x) => x.v === v))
            return err("VALIDATE", "\u7248\u672C\u4E0D\u5B58\u5728", 404, rid);
          const set = new Set(m.pinnedVersions || []);
          if (body.pinned) {
            if (!set.has(v) && set.size >= (m.retention || 3))
              return err("VALIDATE", "\u91D8\u9078\u7248\u672C\u6578\u5DF2\u9054\u4FDD\u7559\u4E0A\u9650\uFF0C\u8ACB\u5148\u63D0\u9AD8\u4FDD\u7559\u7248\u672C\u6578\u6216\u53D6\u6D88\u5176\u4ED6\u91D8\u9078", 400, rid);
            set.add(v);
          } else set.delete(v);
          m.pinnedVersions = [...set].sort((a, b) => a - b);
          m.rev = (m.rev || 1) + 1;
          m.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          await saveMeta(env, m);
          await audit(
            env,
            auth.principal.username,
            "project.pin-version",
            { id, version: v, pinned: !!body.pinned }
          );
          return json({ ok: true, pinnedVersions: m.pinnedVersions });
        }
        if (sub2 === "/rollback" && req.method === "POST") {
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
        if (sub2 === "/restore" && req.method === "POST") {
          if (auth.principal.token) return err("FORBIDDEN", "token \u4E0D\u53EF\u9084\u539F", 403, rid);
          const m = normalizeMeta(meta);
          m.deleted = false;
          m.rev = (m.rev || 0) + 1;
          m.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          await saveMeta(env, m);
          await audit(env, auth.principal.username, "project.restore", { id });
          return json({
            ok: true,
            project: publicMeta(m, appsOrigin(env)),
            hint: "\u5DF2\u5F9E\u56DE\u6536\u6876\u9084\u539F\uFF0C\u9023\u7D50\u91CD\u65B0\u751F\u6548"
          });
        }
        if (sub2 === "/copy" && req.method === "POST") {
          if (auth.principal.token) return err("FORBIDDEN", "token \u4E0D\u53EF\u8907\u88FD", 403, rid);
          const m = normalizeMeta(meta);
          const cur = m.versions.find((v) => v.v === m.currentVersion);
          const html = await env.APPS_KV.get(meta.versions ? blobKeyFor(id, cur) : `html:${id}`);
          if (!html) return err("STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528", 503, rid);
          const created = await publishVersion(
            env,
            auth.principal,
            {
              id: newAppId(),
              html,
              fileSize: new TextEncoder().encode(html).length,
              title: (m.title || "copy") + " (copy)",
              note: "copy of " + id
            }
          );
          await audit(env, auth.principal.username, "project.copy", { from: id, to: created.id });
          return json({ ok: true, project: publicMeta(created, appsOrigin(env)) });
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
        if (!meta || meta.deleted && sub !== "/restore") return err("VALIDATE", "\u5C08\u6848\u4E0D\u5B58\u5728", 404, rid);
        if (!canAccessProject(auth.principal, meta))
          return err("FORBIDDEN", "\u7121\u6B0A\u5099\u4EFD\u6B64\u5C08\u6848", 403, rid);
        const r = await createBackup(env, auth.principal, {
          projectId: meta.id,
          note: body.note,
          includeVersions: !!body.includeVersions
        });
        if (r.error) return err(r.error[0], r.error[1], r.error[2], rid);
        return json({
          ok: true,
          backup: r.backup,
          usedBytes: r.usedBytes,
          quotaBytes: r.quotaBytes,
          warnings: r.warnings || []
        });
      }
      const bk = path.match(/^\/api\/backups\/([A-Za-z0-9_-]{16,})(\/restore|\/download)?$/);
      if (bk) {
        const [, bid, sub2] = bk;
        const auth = await requireAuth(req, env, rid, { mutation: req.method !== "GET" });
        if (auth.response) return auth.response;
        try {
          if (!sub2 && req.method === "DELETE") {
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
          if (sub2 === "/download" && req.method === "GET") {
            const got = await readBackupPayload(env, auth.principal.username, bid);
            if (!got) return err("VALIDATE", "\u5099\u4EFD\u4E0D\u5B58\u5728", 404, rid);
            await audit(env, auth.principal.username, "backup.download", { id: bid });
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
          if (sub2 === "/restore" && req.method === "POST") {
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
          if (e.code === "QUOTA") return err("QUOTA", e.message, 413, rid);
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
        if (p.token && !(path === "/api/admin/auto-backup" && tokenScopeOk(p, "backups:trigger")))
          return err("FORBIDDEN", "API token \u4E0D\u53EF\u5B58\u53D6\u7BA1\u7406\u7AEF\u9EDE", 403, rid);
        if (path === "/api/admin/tokens" && req.method === "GET") {
          const tokens = [];
          let tokenNames = null;
          try {
            const idxRaw = await env.APPS_KV.get("apitokens:index");
            if (idxRaw) tokenNames = JSON.parse(idxRaw).map((h) => `apitoken:${h}`);
          } catch {
          }
          for (const name of tokenNames || await listAllKeys(env, "apitoken:")) {
            const raw = await env.APPS_KV.get(name);
            if (!raw) continue;
            let r;
            try {
              r = JSON.parse(raw);
            } catch {
              continue;
            }
            tokens.push({
              id: r.id,
              name: r.name,
              prefix: r.prefix,
              owner: r.owner,
              scopes: r.scopes,
              createdAt: r.createdAt,
              expiresAt: r.expiresAt,
              lastUsedAt: r.lastUsedAt,
              revoked: !!r.revoked
            });
          }
          return json({ ok: true, tokens });
        }
        if (path === "/api/admin/tokens" && req.method === "POST") {
          const body = await readJson(req);
          const owner = String(body.owner || p.username);
          if (!await getUser(env, owner))
            return err("VALIDATE", "owner \u5E33\u865F\u4E0D\u5B58\u5728", 400, rid);
          const scopes = (Array.isArray(body.scopes) ? body.scopes : []).filter((x) => TOKEN_SCOPES.includes(x));
          if (!scopes.length) return err("VALIDATE", "\u81F3\u5C11\u9078\u4E00\u500B scope", 400, rid);
          const days = body.expiresDays == null ? 90 : Number(body.expiresDays);
          if (!Number.isInteger(days) || days < 1 || days > 90)
            return err("VALIDATE", "token \u5230\u671F\u5929\u6578\u9808\u70BA 1\u201390\uFF08\u4E0D\u53EF\u6C38\u4E0D\u904E\u671F\uFF09", 400, rid);
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          const token = "hta_" + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
          const hash = await sha256Hex(token);
          const rec = {
            id: crypto.randomUUID(),
            name: String(body.name || "token").slice(0, 40),
            prefix: token.slice(0, 12),
            owner,
            scopes,
            createdAt: (/* @__PURE__ */ new Date()).toISOString(),
            createdBy: p.username,
            expiresAt: new Date(Date.now() + days * 864e5).toISOString(),
            lastUsedAt: null,
            revoked: false
          };
          await env.APPS_KV.put(`apitoken:${hash}`, JSON.stringify(rec));
          try {
            const idxRaw = await env.APPS_KV.get("apitokens:index");
            const idx = idxRaw ? JSON.parse(idxRaw) : [];
            idx.push(hash);
            await env.APPS_KV.put("apitokens:index", JSON.stringify(idx));
          } catch {
          }
          await audit(env, p.username, "token.create", { name: rec.name, owner, scopes });
          return json({ ok: true, token, record: { ...rec } });
        }
        const tokenDel = path.match(/^\/api\/admin\/tokens\/([A-Za-z0-9-]+)$/);
        if (tokenDel && req.method === "DELETE") {
          for (const name of await listAllKeys(env, "apitoken:")) {
            const raw = await env.APPS_KV.get(name);
            if (!raw) continue;
            let r;
            try {
              r = JSON.parse(raw);
            } catch {
              continue;
            }
            if (r.id === tokenDel[1]) {
              r.revoked = true;
              await env.APPS_KV.put(name, JSON.stringify(r));
              await audit(env, p.username, "token.revoke", { name: r.name });
              return json({ ok: true, revoked: r.id });
            }
          }
          return err("VALIDATE", "token \u4E0D\u5B58\u5728", 404, rid);
        }
        if (path === "/api/admin/notice" && req.method === "GET") {
          const raw = await env.APPS_KV.get("notice:config");
          return json({ ok: true, notice: raw ? JSON.parse(raw) : null });
        }
        if (path === "/api/admin/notice" && req.method === "PUT") {
          const body = await readJson(req);
          if (body.startsAt && isNaN(Date.parse(body.startsAt)))
            return err("VALIDATE", "\u751F\u6548\u6642\u9593\u683C\u5F0F\u4E0D\u7B26", 400, rid);
          const cfg = {
            enabled: !!body.enabled,
            title: String(body.title || "").slice(0, 80),
            body: String(body.body || "").slice(0, 2e3),
            startsAt: body.startsAt || null,
            version: (/* @__PURE__ */ new Date()).toISOString(),
            updatedBy: p.username
          };
          await env.APPS_KV.put("notice:config", JSON.stringify(cfg));
          await audit(env, p.username, "notice.update", { enabled: cfg.enabled, title: cfg.title });
          return json({ ok: true, notice: cfg });
        }
        if (path === "/api/admin/maintenance" && req.method === "GET") {
          const freshCfg = await getMaintenance(env, true);
          return json({
            ok: true,
            maintenance: freshCfg || { enabled: false },
            active: maintenanceActive(freshCfg)
          });
        }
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
        if (path === "/api/admin/system-backup/export" && req.method === "POST") {
          const body = await readJson(req);
          const meUser = await getUser(env, p.username);
          if (!meUser || !await verifyPassword(env, String(body.password || ""), meUser.pw))
            return err("AUTH", "\u5BC6\u78BC\u932F\u8AA4\uFF0C\u532F\u51FA\u5DF2\u53D6\u6D88", 401, rid);
          const ALLOW = [
            "meta:",
            "html:",
            "icon180:",
            "icon512:",
            "user:",
            "backup:",
            "backupmeta:",
            "backupindex:",
            "maintenance:config"
          ];
          const entries = {};
          for (const name of await listAllKeys(env, "")) {
            if (!ALLOW.some((pre) => name.startsWith(pre))) continue;
            const v = await env.APPS_KV.get(name, "arrayBuffer");
            if (!v) continue;
            const bytes = new Uint8Array(v);
            let text = null;
            try {
              text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
            } catch {
            }
            if (text != null && name.startsWith("user:")) {
              try {
                const u = JSON.parse(text);
                delete u.pw;
                u.mustChangePassword = true;
                text = JSON.stringify(u);
              } catch {
                continue;
              }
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
          const payload = JSON.stringify({
            exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
            version: VERSION,
            keyCount: Object.keys(entries).length,
            complete: true,
            passwordHashesExcluded: true,
            note: "user \u8A18\u9304\u4E0D\u542B\u5BC6\u78BC\u96DC\u6E4A\uFF0C\u9084\u539F\u5F8C\u9808\u91CD\u8A2D\u5BC6\u78BC",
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
        if (path === "/api/admin/dashboard" && req.method === "GET") {
          let raws = null;
          if (env.DB && env.READ_META_D1 === "on") {
            try {
              const { results } = await env.DB.prepare(
                "SELECT at,actor,action,detail_json FROM audit ORDER BY at DESC LIMIT 2000"
              ).all();
              raws = results.map((r) => JSON.stringify({
                at: r.at,
                actor: r.actor,
                action: r.action,
                detail: JSON.parse(r.detail_json || "{}")
              }));
            } catch {
              raws = null;
            }
          }
          if (!raws) {
            const names = (await listAllKeys(env, "audit:")).sort().reverse().slice(0, 2e3);
            raws = await Promise.all(names.map((n) => env.APPS_KV.get(n)));
          }
          const days = {};
          let errors = 0;
          for (const raw of raws) {
            if (!raw) continue;
            let e;
            try {
              e = JSON.parse(raw);
            } catch {
              continue;
            }
            const d = (e.at || "").slice(0, 10);
            if (!d) continue;
            days[d] = days[d] || { uploads: 0, logins: 0, errors: 0, actions: {} };
            if (/upload|publish|project\.create/.test(e.action)) days[d].uploads++;
            if (e.action === "login.success") days[d].logins++;
            if (/fail|error/.test(e.action)) {
              days[d].errors++;
              errors++;
            }
            days[d].actions[e.action] = (days[d].actions[e.action] || 0) + 1;
          }
          const usernames = await listUsernames(env);
          const users = await Promise.all(usernames.map((n) => getUser(env, n)));
          let noticeCfg = null;
          try {
            noticeCfg = JSON.parse(await env.APPS_KV.get("notice:config") || "null");
          } catch {
          }
          const noticeRead = noticeCfg ? users.filter((u) => u && u.noticeSeenVersion === noticeCfg.version).length : 0;
          const actors = /* @__PURE__ */ new Set(), loginFail = {}, tokenActions = {}, byAction = {};
          let publishes = 0, rollbacks = 0, requests = 0;
          for (const raw of raws) {
            if (!raw) continue;
            let e;
            try {
              e = JSON.parse(raw);
            } catch {
              continue;
            }
            requests++;
            byAction[e.action] = (byAction[e.action] || 0) + 1;
            if (e.action === "login.success") actors.add(e.actor);
            if (e.action === "login.fail") loginFail[e.actor] = (loginFail[e.actor] || 0) + 1;
            if (String(e.actor).startsWith("token:")) tokenActions[e.action] = (tokenActions[e.action] || 0) + 1;
            if (/publish|project\.create|project\.update/.test(e.action)) publishes++;
            if (e.action === "project.rollback") rollbacks++;
          }
          const sysBackup = await env.APPS_KV.get("systembackup:last");
          return json({
            ok: true,
            days,
            errors,
            userCount: users.filter(Boolean).length,
            modules: {
              health: { workers: "upload+apps \u904B\u4F5C\u4E2D", kv: "\u4F7F\u7528\u4E2D", r2: "\u672A\u555F\u7528", d1: "\u4F7F\u7528\u4E2D" },
              api: {
                requests,
                errors,
                errorRate: requests ? +(errors / requests * 100).toFixed(2) : 0,
                latency: "\u7121\u4F3A\u670D\u5668\u7AEF\u91CF\u6E2C\uFF08\u9700 Workers Analytics\uFF0C\u6A19\u793A\u7F3A\u8CC7\u6599\uFF09"
              },
              usage: { dauApprox: actors.size, note: "\u4EE5 audit \u767B\u5165\u6210\u529F actor \u8FD1\u4F3C" },
              agent: { tokenActions, publishes },
              versions: { publishes, rollbacks, failures: errors },
              security: { loginFail },
              backup: { last: sysBackup ? JSON.parse(sysBackup) : null },
              byAction
            },
            notice: noticeCfg ? {
              enabled: !!noticeCfg.enabled,
              read: noticeRead,
              total: users.filter(Boolean).length
            } : null,
            stats: await storageStats(env)
          });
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
            await saveUser(env, u);
            changed++;
          }
          clearPrincipalCache();
          await audit(env, p.username, "user.batch", { action: body.action, changed });
          return json({ ok: true, changed });
        }
        if (path === "/api/admin/reconcile" && req.method === "GET") {
          const out = { kv: {}, d1: {}, drift: [] };
          try {
            out.kv.meta = (await listAllKeys(env, "meta:")).length;
          } catch {
            out.kv.meta = null;
          }
          try {
            out.kv.audit = (await listAllKeys(env, "audit:")).length;
          } catch {
            out.kv.audit = null;
          }
          if (env.DB) {
            for (const t of ["projects", "users", "audit"]) {
              try {
                const r = await env.DB.prepare(`SELECT COUNT(*) c FROM ${t}`).first();
                out.d1[t] = r ? r.c : null;
              } catch {
                out.d1[t] = null;
              }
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
          return json({ ok: true, note: "\u81EA\u52D5\u5099\u4EFD\u89F8\u767C\u5DF2\u8A18\u9304\uFF1B\u6392\u7A0B\u7531\u5916\u90E8 cron \u547C\u53EB\u6B64\u7AEF\u9EDE" });
        }
        if (path === "/api/admin/stats" && req.method === "GET")
          return json({ ok: true, stats: await storageStats(env) });
        if (path === "/api/admin/audit" && req.method === "GET") {
          let raws = null;
          if (env.DB && env.READ_META_D1 === "on") {
            try {
              const { results } = await env.DB.prepare(
                "SELECT at,actor,action,detail_json FROM audit ORDER BY at DESC LIMIT 50"
              ).all();
              raws = results.map((r) => JSON.stringify({
                at: r.at,
                actor: r.actor,
                action: r.action,
                detail: JSON.parse(r.detail_json || "{}")
              }));
            } catch {
              raws = null;
            }
          }
          if (!raws) {
            const names = (await listAllKeys(env, "audit:")).sort().reverse().slice(0, 50);
            raws = await Promise.all(names.map((n) => env.APPS_KV.get(n)));
          }
          const events = [];
          for (const raw of raws) {
            if (!raw) continue;
            try {
              events.push(JSON.parse(raw));
            } catch {
            }
          }
          return json({ ok: true, events });
        }
        if (path === "/api/admin/audit/export" && req.method === "GET") {
          const q = new URL(req.url).searchParams;
          const format = q.get("format") === "csv" ? "csv" : "json";
          const daysRaw = Number(q.get("days"));
          const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(90, Math.max(1, Math.floor(daysRaw))) : 90;
          const actionFilter = (q.get("action") || "").slice(0, 60);
          const since = Date.now() - days * 864e5;
          const names = (await listAllKeys(env, "audit:")).sort().reverse();
          const events = [];
          let skipped = 0;
          for (const n of names) {
            const raw = await env.APPS_KV.get(n);
            if (!raw) {
              skipped++;
              continue;
            }
            let e;
            try {
              e = JSON.parse(raw);
            } catch {
              skipped++;
              continue;
            }
            if (!e || typeof e !== "object" || isNaN(Date.parse(e.at))) {
              skipped++;
              continue;
            }
            if (Date.parse(e.at) < since) continue;
            if (actionFilter && !(e.action || "").includes(actionFilter)) continue;
            events.push({ at: e.at, actor: e.actor, action: e.action, detail: e.detail || {} });
          }
          await audit(
            env,
            p.username,
            "audit.export",
            { format, days, count: events.length, skipped }
          );
          const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
          if (format === "csv") {
            const esc = (v) => {
              let t = String(v ?? "");
              if (/^[=+\-@]/.test(t)) t = "'" + t;
              return '"' + t.replaceAll('"', '""') + '"';
            };
            const rows = [["at", "actor", "action", "detail"].join(",")];
            for (const e of events) rows.push([
              e.at,
              e.actor,
              e.action,
              JSON.stringify(e.detail || {})
            ].map(esc).join(","));
            return new Response(rows.join("\n"), { headers: {
              "content-type": "text/csv; charset=utf-8",
              "content-disposition": `attachment; filename="audit-${stamp}.csv"`,
              "cache-control": "no-store",
              "x-content-type-options": "nosniff"
            } });
          }
          return new Response(JSON.stringify({
            exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
            days,
            count: events.length,
            skipped,
            events
          }, null, 2), { headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="audit-${stamp}.json"`,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff"
          } });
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
            let transferred = 0;
            for (const name of await listAllKeys(env, "meta:")) {
              const raw = await env.APPS_KV.get(name);
              if (!raw) continue;
              let m;
              try {
                m = JSON.parse(raw);
              } catch {
                continue;
              }
              if (m.owner === target.username && !m.deleted) {
                m.owner = p.username;
                m.rev = (m.rev || 1) + 1;
                await saveMeta(env, m);
                transferred++;
              }
            }
            await removeUser(env, target.username);
            await audit(
              env,
              p.username,
              "account.delete",
              { username: target.username, transferredProjects: transferred }
            );
            return json({ ok: true, deleted: target.username, transferredProjects: transferred });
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
          if (body.password || disabling || demoting)
            target.sessionVersion = (target.sessionVersion || 1) + 1;
          clearPrincipalCache();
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
      return err("STORE", "\u4F3A\u670D\u5668\u932F\u8AA4\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 500, rid);
    }
  }
};
export {
  upload_default as default
};
