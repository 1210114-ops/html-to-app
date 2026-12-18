// Upload worker: the ONLY interactive surface. Different origin from apps worker.
import { MAX_BYTES, json, err, newRequestId, newAppId, sha256Hex, extractTitle, relativeRefWarnings } from "./shared.js";

const COOKIE = "__Host-upload_auth";

async function authToken(env) {
  return sha256Hex("html-app-host:" + (env.UPLOAD_PASSWORD || ""));
}

async function isAuthed(req, env) {
  if (!env.UPLOAD_PASSWORD) return false;
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(COOKIE + "=([0-9a-f]{64})"));
  if (!m) return false;
  return m[1] === (await authToken(env));
}

const PAGE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>HTML 上傳</title>
<style>body{font-family:-apple-system,sans-serif;margin:0;padding:24px;background:#111;color:#eee}
input,button{font-size:17px;padding:12px;border-radius:10px;border:1px solid #444;background:#222;color:#eee;width:100%;box-sizing:border-box;margin:8px 0}
button{background:#0a84ff;border:none;font-weight:600}
#out{word-break:break-all;margin-top:16px;line-height:1.6}a{color:#64d2ff}</style></head>
<body><h2>上傳 HTML，變成主畫面 App</h2>
<input id="pw" type="password" placeholder="上傳密碼" autocomplete="current-password">
<input id="f" type="file" accept=".html,.htm,text/html">
<button id="go">上傳並產生連結</button>
<div id="out"></div>
<script>
const out=document.getElementById('out');
document.getElementById('go').onclick=async()=>{
  const pw=document.getElementById('pw').value;
  const file=document.getElementById('f').files[0];
  if(!file){out.textContent='請先選擇 HTML 檔案';return;}
  out.textContent='上傳中…';
  try{
    let r=await fetch('/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:pw})});
    if(!r.ok){const e=await r.json();out.textContent='登入失敗：'+e.error.code+'（'+e.error.request_id+'）';return;}
    const fd=new FormData();fd.append('file',file);
    r=await fetch('/upload',{method:'POST',body:fd});
    const d=await r.json();
    if(!r.ok){out.textContent='上傳失敗：'+d.error.code+' '+d.error.message+'（'+d.error.request_id+'）';return;}
    out.innerHTML='完成：<a href="'+d.url+'">'+d.url+'</a><br>用 Safari 開啟後，分享 → 加入主畫面。'+(d.warnings&&d.warnings.length?'<br>警告：檔案引用了本機相對路徑（'+d.warnings.join(', ')+'），單檔上傳無法包含這些檔案。':'');
  }catch(e){out.textContent='網路錯誤：'+e.message;}
};
</script></body></html>`;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const rid = newRequestId();
    try {
      if (url.pathname === "/healthz") return json({ ok: true, service: "upload", time: new Date().toISOString() });
      if (url.pathname === "/" && req.method === "GET") {
        return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
          "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'" } });
      }
      if (url.pathname === "/login" && req.method === "POST") {
        const { password } = await req.json().catch(() => ({}));
        if (!env.UPLOAD_PASSWORD || password !== env.UPLOAD_PASSWORD)
          return err("AUTH", "密碼錯誤", 401, rid);
        const token = await authToken(env);
        return json({ ok: true }, 200, {
          "set-cookie": `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`,
        });
      }
      if (url.pathname === "/upload" && req.method === "POST") {
        if (!(await isAuthed(req, env))) return err("AUTH", "未登入或密碼錯誤", 401, rid);
        const form = await req.formData().catch(() => null);
        const file = form && form.get("file");
        if (!file || typeof file === "string") return err("VALIDATE", "缺少檔案", 400, rid);
        if (!/\.html?$/i.test(file.name || "")) return err("VALIDATE", "只接受 .html / .htm 檔案", 400, rid);
        if (file.size === 0) return err("VALIDATE", "空檔案", 400, rid);
        if (file.size > MAX_BYTES) return err("VALIDATE", `檔案超過 ${MAX_BYTES / 1048576}MB 上限`, 413, rid);
        const html = await file.text();
        if (!/<(!doctype|html|head|body)[\s>]/i.test(html)) return err("VALIDATE", "內容不像 HTML 文件", 400, rid);
        const id = newAppId();
        const title = extractTitle(html, (file.name || "Web App").replace(/\.html?$/i, ""));
        const sha = await sha256Hex(html);
        const meta = { id, title, size: file.size, sha256: sha, createdAt: new Date().toISOString(), deleted: false };
        await env.APPS_KV.put(`html:${id}`, html);
        await env.APPS_KV.put(`meta:${id}`, JSON.stringify(meta));
        const back = await env.APPS_KV.get(`html:${id}`);
        if (!back || (await sha256Hex(back)) !== sha)
          return err("STORE", "寫入後讀回驗證失敗，請重試", 503, rid);
        const origin = env.APPS_ORIGIN || "";
        return json({ ok: true, id, title, size: file.size, sha256_prefix: sha.slice(0, 12),
          url: `${origin}/a/${id}`, warnings: relativeRefWarnings(html) });
      }
      const del = url.pathname.match(/^\/a\/([A-Za-z0-9_-]{16,})$/);
      if (del && req.method === "DELETE") {
        if (!(await isAuthed(req, env))) return err("AUTH", "未登入或密碼錯誤", 401, rid);
        const id = del[1];
        const metaRaw = await env.APPS_KV.get(`meta:${id}`);
        if (!metaRaw) return err("VALIDATE", "連結不存在", 404, rid);
        const meta = JSON.parse(metaRaw);
        meta.deleted = true;
        await env.APPS_KV.put(`meta:${id}`, JSON.stringify(meta));
        await env.APPS_KV.delete(`html:${id}`);
        return json({ ok: true, id, deleted: true });
      }
      return err("VALIDATE", "路徑不存在", 404, rid);
    } catch (e) {
      return err("STORE", "伺服器錯誤：" + e.message, 500, rid);
    }
  },
};
