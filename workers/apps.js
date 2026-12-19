// Apps worker: read-only. Serves uploaded HTML as top-level pages. No write APIs, no cookies.
import { json, err, newRequestId, injectMeta, manifestFor, INJECT_VERSION, sha256Hex } from "./shared.js";
import { blobKeyFor, iconKeyFor, currentVersion } from "./projects.js";
import { ICON_PNG_B64 } from "./icon.js";
import { getMaintenance, maintenanceActive, retryAfterSeconds } from "./maintenance.js";

const esc = (t) => String(t).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function maintenancePage(cfg) {
  const msg = esc(cfg.message || "系統維護中，請稍後再試");
  const ends = cfg.endsAt ? `<p class="muted">預計恢復：${esc(new Date(cfg.endsAt).toLocaleString("zh-TW", { hour12: false }))}</p>` : "";
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070A12"><title>系統維護中</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:-apple-system,"PingFang TC",sans-serif;
background:radial-gradient(60% 50% at 20% 10%,rgba(76,141,255,.35),transparent),radial-gradient(50% 40% at 85% 90%,rgba(150,90,255,.3),transparent),#070A12;color:#E8EDF7;padding:24px}
.card{max-width:420px;width:100%;text-align:center;padding:36px 28px;border-radius:28px;background:rgba(255,255,255,.08);
border:1px solid rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 24px 60px rgba(0,0,0,.45);
-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%)}
.gear{font-size:54px;color:#FFB340}.muted{color:#8B96AD;font-size:14px}h1{font-size:22px}</style></head>
<body><div class="card"><div class="gear">⚙️</div><h1>系統維護中</h1><p>${msg}</p>${ends}
<p class="muted">此頁會自動重試…</p></div>
<script>setTimeout(()=>location.reload(),30000)</script></body></html>`;
}

const PROBE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>探針頁</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="探針頁">
<link rel="apple-touch-icon" href="/probe/icon.png">
<link rel="manifest" href="/probe/manifest.json">
<style>:root{--sat:env(safe-area-inset-top)}body{font-family:-apple-system,sans-serif;margin:0;padding:24px;background:#111;color:#eee;line-height:1.8}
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
 'safe-area top: '+getComputedStyle(document.body).getPropertyValue('--sat')+'<br>'+
 'online: '+navigator.onLine+'<br>UA: '+navigator.userAgent;
</script></body></html>`;

const ICON_HEADERS = { "content-type": "image/png", "cache-control": "no-cache",
  "x-content-type-options": "nosniff", "content-security-policy": "sandbox" };
function iconResponse() {
  const bytes = Uint8Array.from(atob(ICON_PNG_B64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: ICON_HEADERS });
}

// Open statistics: aggregated in-isolate and flushed periodically, so
// content requests do not each write KV (quota/race). Counts are coarse:
// an isolate that dies before flushing loses its pending counts. No IPs.
const pendingOpens = new Map();
let lastFlush = Date.now();
async function flushOpens(env) {
  if (!pendingOpens.size) return;
  const batch = [...pendingOpens.entries()];
  pendingOpens.clear();
  lastFlush = Date.now();
  for (const [id, n] of batch) {
    try {
      const raw = await env.APPS_KV.get(`stats:${id}`);
      let cur = { opens: 0, lastOpenAt: null };
      if (raw) { try { cur = JSON.parse(raw); } catch {} }
      cur.opens = (cur.opens || 0) + n;
      cur.lastOpenAt = new Date().toISOString();
      await env.APPS_KV.put(`stats:${id}`, JSON.stringify(cur));
    } catch {
      // Keep failed counts pending for the next flush instead of losing them.
      pendingOpens.set(id, (pendingOpens.get(id) || 0) + n);
    }
  }
}
function countOpen(env, ctx, id) {
  pendingOpens.set(id, (pendingOpens.get(id) || 0) + 1);
  const total = [...pendingOpens.values()].reduce((a, b) => a + b, 0);
  if ((total >= 20 || Date.now() - lastFlush > 60000) && ctx && ctx.waitUntil)
    ctx.waitUntil(flushOpens(env));
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const rid = newRequestId();
    if (req.method !== "GET" && req.method !== "HEAD")
      return err("VALIDATE", "此服務唯讀", 405, rid);
    try {
      if (url.pathname === "/healthz") return json({ ok: true, service: "apps", time: new Date().toISOString() });
      const maintCfg = await getMaintenance(env);
      if (maintenanceActive(maintCfg) && maintCfg.contentMaintenance)
        return new Response(maintenancePage(maintCfg), { status: 503, headers: {
          "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
          "retry-after": String(retryAfterSeconds(maintCfg)),
          "x-content-type-options": "nosniff" } });
      if (url.pathname === "/probe")
        return new Response(PROBE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/probe/manifest.json")
        return json({ name: "探針頁", short_name: "探針頁", start_url: "/probe", scope: "/probe",
          display: "standalone", background_color: "#111111", theme_color: "#111111",
          icons: [{ src: "/probe/icon.png", sizes: "180x180", type: "image/png" }] });
      if (url.pathname === "/probe/icon.png") return iconResponse();

      const m = url.pathname.match(/^\/a\/([A-Za-z0-9_-]{3,})(\/manifest\.json|\/icon\.png|\/icon-512\.png)?$/);
      if (!m) return err("VALIDATE", "路徑不存在", 404, rid);
      let [, id, sub] = m;
      if (id.length < 16) { // custom slug alias
        const target = await env.APPS_KV.get(`slug:${id.toLowerCase()}`);
        if (!target) return err("VALIDATE", "連結不存在", 404, rid);
        id = target;
      }
      const metaRaw = await env.APPS_KV.get(`meta:${id}`);
      if (!metaRaw) return err("VALIDATE", "連結不存在", 404, rid);
      let meta; try { meta = JSON.parse(metaRaw); }
      catch { return err("STORE", "內容暫時不可用，請稍後再試", 503, rid); }
      if (meta.expiresAt && Date.now() > Date.parse(meta.expiresAt))
        return err("VALIDATE", "連結已到期", 410, rid);
      if (meta.deleted) return err("VALIDATE", "連結已刪除", 410, rid);
      if (meta.disabled) return err("VALIDATE", "連結已停用", 410, rid);
      const cur = meta.versions ? meta.versions.find((v) => v.v === meta.currentVersion) : null;
      const hasIcon = cur ? !!cur.iconSha : !!meta.icon;
      if (sub === "/manifest.json") return json(manifestFor(id, meta.title, hasIcon));
      if (sub === "/icon.png" || sub === "/icon-512.png") {
        if (hasIcon) {
          const kind = sub === "/icon.png" ? "icon180" : "icon512";
          const key = cur && cur.iconVersion ? iconKeyFor(kind, id, cur) : `${kind}:${id}`;
          const buf = await env.APPS_KV.get(key, { type: "arrayBuffer", cacheTtl: 86400 });
          if (!buf) return err("STORE", "圖標暫時不可用，請稍後再試", 503, rid);
          const etag = `"icon-${((cur && cur.iconSha) || meta.iconSha || "").slice(0, 16)}${sub === "/icon.png" ? "" : "-512"}"`;
          if (req.headers.get("if-none-match") === etag)
            return new Response(null, { status: 304, headers: { etag, "cache-control": "no-cache" } });
          return new Response(buf, { headers: { ...ICON_HEADERS, etag } });
        }
        if (sub === "/icon-512.png") return err("VALIDATE", "路徑不存在", 404, rid);
        return iconResponse();
      }
      const etag = `"${(((cur && cur.sha256) || meta.sha256 || "")).slice(0, 16)}-v${meta.currentVersion || 1}-i${INJECT_VERSION}"`;
      if (req.headers.get("if-none-match") === etag)
        return new Response(null, { status: 304, headers: { etag, "cache-control": "no-cache" } });
      if (req.method === "GET") countOpen(env, ctx, id);
      // Edge cache keyed by content identity: a new version/rollback has a
      // different key, so stale HTML can never be served. Meta (disabled /
      // expired / deleted) is still checked above on every request.
      // Cache key covers content identity + title + injection version, so a
      // rename or injection change can never serve a stale injected page.
      const titleHash = (await sha256Hex(String(meta.title || ""))).slice(0, 12);
      const cacheKey = new Request(
        `https://cache.internal/a/${id}/${meta.currentVersion || 1}/${((cur && cur.sha256) || meta.sha256 || "").slice(0, 16)}/${titleHash}/i${INJECT_VERSION}`);
      const cache = typeof caches !== "undefined" ? caches.default : null;
      if (cache && req.method === "GET") {
        const hit = await cache.match(cacheKey).catch(() => null);
        if (hit) {
          // The cached copy carries a long max-age for Worker-internal reuse;
          // the browser must always get no-cache so delete/expire/update
          // checks run on every visit.
          const headers = new Headers(hit.headers);
          headers.set("cache-control", "no-cache");
          return new Response(hit.body, { status: hit.status, headers });
        }
      }
      const html = await env.APPS_KV.get(meta.versions ? blobKeyFor(id, cur) : `html:${id}`, { cacheTtl: 86400 });
      if (!html) return err("STORE", "內容暫時不可用，請稍後再試", 503, rid);
      const res = new Response(injectMeta(html, { id, title: meta.title }), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
          etag,
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
        },
      });
      if (cache && req.method === "GET" && ctx && ctx.waitUntil) {
        const toCache = res.clone();
        toCache.headers.set("cache-control", "public, max-age=86400");
        ctx.waitUntil(cache.put(cacheKey, toCache).catch(() => {}));
      }
      return res;
    } catch (e) {
      return err("STORE", "伺服器錯誤，請稍後再試", 500, rid);
    }
  },
};
