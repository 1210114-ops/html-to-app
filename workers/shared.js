export const VERSION = "2.4.0.1";
// Shared helpers for upload + apps workers.
export const MAX_BYTES = 10 * 1024 * 1024; // KV value cap is 25MiB; 10MB leaves headroom
export const MAX_ICON_BYTES = 512 * 1024;
export const INJECT_VERSION = 2; // bump when injectMeta output changes (cache key)

// Paginated KV key listing (cursor); never silently truncates at 1000.
export async function listAllKeys(env, prefix = "") {
  const names = [];
  let cursor;
  for (;;) {
    const page = await env.APPS_KV.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const k of page.keys) names.push(k.name);
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return names;
}

// HTML sniffing: full documents and bare fragments are both accepted
// (injectMeta wraps fragments). Binary content (NUL bytes) is rejected
// separately by callers with a clearer message.
export function looksLikeHtml(html) {
  if (typeof html !== "string" || !html.trim()) return false;
  if (html.includes("\0")) return false;
  return /<(!doctype|html|head|body)[\s>]/i.test(html)
    || /<\/?[a-zA-Z][a-zA-Z0-9-]*(\s[^>]*)?\/?>/.test(html);
}

// Shared title/note normalization for publish + upload paths.
export const normalizeTitle = (t) =>
  typeof t === "string" && t.trim() ? t.trim().slice(0, 120) : null;
export const normalizeNote = (n) =>
  typeof n === "string" ? n.trim().slice(0, 500) : "";

// Validate a PNG icon without decoding: magic bytes + IHDR dimensions.
export function validatePngIcon(bytes, size) {
  if (!bytes || bytes.length < 24) return false;
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) if (bytes[i] !== magic[i]) return false;
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== "IHDR") return false;
  const w = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
  const h = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
  return w === size && h === size;
}

export async function sha256BytesHex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

export function err(code, message, status, requestId) {
  return json({ ok: false, error: { code, message, request_id: requestId } }, status);
}

export function newRequestId() {
  return crypto.randomUUID().slice(0, 8);
}

export function newAppId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16)); // 128-bit
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function extractTitle(html, fallback) {
  const m = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const t = m ? m[1].trim().replace(/\s+/g, " ") : "";
  return t || fallback || "Web App";
}

// Detect references to local relative files that a single-file upload cannot include.
export function relativeRefWarnings(html) {
  const warnings = [];
  const re = /(?:src|href)\s*=\s*["'](?!https?:|data:|blob:|#|\/\/|\/)([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) && warnings.length < 10) warnings.push(m[1]);
  return warnings;
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Inject PWA meta into uploaded HTML without altering its own content otherwise.
export function injectMeta(html, { id, title }) {
  // Hosted icon/manifest must win: drop the file's own declarations.
  html = html.replace(/<link[^>]+rel\s*=\s*["'][^"']*(apple-touch-icon|manifest)[^"']*["'][^>]*>/gi, "");
  const hasViewport = /<meta[^>]+name\s*=\s*["']viewport["']/i.test(html);
  const tags = [
    ...(hasViewport ? [] : [`<meta name="viewport" content="width=device-width, initial-scale=1">`]),
    `<meta name="apple-mobile-web-app-capable" content="yes">`,
    `<meta name="mobile-web-app-capable" content="yes">`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtml(title)}">`,
    `<link rel="apple-touch-icon" href="/a/${id}/icon.png">`,
    `<link rel="manifest" href="/a/${id}/manifest.json">`,
  ].join("\n");
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, `${tags}\n</head>`);
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (h) => `${h}\n${tags}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (h) => `${h}\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${escapeHtml(title)}</title>\n${tags}\n</head>`);
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${escapeHtml(title)}</title>\n${tags}\n</head><body>\n${html}\n</body></html>`;
}

export function manifestFor(id, title, hasIcon = false) {
  title = String(title ?? "Web App");
  return {
    name: title,
    short_name: title.slice(0, 12),
    start_url: `/a/${id}`,
    scope: `/a/${id}`,
    display: "standalone",
    background_color: "#111111",
    theme_color: "#111111",
    icons: [
      { src: `/a/${id}/icon.png`, sizes: "180x180", type: "image/png", purpose: "any" },
      ...(hasIcon ? [{ src: `/a/${id}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" }] : []),
    ],
  };
}
