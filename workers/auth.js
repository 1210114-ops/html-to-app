// Account system: PBKDF2+pepper passwords, revocable KV sessions, rate limiting,
// role/owner authorization, CSRF checks, audit log. Upload origin only.
import { json, err, sha256Hex, listAllKeys } from "./shared.js";

export const SESSION_COOKIE = "__Host-session";
const PBKDF2_ITERATIONS = 100000;
const SESSION_TTL = 7 * 24 * 3600;
const ADMIN_SESSION_TTL = 24 * 3600;
const AUDIT_TTL = 90 * 24 * 3600;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

const enc = new TextEncoder();
export const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function randomToken(bytes = 32) {
  return b64(crypto.getRandomValues(new Uint8Array(bytes)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
export function constantTimeEqual(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i % x.length] || 0) ^ (y[i % y.length] || 0);
  return diff === 0;
}

async function pbkdf2(password, saltBytes, iterations, pepper) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(`${pepper}\0${password}`), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(env, password) {
  if (!env.PASSWORD_PEPPER) throw new Error("PASSWORD_PEPPER 未設定");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS, env.PASSWORD_PEPPER);
  return { algo: "PBKDF2-SHA256", iterations: PBKDF2_ITERATIONS, salt: b64(salt), hash: b64(hash) };
}

export const needsRehash = (stored) => !stored || (stored.iterations || 0) < PBKDF2_ITERATIONS;
export async function verifyPassword(env, password, stored) {
  if (!env.PASSWORD_PEPPER || !stored) {
    // Dummy work to keep timing similar for unknown users / missing config.
    await pbkdf2(password || "", new Uint8Array(16), PBKDF2_ITERATIONS, env.PASSWORD_PEPPER || "x");
    return false;
  }
  const hash = await pbkdf2(password, unb64(stored.salt), stored.iterations, env.PASSWORD_PEPPER);
  return constantTimeEqual(b64(hash), stored.hash);
}

export const validUsername = (u) => /^[A-Za-z0-9_.-]{2,32}$/.test(u || "");
export const validPassword = (p) => typeof p === "string" && p.length >= 10 && p.length <= 256;

export async function getUser(env, username) {
  const raw = await env.APPS_KV.get(`user:${username}`);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; } // corrupt record: treat as absent
}
// Usernames come from a paginated prefix scan, not a read-modify-write index
// key (which lost entries under concurrency). Legacy users:index is ignored.
export async function listUsernames(env) {
  if (env.DB && env.READ_META_D1 === "on") {
    try {
      const { results } = await env.DB.prepare("SELECT username FROM users").all();
      if (results.length) return results.map((r) => r.username).sort();
    } catch {}
  }
  const names = await listAllKeys(env, "user:");
  return names.map((k) => k.slice(5)).filter(Boolean).sort();
}
export async function saveUser(env, user) {
  await env.APPS_KV.put(`user:${user.username}`, JSON.stringify(user));
  if (env.DB) { // D1 shadow dual-write (migration phase; KV remains source of truth)
    const { pw, ...safe } = user;
    try { await env.DB.prepare("INSERT OR REPLACE INTO users VALUES (?,?,?,?,?)")
      .bind(user.username, user.role, user.disabled ? 1 : 0, user.lastLoginAt || null,
        JSON.stringify(safe)).run(); } catch {}
  }
}
export async function removeUser(env, username) {
  await env.APPS_KV.delete(`user:${username}`);
}
export const publicUser = (u) => ({
  username: u.username, role: u.role, disabled: !!u.disabled,
  mustChangePassword: !!u.mustChangePassword,
  createdAt: u.createdAt, createdBy: u.createdBy, lastLoginAt: u.lastLoginAt || null,
  backupQuotaBytes: u.backupQuotaBytes ?? null,
});

// Audit must never break the operation it records: a KV write failure here
// previously turned successful publishes into 500s (and duplicate retries).
export async function audit(env, actor, action, detail = {}) {
  try {
    const key = `audit:${new Date().toISOString()}:${randomToken(6)}`;
    await env.APPS_KV.put(key, JSON.stringify({
      at: new Date().toISOString(), actor, action, detail,
    }), { expirationTtl: AUDIT_TTL });
    if (env.DB) await env.DB.prepare("INSERT INTO audit(at,actor,action,detail) VALUES (?,?,?,?)")
      .bind(new Date().toISOString(), actor, action, JSON.stringify(detail)).run();
  } catch {}
}

function cookieValue(req, name) {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}

export async function createSession(env, user) {
  const token = randomToken(32);
  const ttl = user.role === "admin" ? ADMIN_SESSION_TTL : SESSION_TTL;
  const session = {
    username: user.username, role: user.role, sessionVersion: user.sessionVersion || 1,
    createdAt: new Date().toISOString(), expiresAt: Date.now() + ttl * 1000,
  };
  await env.APPS_KV.put(`session:${await sha256Hex(token)}`, JSON.stringify(session),
    { expirationTtl: ttl });
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ttl}`;
}

export async function destroySession(req, env) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (token) await env.APPS_KV.delete(`session:${await sha256Hex(token)}`);
}
export const clearCookies = () => [
  `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
];

