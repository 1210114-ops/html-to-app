// workers/shared.js
var MAX_BYTES = 10 * 1024 * 1024;
var MAX_ICON_BYTES = 512 * 1024;
var INJECT_VERSION = 2;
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
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function injectMeta(html, { id, title }) {
  html = html.replace(/<link[^>]+rel\s*=\s*["'][^"']*(apple-touch-icon|manifest)[^"']*["'][^>]*>/gi, "");
  const hasViewport = /<meta[^>]+name\s*=\s*["']viewport["']/i.test(html);
  const tags = [
    ...hasViewport ? [] : [`<meta name="viewport" content="width=device-width, initial-scale=1">`],
    `<meta name="apple-mobile-web-app-capable" content="yes">`,
    `<meta name="mobile-web-app-capable" content="yes">`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtml(title)}">`,
    `<link rel="apple-touch-icon" href="/a/${id}/icon.png">`,
    `<link rel="manifest" href="/a/${id}/manifest.json">`
  ].join("\n");
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, `${tags}
</head>`);
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (h) => `${h}
${tags}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (h) => `${h}
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${escapeHtml(title)}</title>
${tags}
</head>`);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${escapeHtml(title)}</title>
${tags}
</head><body>
${html}
</body></html>`;
}
function manifestFor(id, title, hasIcon = false) {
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
      ...hasIcon ? [{ src: `/a/${id}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" }] : []
    ]
  };
}

// workers/auth.js
var SESSION_TTL = 7 * 24 * 3600;
var ADMIN_SESSION_TTL = 24 * 3600;
var AUDIT_TTL = 90 * 24 * 3600;
var LOCK_MS = 15 * 60 * 1e3;
var enc = new TextEncoder();

// workers/projects.js
var MAX_USER_BYTES = 200 * 1024 * 1024;
var blobKeyFor = (id, version) => version && version.blob || `html:${id}:v${version ? version.v : 1}`;
var iconKeyFor = (kind, id, version) => version && (kind === "icon180" ? version.iconKey180 : version.iconKey512) || `${kind}:${id}:v${version ? version.iconVersion : 1}`;

// workers/icon.js
var ICON_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAIAAACyr5FlAAABRklEQVR42u3SsREAAAQAMYxteRbQ6pIR/j6jJ+BSEmAOzIE5MAfmwByYA3NgDswB5sAcmANzYA7MgTkwB+bAHGAOzIE5MAfmwByYA3NgDswB5sAcmANzYA7MgTkwB+bAHJgDzIE5MAfmwByYA3NgDsyBOcAcmANzYA7MgTkwB+bAHJgDzIE5MAfmwByYA3NgDsyBOTAHmANzYA7MgTkwB+bAHJgDc4A5MAfmwByYA3NgDsyBOTAHmANzYA7MgTkwB+bAHJgDc2AOMAfmwByYA3NgDsyBOTAH5gBzYA7MgTkwB+bAHJgDc2AOMAfmwByYA3NgDsyBOTAH5sAcYA7MgTkwB+bAHJgDc2AOzAHmwByYA3NgDsyBOTAH5sAcYA7MgTkwB+bAHJgDc2AOzIE5wByYA3NgDsyBOTAH5sAcmAPMgTkwB18WTpoC4VwYOFMAAAAASUVORK5CYII=";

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
function maintenanceActive(cfg, now = Date.now()) {
  if (!cfg || !cfg.enabled) return false;
  if (cfg.startsAt && now < Date.parse(cfg.startsAt)) return false;
  if (cfg.endsAt && now > Date.parse(cfg.endsAt)) return false;
  return true;
}
function retryAfterSeconds(cfg, now = Date.now()) {
  if (cfg && cfg.endsAt) {
    const s = Math.ceil((Date.parse(cfg.endsAt) - now) / 1e3);
    if (s > 0) return Math.min(s, 3600);
  }
  return 300;
}

// workers/apps.js
var esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function maintenancePage(cfg) {
  const msg = esc(cfg.message || "\u7CFB\u7D71\u7DAD\u8B77\u4E2D\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66");
  const ends = cfg.endsAt ? `<p class="muted">\u9810\u8A08\u6062\u5FA9\uFF1A${esc(new Date(cfg.endsAt).toLocaleString("zh-TW", { hour12: false }))}</p>` : "";
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070A12"><title>\u7CFB\u7D71\u7DAD\u8B77\u4E2D</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:-apple-system,"PingFang TC",sans-serif;
background:radial-gradient(60% 50% at 20% 10%,rgba(76,141,255,.35),transparent),radial-gradient(50% 40% at 85% 90%,rgba(150,90,255,.3),transparent),#070A12;color:#E8EDF7;padding:24px}
.card{max-width:420px;width:100%;text-align:center;padding:36px 28px;border-radius:28px;background:rgba(255,255,255,.08);
border:1px solid rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 24px 60px rgba(0,0,0,.45);
-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%)}
.gear{font-size:54px;color:#FFB340}.muted{color:#8B96AD;font-size:14px}h1{font-size:22px}</style></head>
<body><div class="card"><div class="gear">\u2699\uFE0F</div><h1>\u7CFB\u7D71\u7DAD\u8B77\u4E2D</h1><p>${msg}</p>${ends}
<p class="muted">\u6B64\u9801\u6703\u81EA\u52D5\u91CD\u8A66\u2026</p></div>
<script>setTimeout(()=>location.reload(),30000)<\/script></body></html>`;
}
var PROBE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>\u63A2\u91DD\u9801</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="\u63A2\u91DD\u9801">
<link rel="apple-touch-icon" href="/probe/icon.png">
<link rel="manifest" href="/probe/manifest.json">
<style>:root{--sat:env(safe-area-inset-top)}body{font-family:-apple-system,sans-serif;margin:0;padding:24px;background:#111;color:#eee;line-height:1.8}
button{font-size:17px;padding:12px 20px;border-radius:10px;border:none;background:#0a84ff;color:#fff}</style></head>
<body><h2>Standalone \u63A2\u91DD\u9801</h2><div id="info"></div>
<button id="tap">\u9EDE\u6211\u8A08\u6578</button> <span id="count"></span>
<script>
const n=Number(localStorage.getItem('probe_count')||0);
document.getElementById('count').textContent=n;
document.getElementById('tap').onclick=()=>{const v=Number(localStorage.getItem('probe_count')||0)+1;
localStorage.setItem('probe_count',v);document.getElementById('count').textContent=v;};
document.getElementById('info').innerHTML=
 'standalone (navigator): '+navigator.standalone+'<br>'+
 'display-mode standalone: '+matchMedia('(display-mode: standalone)').matches+'<br>'+
 'viewport: '+innerWidth+'x'+innerHeight+'<br>'+
 'safe-area top: '+getComputedStyle(document.body).getPropertyValue('--sat')+'<br>'+
 'online: '+navigator.onLine+'<br>UA: '+navigator.userAgent;
<\/script></body></html>`;
var ICON_HEADERS = {
  "content-type": "image/png",
  "cache-control": "no-cache",
  "x-content-type-options": "nosniff",
  "content-security-policy": "sandbox"
};
function iconResponse() {
  const bytes = Uint8Array.from(atob(ICON_PNG_B64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: ICON_HEADERS });
}
var pendingOpens = /* @__PURE__ */ new Map();
var lastFlush = Date.now();
async function flushOpens(env) {
  if (!pendingOpens.size) return;
  const batch = [...pendingOpens.entries()];
  pendingOpens.clear();
  lastFlush = Date.now();
  for (const [id, n] of batch) {
    try {
      const raw = await env.APPS_KV.get(`stats:${id}`);
      let cur = { opens: 0, lastOpenAt: null };
      if (raw) {
        try {
          cur = JSON.parse(raw);
        } catch {
        }
      }
      cur.opens = (cur.opens || 0) + n;
      cur.lastOpenAt = (/* @__PURE__ */ new Date()).toISOString();
      await env.APPS_KV.put(`stats:${id}`, JSON.stringify(cur));
    } catch {
      pendingOpens.set(id, (pendingOpens.get(id) || 0) + n);
    }
  }
}
function countOpen(env, ctx, id) {
  pendingOpens.set(id, (pendingOpens.get(id) || 0) + 1);
  const total = [...pendingOpens.values()].reduce((a, b) => a + b, 0);
  if ((total >= 20 || Date.now() - lastFlush > 6e4) && ctx && ctx.waitUntil)
    ctx.waitUntil(flushOpens(env));
}
var apps_default = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const rid = newRequestId();
    if (req.method !== "GET" && req.method !== "HEAD")
      return err("VALIDATE", "\u6B64\u670D\u52D9\u552F\u8B80", 405, rid);
    try {
      if (url.pathname === "/healthz") return json({ ok: true, service: "apps", time: (/* @__PURE__ */ new Date()).toISOString() });
      const maintCfg = await getMaintenance(env);
      if (maintenanceActive(maintCfg) && maintCfg.contentMaintenance)
        return new Response(maintenancePage(maintCfg), { status: 503, headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "retry-after": String(retryAfterSeconds(maintCfg)),
          "x-content-type-options": "nosniff"
        } });
      if (url.pathname === "/probe")
        return new Response(PROBE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/probe/manifest.json")
        return json({
          name: "\u63A2\u91DD\u9801",
          short_name: "\u63A2\u91DD\u9801",
          start_url: "/probe",
          scope: "/probe",
          display: "standalone",
          background_color: "#111111",
          theme_color: "#111111",
          icons: [{ src: "/probe/icon.png", sizes: "180x180", type: "image/png" }]
        });
      if (url.pathname === "/probe/icon.png") return iconResponse();
      const m = url.pathname.match(/^\/a\/([A-Za-z0-9_-]{3,})(\/manifest\.json|\/icon\.png|\/icon-512\.png)?$/);
      if (!m) return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
      let [, id, sub] = m;
      if (id.length < 16) {
        const target = await env.APPS_KV.get(`slug:${id.toLowerCase()}`);
        if (!target) return err("VALIDATE", "\u9023\u7D50\u4E0D\u5B58\u5728", 404, rid);
        id = target;
      }
      const metaRaw = await env.APPS_KV.get(`meta:${id}`);
      if (!metaRaw) return err("VALIDATE", "\u9023\u7D50\u4E0D\u5B58\u5728", 404, rid);
      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch {
        return err("STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 503, rid);
      }
      if (meta.expiresAt && Date.now() > Date.parse(meta.expiresAt))
        return err("VALIDATE", "\u9023\u7D50\u5DF2\u5230\u671F", 410, rid);
      if (meta.deleted) return err("VALIDATE", "\u9023\u7D50\u5DF2\u522A\u9664", 410, rid);
      if (meta.disabled) return err("VALIDATE", "\u9023\u7D50\u5DF2\u505C\u7528", 410, rid);
      const cur = meta.versions ? meta.versions.find((v) => v.v === meta.currentVersion) : null;
      const hasIcon = cur ? !!cur.iconSha : !!meta.icon;
      if (sub === "/manifest.json") return json(manifestFor(id, meta.title, hasIcon));
      if (sub === "/icon.png" || sub === "/icon-512.png") {
        if (hasIcon) {
          const kind = sub === "/icon.png" ? "icon180" : "icon512";
          const key = cur && cur.iconVersion ? iconKeyFor(kind, id, cur) : `${kind}:${id}`;
          const buf = await env.APPS_KV.get(key, { type: "arrayBuffer", cacheTtl: 86400 });
          if (!buf) return err("STORE", "\u5716\u6A19\u66AB\u6642\u4E0D\u53EF\u7528\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 503, rid);
          const etag2 = `"icon-${(cur && cur.iconSha || meta.iconSha || "").slice(0, 16)}${sub === "/icon.png" ? "" : "-512"}"`;
          if (req.headers.get("if-none-match") === etag2)
            return new Response(null, { status: 304, headers: { etag: etag2, "cache-control": "no-cache" } });
          return new Response(buf, { headers: { ...ICON_HEADERS, etag: etag2 } });
        }
        if (sub === "/icon-512.png") return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
        return iconResponse();
      }
      const etag = `"${(cur && cur.sha256 || meta.sha256 || "").slice(0, 16)}-v${meta.currentVersion || 1}-i${INJECT_VERSION}"`;
      if (req.headers.get("if-none-match") === etag)
        return new Response(null, { status: 304, headers: { etag, "cache-control": "no-cache" } });
      if (req.method === "GET") countOpen(env, ctx, id);
      const titleHash = (await sha256Hex(String(meta.title || ""))).slice(0, 12);
      const cacheKey = new Request(
        `https://cache.internal/a/${id}/${meta.currentVersion || 1}/${(cur && cur.sha256 || meta.sha256 || "").slice(0, 16)}/${titleHash}/i${INJECT_VERSION}`
      );
      const cache2 = typeof caches !== "undefined" ? caches.default : null;
      if (cache2 && req.method === "GET") {
        const hit = await cache2.match(cacheKey).catch(() => null);
        if (hit) {
          const headers = new Headers(hit.headers);
          headers.set("cache-control", "no-cache");
          return new Response(hit.body, { status: hit.status, headers });
        }
      }
      const html = await env.APPS_KV.get(meta.versions ? blobKeyFor(id, cur) : `html:${id}`, { cacheTtl: 86400 });
      if (!html) return err("STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 503, rid);
      const res = new Response(injectMeta(html, { id, title: meta.title }), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
          etag,
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer"
        }
      });
      if (cache2 && req.method === "GET" && ctx && ctx.waitUntil) {
        const toCache = res.clone();
        toCache.headers.set("cache-control", "public, max-age=86400");
        ctx.waitUntil(cache2.put(cacheKey, toCache).catch(() => {
        }));
      }
      return res;
    } catch (e) {
      return err("STORE", "\u4F3A\u670D\u5668\u932F\u8AA4\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 500, rid);
    }
  }
};
export {
  apps_default as default
};
