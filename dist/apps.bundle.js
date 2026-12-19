// workers/shared.js
var MAX_BYTES = 2 * 1024 * 1024;
var MAX_ICON_BYTES = 512 * 1024;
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
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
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

// workers/icon.js
var ICON_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAIAAACyr5FlAAABRklEQVR42u3SsREAAAQAMYxteRbQ6pIR/j6jJ+BSEmAOzIE5MAfmwByYA3NgDswB5sAcmANzYA7MgTkwB+bAHGAOzIE5MAfmwByYA3NgDswB5sAcmANzYA7MgTkwB+bAHJgDzIE5MAfmwByYA3NgDsyBOcAcmANzYA7MgTkwB+bAHJgDzIE5MAfmwByYA3NgDsyBOTAHmANzYA7MgTkwB+bAHJgDc4A5MAfmwByYA3NgDsyBOTAHmANzYA7MgTkwB+bAHJgDc2AOMAfmwByYA3NgDsyBOTAH5gBzYA7MgTkwB+bAHJgDc2AOMAfmwByYA3NgDsyBOTAH5sAcYA7MgTkwB+bAHJgDc2AOzAHmwByYA3NgDsyBOTAH5sAcYA7MgTkwB+bAHJgDc2AOzIE5wByYA3NgDsyBOTAH5sAcmAPMgTkwB18WTpoC4VwYOFMAAAAASUVORK5CYII=";

// workers/apps.js
var PROBE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>\u63A2\u91DD\u9801</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="\u63A2\u91DD\u9801">
<link rel="apple-touch-icon" href="/probe/icon.png">
<link rel="manifest" href="/probe/manifest.json">
<style>body{font-family:-apple-system,sans-serif;margin:0;padding:24px;background:#111;color:#eee;line-height:1.8}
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
 'safe-area top: '+getComputedStyle(document.documentElement).getPropertyValue('--sat')+'<br>'+
 'online: '+navigator.onLine+'<br>UA: '+navigator.userAgent;
<\/script></body></html>`;
var ICON_HEADERS = {
  "content-type": "image/png",
  "cache-control": "public, max-age=86400",
  "x-content-type-options": "nosniff",
  "content-security-policy": "sandbox"
};
function iconResponse() {
  const bytes = Uint8Array.from(atob(ICON_PNG_B64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: ICON_HEADERS });
}
var apps_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const rid = newRequestId();
    if (req.method !== "GET" && req.method !== "HEAD")
      return err("VALIDATE", "\u6B64\u670D\u52D9\u552F\u8B80", 405, rid);
    try {
      if (url.pathname === "/healthz") return json({ ok: true, service: "apps", time: (/* @__PURE__ */ new Date()).toISOString() });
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
      const m = url.pathname.match(/^\/a\/([A-Za-z0-9_-]{16,})(\/manifest\.json|\/icon\.png|\/icon-512\.png)?$/);
      if (!m) return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
      const [, id, sub] = m;
      const metaRaw = await env.APPS_KV.get(`meta:${id}`);
      if (!metaRaw) return err("VALIDATE", "\u9023\u7D50\u4E0D\u5B58\u5728", 404, rid);
      const meta = JSON.parse(metaRaw);
      if (meta.deleted) return err("VALIDATE", "\u9023\u7D50\u5DF2\u522A\u9664", 410, rid);
      if (meta.disabled) return err("VALIDATE", "\u9023\u7D50\u5DF2\u505C\u7528", 410, rid);
      const cur = meta.versions ? meta.versions.find((v) => v.v === meta.currentVersion) : null;
      const hasIcon = cur ? !!cur.iconSha : !!meta.icon;
      if (sub === "/manifest.json") return json(manifestFor(id, meta.title, hasIcon));
      if (sub === "/icon.png" || sub === "/icon-512.png") {
        if (hasIcon) {
          const kind = sub === "/icon.png" ? "icon180" : "icon512";
          const key = cur && cur.iconVersion ? `${kind}:${id}:v${cur.iconVersion}` : `${kind}:${id}`;
          const buf = await env.APPS_KV.get(key, "arrayBuffer");
          if (!buf) return err("STORE", "\u5716\u6A19\u66AB\u6642\u4E0D\u53EF\u7528\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 503, rid);
          const etag2 = `"icon-${(cur && cur.iconSha || meta.iconSha || "").slice(0, 16)}${sub === "/icon.png" ? "" : "-512"}"`;
          if (req.headers.get("if-none-match") === etag2)
            return new Response(null, { status: 304, headers: { etag: etag2 } });
          return new Response(buf, { headers: { ...ICON_HEADERS, etag: etag2 } });
        }
        if (sub === "/icon-512.png") return err("VALIDATE", "\u8DEF\u5F91\u4E0D\u5B58\u5728", 404, rid);
        return iconResponse();
      }
      const html = await env.APPS_KV.get(meta.versions ? `html:${id}:v${meta.currentVersion}` : `html:${id}`);
      if (!html) return err("STORE", "\u5167\u5BB9\u66AB\u6642\u4E0D\u53EF\u7528\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66", 503, rid);
      const etag = `"${(cur && cur.sha256 || meta.sha256).slice(0, 16)}-v${meta.currentVersion || 1}"`;
      if (req.headers.get("if-none-match") === etag)
        return new Response(null, { status: 304, headers: { etag } });
      return new Response(injectMeta(html, { id, title: meta.title }), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
          etag,
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer"
        }
      });
    } catch (e) {
      return err("STORE", "\u4F3A\u670D\u5668\u932F\u8AA4\uFF1A" + e.message, 500, rid);
    }
  }
};
export {
  apps_default as default
};