// Resolve the authenticated principal: account session first, legacy cookie second.
export async function tokenPrincipal(req, env) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer hta_")) return null;
  const token = auth.slice(7).trim();
  const raw = await env.APPS_KV.get(`apitoken:${await sha256Hex(token)}`);
  if (!raw) return null;
  let rec; try { rec = JSON.parse(raw); } catch { return null; }
  if (rec.revoked) return null;
  if (rec.expiresAt && Date.now() > Date.parse(rec.expiresAt)) return null;
  const user = await getUser(env, rec.owner);
  if (!user || user.disabled) return null;
  // Throttled lastUsedAt update (hourly).
  if (!rec.lastUsedAt || Date.now() - Date.parse(rec.lastUsedAt) > 3600000) {
    rec.lastUsedAt = new Date().toISOString();
    await env.APPS_KV.put(`apitoken:${await sha256Hex(token)}`, JSON.stringify(rec));
  }
  // Token never inherits admin: role is always "user" semantics and project
  // access is owner-equality only (see canAccessProject).
  return { username: rec.owner, role: "user", legacy: false,
    mustChangePassword: false,
    token: { id: rec.id, name: rec.name, scopes: rec.scopes || [] } };
}

const principalCache = new Map();
export function clearPrincipalCache() { principalCache.clear(); } // isolate-local, 10s; revocation delay <=10s
export async function principal(req, env) {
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
      let session; try { session = JSON.parse(raw); } catch { return null; }
      if (session.expiresAt > Date.now()) {
        const user = await getUser(env, session.username);
        if (user && !user.disabled && (user.sessionVersion || 1) === session.sessionVersion) {
          const p = { username: user.username, role: user.role, legacy: false,
                   mustChangePassword: !!user.mustChangePassword };
          if (principalCache.size > 200) principalCache.clear();
          principalCache.set(token, { p, exp: Date.now() + 10000 });
          return p;
        }
      }
    }
  }
  return null;
}

// CSRF: mutations require a custom header (forces CORS preflight cross-origin)
// and, when Origin is present, it must match the host.
export function csrfOk(req) {
  if (req.headers.get("x-requested-with") !== "fetch") return false;
  const origin = req.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== new URL(req.url).host) return false; }
    catch { return false; }
  }
  return true;
}

// Returns { principal } or { response } (ready-to-return error).
export async function requireAuth(req, env, rid, { role = null, mutation = false } = {}) {
  const isBearer = (req.headers.get("authorization") || "").startsWith("Bearer ");
  if (mutation && !isBearer && !csrfOk(req))
    return { response: err("CSRF", "缺少安全標頭或來源不符", 403, rid) };
  const p = await principal(req, env);
  if (!p) {
    if (isBearer) { // Bearer failure rate limit: 20 failures / 15 min per IP
      try {
        const ip = req.headers.get("cf-connecting-ip") || "unknown";
        const key = `bearerfail:${ip}`;
        const cur = Number(await env.APPS_KV.get(key)) || 0;
        if (cur >= 20) return { response: err("RATE", "嘗試次數過多，請稍後再試", 429, rid) };
        await env.APPS_KV.put(key, String(cur + 1), { expirationTtl: 900 });
      } catch {}
    }
    return { response: err("AUTH", "未登入或登入已失效", 401, rid) };
  }
  if (p.mustChangePassword) {
    const path = new URL(req.url).pathname;
    if (!["/api/me", "/api/change-password", "/api/logout"].includes(path))
      return { response: err("FORBIDDEN", "首次登入請先變更密碼", 403, rid) };
  }
  if (role === "admin" && p.role !== "admin")
    return { response: err("FORBIDDEN", "需要管理員權限", 403, rid) };
  return { principal: p };
}

export const canAccessProject = (p, meta) =>
  p.token ? (meta.owner && meta.owner === p.username)
          : (p.role === "admin" || (meta.owner && meta.owner === p.username));

// --- Login rate limiting -------------------------------------------------
// Only trust Cloudflare's connecting-IP header; x-forwarded-for is spoofable
// on any non-CF path and must not reset the limiter.
const clientIp = (req) => req.headers.get("cf-connecting-ip") || "unknown";
const rateKeys = (req, username) =>
  [`ratelimit:${clientIp(req)}:${username}`, `ratelimit:acct:${username}`];

export async function rateLimitState(req, env, username) {
  // Both per-IP+account and account-level counters: distributed-IP guessing
  // still trips the account lock.
  let retryAfterMs = 0;
  for (const key of rateKeys(req, username)) {
    const raw = await env.APPS_KV.get(key);
    if (!raw) continue;
    let rec; try { rec = JSON.parse(raw); } catch { continue; }
    if (rec.lockedUntil > Date.now())
      retryAfterMs = Math.max(retryAfterMs, rec.lockedUntil - Date.now());
  }
  return { locked: retryAfterMs > 0, retryAfterMs };
}
export async function recordLoginFailure(req, env, username) {
  for (const key of rateKeys(req, username)) {
    const raw = await env.APPS_KV.get(key);
    let rec = { count: 0, lockedUntil: 0 };
    if (raw) { try { rec = JSON.parse(raw); } catch {} }
    rec.count += 1;
    if (rec.count >= MAX_FAILS) {
      rec.lockedUntil = Date.now() + LOCK_MS * Math.min(8, 2 ** (rec.count - MAX_FAILS));
    }
    await env.APPS_KV.put(key, JSON.stringify(rec), { expirationTtl: 3600 });
  }
}
export async function clearLoginFailures(req, env, username) {
  for (const key of rateKeys(req, username)) await env.APPS_KV.delete(key);
}

export { json, err };
