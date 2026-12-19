// Apps worker: read-only. Serves uploaded HTML as top-level pages. No write APIs, no cookies.
import { json, err, newRequestId, injectMeta, manifestFor } from "./shared.js";
import { ICON_PNG_B64 } from "./icon.js";

const PROBE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>探針頁</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="探針頁">
<link rel="apple-touch-icon" href="/probe/icon.png">
<link rel="manifest" href="/probe/manifest.json">
<style>body{font-family:-apple-system,sans-serif;margin:0;padding:24px;background:#111;color:#eee;line-height:1.8}
button{font-size:17px;padding:12px 20px;border-radius:10px;border:none;background:#0a84ff;color:#fff}</style></head>
<body><h2>Standalone 探針頁</h2><div id="info"></div>
<button id="tap">點我計數</button> <span id="count"></span>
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
</script></body></html>`;

const ICON_HEADERS = { "content-type": "image/png", "cache-control": "public, max-age=86400",
  "x-content-type-options": "nosniff", "content-security-policy": "sandbox" };
function iconResponse() {
  const bytes = Uint8Array.from(atob(ICON_PNG_B64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: ICON_HEADERS });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const rid = newRequestId();
    if (req.method !== "GET" && req.method !== "HEAD")
      return err("VALIDATE", "此服務唯讀", 405, rid);
    try {
      if (url.pathname === "/healthz") return json({ ok: true, service: "apps", time: new Date().toISOString() });
      if (url.pathname === "/probe")
        return new Response(PROBE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/probe/manifest.json")
        return json({ name: "探針頁", short_name: "探針頁", start_url: "/probe", scope: "/probe",
          display: "standalone", background_color: "#111111", theme_color: "#111111",
          icons: [{ src: "/probe/icon.png", sizes: "180x180", type: "image/png" }] });
      if (url.pathname === "/probe/icon.png") return iconResponse();

      const m = url.pathname.match(/^\/a\/([A-Za-z0-9_-]{16,})(\/manifest\.json|\/icon\.png|\/icon-512\.png)?$/);
      if (!m) return err("VALIDATE", "路徑不存在", 404, rid);
      const [, id, sub] = m;
      const metaRaw = await env.APPS_KV.get(`meta:${id}`);
      if (!metaRaw) return err("VALIDATE", "連結不存在", 404, rid);
      const meta = JSON.parse(metaRaw);
      if (meta.deleted) return err("VALIDATE", "連結已刪除", 410, rid);
      if (meta.disabled) return err("VALIDATE", "連結已停用", 410, rid);
      const cur = meta.versions ? meta.versions.find((v) => v.v === meta.currentVersion) : null;
      const hasIcon = cur ? !!cur.iconSha : !!meta.icon;
      if (sub === "/manifest.json") return json(manifestFor(id, meta.title, hasIcon));
      if (sub === "/icon.png" || sub === "/icon-512.png") {
        if (hasIcon) {
          const kind = sub === "/icon.png" ? "icon180" : "icon512";
          const key = cur && cur.iconVersion ? `${kind}:${id}:v${cur.iconVersion}` : `${kind}:${id}`;
          const buf = await env.APPS_KV.get(key, "arrayBuffer");
          if (!buf) return err("STORE", "圖標暫時不可用，請稍後再試", 503, rid);
          const etag = `"icon-${((cur && cur.iconSha) || meta.iconSha || "").slice(0, 16)}${sub === "/icon.png" ? "" : "-512"}"`;
          if (req.headers.get("if-none-match") === etag)
            return new Response(null, { status: 304, headers: { etag } });
          return new Response(buf, { headers: { ...ICON_HEADERS, etag } });
        }
        if (sub === "/icon-512.png") return err("VALIDATE", "路徑不存在", 404, rid);
        return iconResponse();
      }
      const html = await env.APPS_KV.get(meta.versions ? `html:${id}:v${meta.currentVersion}` : `html:${id}`);
      if (!html) return err("STORE", "內容暫時不可用，請稍後再試", 503, rid);
      const etag = `"${((cur && cur.sha256) || meta.sha256).slice(0, 16)}-v${meta.currentVersion || 1}"`;
      if (req.headers.get("if-none-match") === etag)
        return new Response(null, { status: 304, headers: { etag } });
      return new Response(injectMeta(html, { id, title: meta.title }), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
          etag,
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
        },
      });
    } catch (e) {
      return err("STORE", "伺服器錯誤：" + e.message, 500, rid);
    }
  },
};
