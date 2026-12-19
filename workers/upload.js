// Upload worker: the ONLY interactive surface. Different origin from apps worker.
import { MAX_BYTES, MAX_ICON_BYTES, validatePngIcon, sha256BytesHex, json, err, newRequestId, newAppId, sha256Hex, extractTitle, relativeRefWarnings } from "./shared.js";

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
<label>自訂圖標（選填）<input id="icon" type="file" accept="image/*"></label>
<label>圖標背景色 <input id="bg" type="color" value="#111111" style="width:80px;padding:4px"></label>
<img id="prev" alt="" style="display:none;width:90px;height:90px;border-radius:20px;margin:8px 0">
<button id="go">上傳並產生連結</button>
<div id="out"></div>
<script>
const out=document.getElementById('out');
let iconBlobs=null;
async function normalizeIcon(file,bg){
  const bmp=await createImageBitmap(file).catch(()=>null);
  let img=bmp;
  if(!img){img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=URL.createObjectURL(file);});}
  const w=img.width,h=img.height,side=Math.min(w,h),sx=(w-side)/2,sy=(h-side)/2;
  const make=async(size)=>{const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');
    x.fillStyle=bg;x.fillRect(0,0,size,size);x.drawImage(img,sx,sy,side,side,0,0,size,size);
    return new Promise(r=>c.toBlob(r,'image/png'));};
  return {icon180:await make(180),icon512:await make(512)};
}
async function refreshIcon(){
  const file=document.getElementById('icon').files[0];
  const prev=document.getElementById('prev');
  if(!file){iconBlobs=null;prev.style.display='none';return;}
  try{iconBlobs=await normalizeIcon(file,document.getElementById('bg').value);
    prev.src=URL.createObjectURL(iconBlobs.icon180);prev.style.display='block';}
  catch(e){iconBlobs=null;prev.style.display='none';out.textContent='圖標讀取失敗，請改選 JPG/PNG 圖片';}
}
document.getElementById('icon').onchange=refreshIcon;
document.getElementById('bg').onchange=refreshIcon;
document.getElementById('go').onclick=async()=>{
  const pw=document.getElementById('pw').value;
  const file=document.getElementById('f').files[0];
  if(!file){out.textContent='請先選擇 HTML 檔案';return;}
  out.textContent='上傳中…';
  try{
    let r=await fetch('/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:pw})});
    if(!r.ok){const e=await r.json();out.textContent='登入失敗：'+e.error.code+'（'+e.error.request_id+'）';return;}
    const fd=new FormData();fd.append('file',file);
    if(iconBlobs){fd.append('icon180',iconBlobs.icon180,'icon.png');fd.append('icon512',iconBlobs.icon512,'icon-512.png');}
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
        const icon180 = form.get("icon180");
        const icon512 = form.get("icon512");
        let icon180Bytes = null, icon512Bytes = null, iconSha = null;
        if ((icon180 && typeof icon180 !== "string") || (icon512 && typeof icon512 !== "string")) {
          if (!icon180 || typeof icon180 === "string" || !icon512 || typeof icon512 === "string")
            return err("ICON_VALIDATE", "圖標不完整，請重新選擇圖片", 400, rid);
          if (icon180.size > MAX_ICON_BYTES || icon512.size > MAX_ICON_BYTES)
            return err("ICON_TOO_LARGE", "圖標超過 512KB 上限", 413, rid);
          icon180Bytes = new Uint8Array(await icon180.arrayBuffer());
          icon512Bytes = new Uint8Array(await icon512.arrayBuffer());
          if (!validatePngIcon(icon180Bytes, 180) || !validatePngIcon(icon512Bytes, 512))
            return err("ICON_VALIDATE", "圖標必須是 180x180 與 512x512 PNG", 400, rid);
          iconSha = await sha256BytesHex(icon180Bytes);
        }
        const id = newAppId();
        const title = extractTitle(html, (file.name || "Web App").replace(/\.html?$/i, ""));
        const sha = await sha256Hex(html);
        const meta = { id, title, size: file.size, sha256: sha, createdAt: new Date().toISOString(), deleted: false,
          ...(iconSha ? { icon: true, iconSha } : {}) };
        await env.APPS_KV.put(`html:${id}`, html);
        if (iconSha) {
          await env.APPS_KV.put(`icon180:${id}`, icon180Bytes);
          await env.APPS_KV.put(`icon512:${id}`, icon512Bytes);
          const backIcon = await env.APPS_KV.get(`icon180:${id}`, "arrayBuffer");
          if (!backIcon || (await sha256BytesHex(new Uint8Array(backIcon))) !== iconSha)
            return err("ICON_STORE", "圖標寫入後讀回驗證失敗，請重試", 503, rid);
        }
        await env.APPS_KV.put(`meta:${id}`, JSON.stringify(meta));
        const back = await env.APPS_KV.get(`html:${id}`);
        if (!back || (await sha256Hex(back)) !== sha)
          return err("STORE", "寫入後讀回驗證失敗，請重試", 503, rid);
        const origin = env.APPS_ORIGIN || "";
        return json({ ok: true, id, title, size: file.size, icon: !!iconSha, sha256_prefix: sha.slice(0, 12),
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
        await env.APPS_KV.delete(`icon180:${id}`);
        await env.APPS_KV.delete(`icon512:${id}`);
        return json({ ok: true, id, deleted: true });
      }
      return err("VALIDATE", "路徑不存在", 404, rid);
    } catch (e) {
      return err("STORE", "伺服器錯誤：" + e.message, 500, rid);
    }
  },
};
