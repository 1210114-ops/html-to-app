import { VERSION } from "./shared.js";
// Admin + upload SPA. All DOM built with textContent/createElement (no innerHTML).
// Served with a per-request CSP nonce; no unsafe-inline.
export function renderPage(nonce, config) {
  return PAGE.replaceAll("__VERSION__", VERSION).replaceAll("__NONCE__", nonce)
    .replace("__CONFIG__", JSON.stringify(config).replaceAll("<", "\\u003c"));
}

const PAGE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070A12">
<script nonce="__NONCE__">try{var t0=localStorage.getItem("hta-theme");if(t0)document.documentElement.dataset.theme=t0;}catch(e){}</script>
<title>HTML-to-App 管理</title>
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
<button id="fab" hidden aria-label="上傳新專案">＋</button>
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
      ? (opts.timeoutMessage || "連線逾時，請檢查網路後重試")
      : "網路錯誤，請檢查網路後重試");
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
  catch { alert("複製失敗，請長按連結手動複製"); return false; }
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
    b.append(el("span", "", "⚠️ 維護模式開啟中：一般使用者目前無法存取後台。"),
      btn("結束維護模式", "small", async () => {
        if (!confirm("確定結束維護模式？一般使用者將可立即存取後台。")) return;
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
    return renderSettings("首次登入請先變更密碼");
  }
  renderTabs();
  showTab(location.pathname === "/admin" && me.role === "admin" ? "overview" : "projects");
}

function renderTabs() {
  tabsEl.hidden = false; fab.hidden = false;
  fab.onclick = () => showTab("upload");
  const defs = [["projects", "📱 專案"], ["upload", "⬆️ 上傳"], ["backups", "💾 備份"]];
  if (me.role === "admin") defs.push(["overview", "📊 總覽"], ["accounts", "👥 帳號"]);
  defs.push(["settings", "⚙️ 設定"]);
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
    card.append(el("p", "err", e.message), btn("重試", "small", () => showTab(id)));
    app.replaceChildren(card);
  });
  window.scrollTo(0, 0);
}

// ---------- 登入 / 初始設定 ----------
async function renderLogin(status) {
  tabsEl.hidden = true; fab.hidden = true;
  status = status || await api("/api/bootstrap-status").catch(() => ({}));
  const card = el("div", "card glass login-wrap");
  if (status.needsSetup) {
    card.append(el("h2", "", "建立第一個管理員帳號"),
      el("p", "muted", "用部署時設定的設定密碼驗證身分，建立後即以帳號密碼登入。帳號只能由管理員在後台新增，不開放註冊。"));
    const legacy = el("input"); legacy.type = "password"; legacy.placeholder = "設定密碼"; legacy.autocomplete = "current-password";
    const user = el("input"); user.placeholder = "管理員帳號（英數/._-，2-32 字）"; user.autocomplete = "username";
    const pw = el("input"); pw.type = "password"; pw.placeholder = "新密碼（至少 10 字）"; pw.autocomplete = "new-password";
    const errBox = el("div", "err");
    card.append(legacy, user, pw, errBox, btn("建立管理員並登入", "primary", async () => {
      try {
        await apiJson("/api/setup", "POST", { legacyPassword: legacy.value, username: user.value.trim(), password: pw.value });
        boot();
      } catch (e) { errBox.textContent = e.message; }
    }));
  } else {
    card.append(el("h2", "", "登入"));
    const user = el("input"); user.placeholder = "帳號"; user.autocomplete = "username";
    const pw = el("input"); pw.type = "password"; pw.placeholder = "密碼"; pw.autocomplete = "current-password";
    const errBox = el("div", "err");
    const doLogin = async () => {
      try { await apiJson("/api/login", "POST", { username: user.value.trim(), password: pw.value }); boot(); }
      catch (e) { errBox.textContent = e.message; }
    };
    pw.onkeydown = (e) => { if (e.key === "Enter") doLogin(); };
    card.append(user, pw, errBox, btn("登入", "primary", doLogin),
      el("p", "muted", "提示：iPhone 上 Safari 與主畫面 App 的登入狀態互不相通，請在同一個環境（都在 Safari 或都在主畫面 App）登入並使用，避免看似一直要重新登入。管理員登入有效期 24 小時、一般使用者 7 天。"));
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
    pullState.hint.textContent = dy > 70 ? "放開重新整理" : "↓ 下拉重新整理";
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
// ---------- 專案清單 ----------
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
    showToast("📴 離線/載入失敗，顯示上次列表");
  }
  const search = el("input"); search.placeholder = "🔍 搜尋名稱、擁有者或標籤";
  search.value = projView.q;
  const sortSel = el("select");
  for (const [v, t] of [["updated", "最近更新"], ["title", "名稱"], ["size", "大小"], ["created", "建立時間"]]) {
    const o = el("option", "", "排序：" + t); o.value = v; sortSel.append(o);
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
      ? "找到 " + rows.length + " 個專案" : "";
    list.replaceChildren(...(rows.length ? rows.map(projectCard)
      : [el("div", "card", (q || activeTag) ? "沒有符合的專案，換個關鍵字或清除篩選。" : "尚無專案，點右下 ＋ 上傳第一個 HTML。")]));
  };
  const clearBtn = btn("清除搜尋", "small", () => {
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
    "⏰ " + expiredList.length + " 個專案連結已到期：" + expiredList.map((p) => p.title).join("、")));
  if (soon.length) notices.push(el("div", "banner",
    "⏰ " + soon.length + " 個專案將在 7 天內到期：" + soon.map((p) => p.title).join("、")));
  const pullHint = el("p", "muted pull-hint", "↓ 下拉重新整理");

  const batchBar = el("div", "card row");
  window.updateBatchBar = () => {
    batchBar.replaceChildren(
      btn(batchMode ? "結束多選" : "☑️ 批次操作", "small", () => {
        batchMode = !batchMode; if (!batchMode) batchSel.clear(); renderProjects();
      }),
      ...(batchMode ? [
        el("span", "muted", "已選 " + batchSel.size + " 個"),
        btn("批次備份", "small", async () => {
          let ok = 0; const fails = [];
          for (const id of batchSel) {
            try { await apiJson("/api/backups", "POST", { projectId: id }); ok++; }
            catch (e) { fails.push(id + ": " + (e.message || e)); }
          }
          showToast("💾 已備份 " + ok + " 個專案" + (fails.length ? "，失敗 " + fails.length : ""));
          if (fails.length) alert("批次備份失敗清單:" + String.fromCharCode(10) + fails.join(String.fromCharCode(10)));
        }),
        btn("批次加標籤", "small", async () => {
          const tag = prompt("輸入要加上的標籤");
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
          showToast("🏷️ 已為 " + ok + " 個專案加標籤"); renderProjects();
        }),
        btn("批次刪除", "small danger", async () => {
          if (!batchSel.size || !confirm("確定刪除已選 " + batchSel.size + " 個專案？連結將失效。")) return;
          let ok = 0; const fails = [];
          for (const id of [...batchSel]) {
            try { await api("/api/projects/" + id, { method: "DELETE" }); ok++; }
            catch (e) { fails.push(id + ": " + (e.message || e)); }
          }
          batchSel.clear(); batchMode = false;
          showToast("🗑️ 已刪除 " + ok + " 個專案" + (fails.length ? "，失敗 " + fails.length : ""));
          if (fails.length) alert("批次刪除失敗清單:" + String.fromCharCode(10) + fails.join(String.fromCharCode(10)));
          renderProjects();
        }),
      ] : []));
  };
  updateBatchBar();
  app.replaceChildren(el("h2", "", "專案（" + projects.length + "）"), ...notices, pullHint, batchBar, search, chipRow, sortSel, clearBtn, resultInfo, list);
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
  img.title = "開啟專案";
  img.onclick = () => window.open(p.url, "_blank");
  const grow = el("div", "grow");
  const titleRow = el("div", "row");
  titleRow.append(el("span", "title", (p.pinned ? "📌 " : "") + p.title));
  if (p.disabled) titleRow.append(el("span", "badge off", "已停用"));
  if (p.expired) titleRow.append(el("span", "badge off", "已到期"));
  else if (p.expiresAt) titleRow.append(el("span", "badge", "到期 " + fmtTime(p.expiresAt)));
  for (const t of p.tags || []) titleRow.append(el("span", "badge tag", t));
  grow.append(titleRow, el("div", "muted",
    "v" + p.currentVersion + " · " + fmtBytes(p.size) + " · " + (p.owner || "舊專案") + " · " + fmtTime(p.updatedAt)
    + " · 約開啟 " + (p.opens || 0) + " 次"));
  const actions = el("div", "actions");
  const open = btn("開啟", "small", () => window.open(p.url, "_blank"));
  const copy = btn("複製連結", "small", async () => {
    if (await copyText(p.url)) copy.textContent = "已複製";
  });
  const detail = btn("版本", "small", () => renderDetail(p));
  const dl = btn("下載 HTML", "small", () => { location.href = "/api/projects/" + p.id + "/download"; });
  const qrBtn = btn("QR Code", "small", () => showQr(p));
  const pinBtn = btn(p.pinned ? "取消釘選" : "釘選", "small", async () => {
    try { await apiJson("/api/projects/" + p.id, "PATCH", { pinned: !p.pinned, expectedRev: p.rev }); renderProjects(); }
    catch (e) { alert(e.message); }
  });
  const guideBtn = btn("加入主畫面", "small", () => showHomeGuide(p));
  actions.append(open, copy, dl, qrBtn, guideBtn, pinBtn, detail);
  card.append(img, grow, actions);
  attachLongPress(card, p);
  return card;
}

// ---------- 專案詳情 / 版本 ----------
async function renderDetail(p) {
  app.replaceChildren(skeletonCards());
  let d;
  try { d = await api("/api/projects/" + p.id); }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const proj = d.project;
  const head = el("div", "card");
  const img = el("img", "proj-icon"); img.src = proj.iconUrl; img.width = 56; img.height = 56; img.style.borderRadius = "14px";
  img.title = "開啟專案";
  img.onclick = () => window.open(proj.url, "_blank");
  const link = el("a", "", proj.url); link.href = proj.url; link.target = "_blank";
  const errBox = el("div", "err");
  const titleInput = el("input"); titleInput.value = proj.title;
  const row = el("div", "row");
  row.append(
    btn("← 返回", "small", () => showTab("projects")),
    btn("更新新版", "small", () => renderUpload(proj)),
    btn(proj.disabled ? "啟用" : "停用", "small", async () => {
      try { await apiJson("/api/projects/" + proj.id, "PATCH", { disabled: !proj.disabled, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }),
    btn("下載 HTML", "small", () => { location.href = "/api/projects/" + proj.id + "/download"; }),
    btn("QR Code", "small", () => showQr(proj)),
    btn("備份此專案", "small", async () => {
      const includeVersions = confirm("備份「" + proj.title + "」到個人備份空間（10MB 配額）？\\n按確定 = 含全部版本；按取消 = 只備目前版本。");
      try {
        const d = await apiJson("/api/backups", "POST", { projectId: proj.id, includeVersions });
        alert("備份完成，用量 " + fmtBytes(d.usedBytes) + " / " + fmtBytes(d.quotaBytes) +
          (d.warnings && d.warnings.length ? "\\n警告：" + d.warnings.join("；") : ""));
      } catch (e) { errBox.textContent = e.message; }
    }),
    btn("刪除專案", "small danger", async () => {
      if (!confirm("確定刪除「" + proj.title + "」？所有版本將一併刪除，連結失效。")) return;
      try { await api("/api/projects/" + proj.id, { method: "DELETE" }); showTab("projects"); }
      catch (e) { errBox.textContent = e.message; }
    }));
  head.append(img, el("h2", "", proj.title), link,
    el("p", "muted", "擁有者 " + (proj.owner || "舊專案") + " · 建立 " + fmtTime(proj.createdAt) + " · 總量 " + fmtBytes(proj.totalBytes)),
    el("label", "", "名稱（改名後主畫面圖示需重新加入才會更新）"), titleInput,
    btn("儲存名稱", "small", async () => {
      try { await apiJson("/api/projects/" + proj.id, "PATCH", { title: titleInput.value, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }), errBox, row);

  const tl = el("div", "card");
  const settings = el("div", "card");
  settings.append(el("h2", "", "專案設定"));
  const expInput = el("input"); expInput.type = "datetime-local";
  if (proj.expiresAt) {
    const d = new Date(proj.expiresAt);
    expInput.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const tagInput = el("input"); tagInput.value = (proj.tags || []).join(", ");
  tagInput.placeholder = "標籤，逗號分隔（最多 10 個）";
  const retInput = el("input"); retInput.type = "number";
  retInput.min = "1"; retInput.max = me.role === "admin" ? "100" : "10";
  retInput.value = proj.retention || 3;
  const slugInput = el("input"); slugInput.value = proj.slug || "";
  slugInput.placeholder = "自訂短連結（3–32 字小寫英數/連字號，留空取消）";
  settings.append(
    el("label", "", "連結到期時間（留空 = 永不到期；到期後內容回 410）"), expInput,
    el("label", "", "標籤"), tagInput,
    el("label", "", "保留版本數（一般帳號 1–10，管理員 1–100；釘選計入額度）"), retInput,
    el("label", "", "自訂短連結（好記但可被猜測，勿放敏感內容；隨機連結仍可用）"), slugInput,
    btn("儲存設定", "primary", async () => {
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
  tl.append(el("h2", "", "版本歷史（保留最近 " + (proj.retention || 3) + " 版，釘選不修剪）"));
  const timeline = el("div", "timeline");
  for (const v of [...d.versions].reverse()) {
    const row = el("div", "ver" + (v.current ? " current" : ""));
    row.append(el("div", "", "v" + v.v + (v.current ? "（目前版本）" : "") + (v.pinned ? " 📌" : "") + (v.note ? " · " + v.note : "")),
      el("div", "muted", fmtTime(v.createdAt) + " · " + fmtBytes(v.size) + " · " + (v.by || "-") + " · sha " + (v.sha256 || "").slice(0, 8)));
    row.append(btn(v.pinned ? "取消釘選" : "釘選此版", "small", async () => {
      try { await apiJson("/api/projects/" + proj.id + "/pin-version", "POST",
        { version: v.v, pinned: !v.pinned, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }));
    if (!v.current) row.append(btn("回滾到此版", "small", async () => {
      if (!confirm("回滾到 v" + v.v + "？連結不變，內容換回該版。")) return;
      try { await apiJson("/api/projects/" + proj.id + "/rollback", "POST", { version: v.v, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }));
    timeline.append(row);
  }
  tl.append(timeline);
  app.replaceChildren(head, settings, tl);
}

// ---------- 上傳 ----------
async function renderUpload(target) {
  app.replaceChildren(skeletonCards());
  try {
    projects = (await api("/api/projects")).projects;
  } catch (e) {
    // Never fall back to an empty list: a missing target would silently
    // become "new project" and the user would create a duplicate.
    const card = el("div", "card");
    card.append(el("h2", "", "上傳 HTML"),
      el("p", "err", "專案清單載入失敗，無法確認更新目標，請重試：" + e.message
        + (e.requestId ? "（request_id: " + e.requestId + "）" : "")),
      btn("重試", "primary", () => renderUpload(target)));
    app.replaceChildren(card);
    return;
  }
  if (target && !projects.some((p) => p.id === target.id)) {
    const card = el("div", "card");
    card.append(el("h2", "", "上傳 HTML"),
      el("p", "err", "目標專案「" + target.title + "」不在你的專案清單中（可能已被刪除或轉移），已停止上傳以免誤建新專案。"),
      btn("重新整理清單", "primary", () => renderUpload()));
    app.replaceChildren(card);
    return;
  }
  const card = el("div", "card");
  card.append(el("h2", "", target ? "更新「" + target.title + "」" : "上傳 HTML"));
  const select = el("select");
  const fillSelect = (keepId) => {
    const optNew = el("option", "", "＋ 新專案"); optNew.value = "";
    select.replaceChildren(optNew, ...projects.map((p) => {
      const o = el("option", "", "更新：" + p.title + "（v" + p.currentVersion + "）");
      o.value = p.id; o.dataset.rev = p.rev; return o;
    }));
    select.value = keepId || "";
  };
  fillSelect(target ? target.id : "");
  const file = el("input"); file.type = "file"; file.accept = ".html,.htm,text/html";
  const fileLabel = el("label", "", "HTML 檔案（上限 10MB）");
  const paste = el("textarea"); paste.rows = 10;
  paste.placeholder = "或直接貼上 HTML 程式碼";
  paste.style.fontFamily = "ui-monospace, monospace"; paste.style.fontSize = "13px";
  const sourceHint = el("p", "muted", "目前使用來源：尚未選擇");
  const title = el("input"); title.placeholder = "自訂名稱（選填，留空用 <title>）";
  const note = el("input"); note.placeholder = "版本備註（選填）";
  const icon = el("input"); icon.type = "file"; icon.accept = "image/*";
  const bg = el("input"); bg.type = "color"; bg.value = "#111111"; bg.style.width = "80px";
  const prev = el("img"); prev.width = 72; prev.height = 72; prev.style.borderRadius = "16px"; prev.hidden = true;
  const out = el("div"); const errBox = el("div", "err");
  const MAX_UPLOAD = 10 * 1024 * 1024;
  const pasteBytes = () => new TextEncoder().encode(paste.value).length;
  const refreshSource = () => {
    const pasted = paste.value.trim();
    if (pasted) {
      sourceHint.textContent = "目前使用來源：貼上內容（" + fmtBytes(pasteBytes())
        + "）；已選檔案將被忽略，清空貼上區可改用檔案";
      file.style.opacity = "0.45"; fileLabel.style.opacity = "0.45";
    } else if (file.files[0]) {
      sourceHint.textContent = "目前使用來源：檔案 " + file.files[0].name
        + "（" + fmtBytes(file.files[0].size) + "）";
      file.style.opacity = ""; fileLabel.style.opacity = "";
    } else {
      sourceHint.textContent = "目前使用來源：尚未選擇";
      file.style.opacity = ""; fileLabel.style.opacity = "";
    }
  };
  file.onchange = () => {
    const f = file.files[0];
    if (f && !/\.html?$/i.test(f.name)) {
      errBox.textContent = "只接受 .html / .htm 檔案，已清除選擇";
      file.value = "";
    } else if (f && f.size > MAX_UPLOAD) {
      errBox.textContent = "檔案 " + fmtBytes(f.size) + " 超過 10MB 上限，已清除選擇";
      file.value = "";
    } else if (f && f.size === 0) {
      errBox.textContent = "空檔案，已清除選擇";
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
      if (!blob) throw new Error("圖標編碼失敗，請改選 JPG/PNG 圖片");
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
        if (!blob) throw new Error("圖標編碼失敗，請改選 JPG/PNG 圖片");
      }
      for (const small of [256, 160, 96]) {
        if (blob.size <= 500 * 1024 || size <= small) break;
        const shrunk = draw(small, img, 0);
        canvas = draw(size, shrunk, small);
        blob = await encode(canvas);
        if (!blob) throw new Error("圖標編碼失敗，請改選 JPG/PNG 圖片");
      }
      if (blob.size > 512 * 1024)
        throw new Error("圖標壓縮後仍超過 512KB 上限");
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
      errBox.textContent = (e && e.message ? e.message : "圖標讀取失敗，請改選 JPG/PNG")
        + "。上傳時會再提醒你選擇是否不用圖標上傳。";
    }
  };
  icon.onchange = refreshIcon; bg.onchange = refreshIcon;
  const goLabel = target ? "上傳新版" : "上傳並產生連結";
  const go = btn(goLabel, "primary", async () => {
    errBox.textContent = ""; out.replaceChildren();
    const pasted = paste.value.trim();
    if (!pasted && !file.files[0]) { errBox.textContent = "請選擇 HTML 檔案或貼上程式碼"; return; }
    if (pasted && pasteBytes() > MAX_UPLOAD) {
      errBox.textContent = "貼上內容 " + fmtBytes(pasteBytes()) + " 超過 10MB 上限，請刪減後再上傳";
      return;
    }
    if (!pasted && file.files[0].size > MAX_UPLOAD) {
      errBox.textContent = "檔案超過 10MB 上限"; return;
    }
    let useIcon = iconBlobs;
    if (icon.files[0] && !iconBlobs) {
      if (!confirm("圖標無法使用（讀取失敗或壓縮後仍超過 512KB）。要不用圖標直接上傳嗎？按取消可重新選擇圖標。"))
        return;
      useIcon = null;
    }
    go.disabled = true; go.textContent = "上傳中，請勿離開此頁…";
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
      const stage = el("p", "muted", "準備上傳…");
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
            stage.textContent = pct < 100 ? "上傳中 " + pct + "%" : "上傳完成，伺服器處理中…";
          }
        };
        xhr.onload = () => {
          let data = {}; try { data = JSON.parse(xhr.responseText); } catch {}
          if (xhr.status >= 200 && xhr.status < 300) resolve(data);
          else { const e = new Error(data.error?.message || "上傳失敗"); e.status = xhr.status; e.code = data.error?.code; reject(e); }
        };
        xhr.onerror = () => reject(new Error("網路錯誤"));
        xhr.ontimeout = () => reject(new Error("上傳連線逾時：檔案可能已上傳成功，請先到專案清單確認，不要直接重複上傳"));
        xhr.send(fd);
      });
      const link = el("a", "", d.url); link.href = d.url; link.target = "_blank";
      out.append(el("p", "ok", "完成（v" + d.version + "）："), link,
        el("p", "muted", "用 Safari 開啟後，分享 → 加入主畫面。"
          + (d.warnings && d.warnings.length ? " 警告：引用本機相對路徑（" + d.warnings.join(", ") + "），單檔無法包含。" : "")));
      projects = [];
    } catch (e) {
      let msg = e.message;
      if (e.status === 401)
        msg = "登入已失效（session 過期）：請重新登入後再上傳。已選檔案與貼上內容還在這一頁，登入後回到上傳頁重新選擇即可。";
      else if (e.status === 503 && e.code === "MAINTENANCE")
        msg = "系統維護中，暫時無法上傳：" + e.message;
      else if (e.status === 409) {
        // Refresh rev so the next press can succeed; never auto-resend,
        // that could overwrite someone else's update unnoticed.
        const keepId = select.value;
        try {
          projects = (await api("/api/projects")).projects;
          fillSelect(keepId);
          msg = "專案已被其他操作更新，已重新整理版本資訊。請確認後再按一次上傳（未自動重送）。";
        } catch { msg = "專案已被其他操作更新，請重新整理頁面後再試。"; }
      }
      if (e.requestId) msg += "（request_id: " + e.requestId + "）";
      errBox.textContent = "上傳失敗：" + msg;
      showToast("❌ 上傳失敗");
    }
    go.disabled = false; go.textContent = goLabel;
  });
  const templates = [
    ["空白頁", "<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>我的 App</title><style>body{font-family:-apple-system,sans-serif;margin:0;padding:24px}</style></head><body><h1>我的 App</h1><p>開始編輯…</p></body></html>"],
    ["計數器", "<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>計數器</title><style>body{font-family:-apple-system,sans-serif;text-align:center;padding:40px}button{font-size:20px;padding:14px 28px;border-radius:14px;border:0;background:#4C8DFF;color:#fff}#n{font-size:64px}</style></head><body><div id='n'>0</div><button onclick='n.textContent=++c'>+1</button><script>let c=0<\\/script></body></html>"],
    ["待辦清單", "<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>待辦清單</title><style>body{font-family:-apple-system,sans-serif;padding:24px}input{font-size:17px;padding:10px;width:70%}button{font-size:17px;padding:10px}li{margin:10px 0;font-size:18px}</style></head><body><h1>待辦清單</h1><input id='t' placeholder='新增事項'><button onclick='add()'>加入</button><ul id='l'></ul><script>function add(){if(!t.value)return;const li=document.createElement('li');li.textContent=t.value;li.onclick=()=>li.remove();l.append(li);t.value=''}<\\/script></body></html>"],
  ];
  const tplRow = el("div", "row");
  tplRow.append(el("span", "muted", "範本："),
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
      errBox.textContent = "貼上內容 " + fmtBytes(pasteBytes()) + " 超過 10MB 上限，上傳前請刪減";
    else if (errBox.textContent.startsWith("貼上內容")) errBox.textContent = "";
  };
  card.ondragover = (e) => { e.preventDefault(); card.classList.add("dragging"); };
  card.ondragleave = () => card.classList.remove("dragging");
  card.ondrop = async (e) => {
    e.preventDefault(); card.classList.remove("dragging");
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (!/\.html?$/i.test(f.name)) { errBox.textContent = "拖放只接受 .html / .htm 檔案"; return; }
    if (f.size > MAX_UPLOAD) { errBox.textContent = "檔案超過 10MB 上限"; return; }
    paste.value = await f.text(); refreshPreview(); refreshSource();
  };
  card.append(el("label", "", "目標"), select, tplRow,
    fileLabel, file,
    el("label", "", "貼上程式碼（或拖放 HTML 檔到此頁）"), paste, preview, sourceHint,
    el("label", "", "名稱"), title,
    el("label", "", "版本備註"), note,
    el("label", "", "自訂圖標（選填，更新時留空沿用舊圖標）"), icon,
    el("label", "", "圖標背景色"), bg, prev, errBox, go, out);
  app.replaceChildren(card);
}


async function dashboardCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "📊 儀表板 / 系統健康"));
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
      el("p", "muted", "藍=上傳/發布 綠=登入（近 14 日）· 錯誤事件 " + d.errors
        + " · 使用者 " + d.userCount + " · KV 估算 " + fmtBytes(d.stats.totalBytes)
        + " / 1GB · 專案 " + d.stats.projects + " · 總開啟 " + (d.stats.totalOpens || 0)),
      el("p", "muted", "🩺 健康：Workers " + d.modules.health.workers + " · KV " + d.modules.health.kv
        + " · R2 " + d.modules.health.r2 + " · D1 " + d.modules.health.d1),
      el("p", "muted", "📡 API：請求(audit) " + d.modules.api.requests + " · 錯誤率 " + d.modules.api.errorRate
        + "% · 延遲 " + d.modules.api.latency),
      el("p", "muted", "👥 使用：DAU≈" + d.modules.usage.dauApprox + "（" + d.modules.usage.note + "）"
        + " · 🤖 Agent 發布 " + d.modules.agent.publishes
        + " · token 動作 " + Object.values(d.modules.agent.tokenActions).reduce((a, b) => a + b, 0) + " 次"),
      el("p", "muted", "🔁 版本：發布 " + d.modules.versions.publishes + " · 回滾 " + d.modules.versions.rollbacks
        + " · 失敗 " + d.modules.versions.failures),
      el("p", "muted", "🛡️ 安全：登入失敗 " + (Object.entries(d.modules.security.loginFail)
        .map(([u, n]) => u + "×" + n).join("、") || "無")),
      el("p", "muted", "💾 備份中心：上次系統備份 " + (d.modules.backup.last
        ? fmtTime(d.modules.backup.last.at || d.modules.backup.last.exportedAt)
        : "無紀錄（手動匯出，自動排程未啟用）")),
      el("p", "muted", d.notice
        ? "📢 登入通知：" + (d.notice.enabled ? "啟用" : "停用")
          + " · 已讀 " + d.notice.read + "/" + d.notice.total
        : "📢 登入通知：未設定"));
  } catch (e) { card.append(el("p", "err", e.message)); }
  return card;
}

// ---------- 總覽 ----------
async function renderOverview() {
  app.replaceChildren(skeletonCards());
  let s;
  try { s = (await api("/api/admin/stats")).stats; }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const pct = Math.min(100, s.totalBytes / s.quotaBytes * 100);
  const card = el("div", "card");
  const gauge = el("div", "gauge"); const fill = el("div"); fill.style.width = Math.max(pct, 0.5) + "%"; gauge.append(fill);
  const grid = el("div", "stat-grid");
  for (const [label, value] of [["專案", s.projects], ["版本總數", s.versions],
      ["HTML 總量", fmtBytes(s.htmlBytes)], ["圖標總量", fmtBytes(s.iconBytes)], ["總開啟次數（約）", s.totalOpens || 0]]) {
    const st = el("div", "stat"); st.append(el("b", "", String(value)), el("span", "muted", label)); grid.append(st);
  }
  card.append(el("h2", "", "儲存空間"), gauge,
    el("p", "muted", fmtBytes(s.totalBytes) + " / 1 GB（" + pct.toFixed(2) + "%）· " + s.note), grid,
    el("h3", "", "各使用者用量"),
    ...Object.entries(s.byOwner).map(([o, b]) => el("div", "row", o + "：" + fmtBytes(b))));
  const auditCard = el("div", "card");
  const auditBody = el("div");
  auditBody.hidden = true;
  let auditLoaded = false;
  const auditToggle = btn("最近活動 ▸ 點擊展開（延遲載入）", "small", async () => {
    auditBody.hidden = !auditBody.hidden;
    auditToggle.textContent = auditBody.hidden ? "最近活動 ▸ 點擊展開" : "最近活動 ▾ 點擊收合";
    if (!auditLoaded && !auditBody.hidden) {
      auditLoaded = true;
      auditBody.replaceChildren(el("p", "muted", "載入中…"));
      try {
        const audit = (await api("/api/admin/audit")).events;
        auditBody.replaceChildren(...(audit.length
          ? audit.map((e) => el("div", "muted", fmtTime(e.at) + " · " + e.actor + " · " + e.action
              + (e.detail ? " · " + JSON.stringify(e.detail) : "")))
          : [el("p", "muted", "尚無紀錄")]));
      } catch (e) { auditBody.replaceChildren(el("p", "err", e.message)); auditLoaded = false; }
    }
  });
  const expRow = el("div", "row");
  const expDays = el("select");
  for (const [v, t] of [["7", "最近 7 天"], ["30", "最近 30 天"], ["90", "最近 90 天"]]) {
    const o = el("option", "", t); o.value = v; if (v === "90") o.selected = true; expDays.append(o);
  }
  const expAction = el("input"); expAction.placeholder = "動作篩選（選填，如 upload.fail）";
  const doExport = (format) => {
    const qs = new URLSearchParams({ format, days: expDays.value });
    if (expAction.value.trim()) qs.set("action", expAction.value.trim());
    location.href = "/api/admin/audit/export?" + qs.toString();
    showToast("⬇️ 日誌匯出中");
  };
  expRow.append(expDays, expAction,
    btn("匯出日誌 JSON", "small", () => doExport("json")),
    btn("匯出日誌 CSV", "small", () => doExport("csv")));
  const auditNote = el("p", "muted", "活動日誌保留 90 天，匯出含完整事件（時間／操作者／動作／詳細內容）。");
  auditCard.append(el("h2", "", "活動日誌"), auditNote, expRow, auditToggle, auditBody);
  const [bkCard, sysCard, maintCard, ntCard] = await Promise.all(
    [adminBackupsCard(), systemBackupCard(), maintenanceCard(), noticeCard()]);
  app.replaceChildren(await dashboardCard(), card, bkCard, sysCard, maintCard, ntCard, auditCard);
}

// ---------- 帳號管理 ----------
async function renderAccounts() {
  app.replaceChildren(skeletonCards());
  let users;
  try { users = (await api("/api/admin/users")).users; }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const errBox = el("div", "err");
  const create = el("div", "card");
  const uName = el("input"); uName.placeholder = "新帳號（英數/._-）";
  const uPw = el("input"); uPw.type = "password"; uPw.placeholder = "臨時密碼（至少 10 字）";
  const uRole = el("select");
  for (const r of ["user", "admin"]) { const o = el("option", "", r); o.value = r; uRole.append(o); }
  create.append(el("h2", "", "新增帳號（不開放註冊）"), uName, uPw, uRole,
    btn("建立帳號", "primary", async () => {
      try {
        await apiJson("/api/admin/users", "POST", { username: uName.value.trim(), password: uPw.value, role: uRole.value });
        renderAccounts();
      } catch (e) { errBox.textContent = e.message; }
    }), errBox);
  const list = el("div", "card");
  list.append(el("h2", "", "帳號（" + users.length + "）"));
  const batchRow = el("div", "row");
  for (const [label, action] of [["批次停用（除自己）", "disable"], ["批次啟用", "enable"], ["全員強制登出（除自己）", "force-logout"]]) {
    batchRow.append(btn(label, "small", async () => {
      if (!confirm(label + "？")) return;
      try {
        const r = await apiJson("/api/admin/users/batch", "POST",
          { usernames: users.map((u) => u.username), action });
        showToast("✅ 已處理 " + r.changed + " 個帳號"); renderAccounts();
      } catch (e) { errBox.textContent = e.message; }
    }));
  }
  list.append(batchRow);
  for (const u of users) {
    const row = el("div", "row");
    row.append(el("b", "", u.username), el("span", "badge", u.role),
      ...(u.disabled ? [el("span", "badge off", "已停用")] : []),
      el("span", "muted", "最後登入 " + fmtTime(u.lastLoginAt)));
    const actions = el("div", "row");
    actions.append(
      btn(u.disabled ? "啟用" : "停用", "small", async () => {
        try { await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH", { disabled: !u.disabled }); renderAccounts(); }
        catch (e) { errBox.textContent = e.message; }
      }),
      btn(u.role === "admin" ? "降為 user" : "升為 admin", "small", async () => {
        try { await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH", { role: u.role === "admin" ? "user" : "admin" }); renderAccounts(); }
        catch (e) { errBox.textContent = e.message; }
      }),
      btn("重設密碼", "small", async () => {
        const pw = prompt("輸入 " + u.username + " 的新臨時密碼（至少 10 字）");
        if (!pw) return;
        try { await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH", { password: pw }); alert("已重設，該帳號所有登入已失效"); }
        catch (e) { errBox.textContent = e.message; }
      }),
      btn("備份配額", "small", async () => {
        const mb = prompt("輸入 " + u.username + " 的備份配額（MB，預設 10）",
          String(Math.round((u.backupQuotaBytes || 10485760) / 1048576)));
        if (mb == null) return;
        try {
          await apiJson("/api/admin/users/" + encodeURIComponent(u.username), "PATCH",
            { backupQuotaBytes: Math.round(Number(mb) * 1048576) });
          renderAccounts();
        } catch (e) { errBox.textContent = e.message; }
      }),
      btn("刪除", "small danger", async () => {
        if (!confirm("刪除帳號 " + u.username + "？其專案保留，歸管理員管理。")) return;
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
    row.append(el("span", "", t.name + " · " + t.prefix + "… · " + t.owner
      + " · " + t.scopes.join(",") + (t.revoked ? " · 已撤銷" : "")
      + (t.expiresAt ? " · 到期 " + fmtTime(t.expiresAt) : " · 永不到期")));
    if (!t.revoked) row.append(btn("撤銷", "small danger", async () => {
      if (!confirm("撤銷 token「" + t.name + "」？")) return;
      try { await api("/api/admin/tokens/" + t.id, { method: "DELETE" }); showTab("accounts"); }
      catch (e) { alert(e.message); }
    }));
    card.append(row);
  }
  const nameI = el("input"); nameI.placeholder = "token 名稱（如 Agent）";
  const ownerI = el("input"); ownerI.placeholder = "綁定帳號（如 Agent）";
  const scopeBoxes = ["projects:read", "projects:write", "projects:rollback"].map((sc) => {
    const label = el("label", "row");
    const box = el("input"); box.type = "checkbox"; box.checked = sc !== "projects:rollback"; box.value = sc;
    label.append(box, el("span", "", sc));
    return { label, box };
  });
  const out = el("div");
  card.append(el("h3", "", "建立 token"), nameI, ownerI,
    ...scopeBoxes.map((x) => x.label),
    btn("建立（明文只顯示一次）", "primary", async () => {
      try {
        const d = await apiJson("/api/admin/tokens", "POST", {
          name: nameI.value || "token", owner: ownerI.value || undefined,
          scopes: scopeBoxes.filter((x) => x.box.checked).map((x) => x.box.value),
          expiresDays: 90,
        });
        out.replaceChildren(el("p", "err", "請立即保存，關閉後不再顯示："),
          el("p", "token-out", d.token));
      } catch (e) { out.replaceChildren(el("p", "err", e.message)); }
    }), out);
  return card;
}

// ---------- 設定 ----------
function renderSettings(notice) {
  const card = el("div", "card");
  card.append(el("h2", "", "設定"),
    el("p", "muted", "帳號 " + me.username + " · 角色 " + me.role));
  const errBox = el("div", "err"); const okBox = el("div", "ok");
  if (notice) card.append(el("p", "err", notice));
  {
    const cur = el("input"); cur.type = "password"; cur.placeholder = "目前密碼"; cur.autocomplete = "current-password";
    const next = el("input"); next.type = "password"; next.placeholder = "新密碼（至少 10 字）"; next.autocomplete = "new-password";
    card.append(el("h3", "", "變更密碼"), cur, next,
      btn("變更密碼", "primary", async () => {
        try {
          await apiJson("/api/change-password", "POST", { current: cur.value, next: next.value });
          if (me.mustChangePassword) { location.reload(); return; }
          okBox.textContent = "密碼已變更，其他裝置登入已失效";
          me.mustChangePassword = false;
        } catch (e) { errBox.textContent = e.message; }
      }));
  }
  const themeBtn = btn("", "small", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next);
    themeBtn.textContent = next === "light" ? "🌙 切換深色" : "☀️ 切換淺色";
  });
  themeBtn.textContent = document.documentElement.dataset.theme === "light" ? "🌙 切換深色" : "☀️ 切換淺色";
  card.append(el("h3", "", "外觀"), themeBtn);
  card.append(errBox, okBox, el("h3", "", "登出"),
    btn("登出", "", async () => { await apiJson("/api/logout", "POST", {}).catch(() => {}); location.reload(); }));
  app.replaceChildren(card);
}





// ---------- Overlay / 長按選單 ----------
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
    item("開啟專案", () => window.open(p.url, "_blank")),
    item("複製連結", async () => { await copyText(p.url, "連結已複製"); }),
    item("QR Code", () => showQr(p)),
    item("下載 HTML", () => { location.href = "/api/projects/" + p.id + "/download"; }),
    item("加入主畫面", () => showHomeGuide(p)),
    item(p.pinned ? "取消釘選" : "釘選置頂", async () => {
      try { await apiJson("/api/projects/" + p.id, "PATCH", { pinned: !p.pinned, expectedRev: p.rev }); renderProjects(); }
      catch (e) { alert(e.message); }
    }),
    item("版本與設定", () => renderDetail(p)),
    item("刪除專案", async () => {
      if (!confirm("確定刪除「" + p.title + "」？所有版本將一併刪除。")) return;
      try { await api("/api/projects/" + p.id, { method: "DELETE" }); renderProjects(); }
      catch (e) { alert(e.message); }
    }, true),
    btn("取消", "sheet-item", () => overlay.remove()));
  overlay.append(sheet);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.append(registerOverlay(overlay));
}

// ---------- 加入主畫面引導 ----------
const isStandalone = () => navigator.standalone === true
  || matchMedia("(display-mode: standalone)").matches;
function showHomeGuide(p) {
  const overlay = el("div", "qr-overlay");
  const card = el("div", "card glass qr-card");
  card.append(el("h2", "", "加入主畫面"),
    el("p", "muted", "把「" + p.title + "」變成主畫面 App，全螢幕開啟。"));
  const steps = [
    "1. 用 Safari 開啟專案連結（下方按鈕）",
    "2. 點底部「分享」按鈕（方框加箭頭）",
    "3. 向下滑，選「加入主畫面」",
    "4. 按右上角「新增」，完成",
  ];
  for (const st of steps) card.append(el("p", "guide-step", st));
  const row = el("div", "row");
  row.append(
    btn("開啟專案連結", "primary", () => window.open(p.url, "_blank")),
    btn("知道了", "small", () => overlay.remove()));
  card.append(row);
  overlay.append(card);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.append(registerOverlay(overlay));
}

// ---------- QR Code 分享 ----------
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
      btn("下載 QR 圖", "small", () => {
        const a = el("a"); a.href = canvas.toDataURL("image/png");
        a.download = p.title + "-qr.png"; a.click();
      }),
      btn("分享連結", "small", async () => {
        if (navigator.share) { try { await navigator.share({ title: p.title, url: p.url }); } catch {} }
        else await copyText(p.url, "連結已複製");
      }),
      btn("關閉", "small", () => overlay.remove()));
    card.append(row);
  } catch (e) {
    card.append(el("p", "err", "QR 產生失敗：" + e.message),
      btn("關閉", "small", () => overlay.remove()));
  }
  overlay.append(card);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.append(registerOverlay(overlay));
}

// ---------- 備份空間 ----------
async function renderBackups() {
  app.replaceChildren(skeletonCards());
  let d;
  try { d = await api("/api/backups"); }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const pct = Math.min(100, d.usedBytes / d.quotaBytes * 100);
  const head = el("div", "card");
  const gauge = el("div", "gauge"); const fill = el("div");
  fill.style.width = Math.max(pct, 0.5) + "%"; gauge.append(fill);
  head.append(el("h2", "", "個人備份空間"), gauge,
    el("p", "muted", fmtBytes(d.usedBytes) + " / " + fmtBytes(d.quotaBytes) +
      "（" + pct.toFixed(1) + "%，gzip 壓縮後計）· 共 " + d.backups.length + " 個備份"),
    el("p", "muted", "在專案詳情頁按「備份此專案」建立快照。"));
  const errBox = el("div", "err");
  const cards = [head, errBox];
  if (!d.backups.length) cards.push(el("div", "card", "尚無備份。"));
  for (const b of d.backups) {
    const card = el("div", "card");
    card.append(el("h2", "", b.title),
      el("p", "muted", "v" + b.version + (b.includeVersions ? "（含全部版本）" : "") +
        " · " + fmtTime(b.createdAt) + " · " + fmtBytes(b.storedBytes) +
        "（原始 " + fmtBytes(b.rawBytes) + "）" + (b.note ? " · " + b.note : "")));
    const row = el("div", "row");
    row.append(
      btn("還原成新專案", "small", async () => {
        if (!confirm("把「" + b.title + "」v" + b.version + " 還原成新專案（新連結）？")) return;
        try {
          const r = await apiJson("/api/backups/" + b.id + "/restore", "POST", { mode: "new" });
          alert("已還原：" + r.project.url); showTab("projects");
        } catch (e) { errBox.textContent = e.message; }
      }),
      btn("覆蓋原連結", "small", async () => {
        if (!confirm("把備份內容作為新版本覆蓋原專案同連結？版本歷史保留，可再回滾。")) return;
        try {
          const cur = (await api("/api/projects/" + b.projectId)).project;
          const r = await apiJson("/api/backups/" + b.id + "/restore", "POST",
            { mode: "overwrite", expectedRev: cur.rev });
          alert("已覆蓋，目前 v" + r.project.currentVersion + "：" + r.project.url);
        } catch (e) { errBox.textContent = e.message; }
      }),
      btn("下載", "small", () => { location.href = "/api/backups/" + b.id + "/download"; }),
      btn("刪除", "small danger", async () => {
        if (!confirm("刪除此備份？")) return;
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
  card.append(el("h2", "", "備份空間用量"));
  try {
    const d = await api("/api/admin/backups");
    card.append(el("p", "muted", "總用量 " + fmtBytes(d.totalUsedBytes) +
      " · 已承諾配額 " + fmtBytes(d.totalCommittedBytes) + "（帳號數 × 各自配額）"),
      ...d.users.map((u) => el("div", "row",
        u.username + "：" + fmtBytes(u.usedBytes) + " / " + fmtBytes(u.quotaBytes) +
        "（" + u.backups + " 個備份）")));
  } catch (e) { card.append(el("p", "err", e.message)); }
  return card;
}


async function systemBackupCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "全系統備份"));
  try {
    const d = await api("/api/admin/system-backup");
    card.append(el("p", "muted", d.last
      ? "上次備份到私人 GitHub repo：" + fmtTime(d.last.at) + " · " + d.last.keyCount +
        " keys · " + fmtBytes(d.last.bytes) + " · commit " + String(d.last.commit || "").slice(0, 8)
      : "尚未備份到私人 GitHub repo。跟 Agent 說「備份到 GitHub」即可執行加密備份。"));
  } catch (e) { card.append(el("p", "err", e.message)); }
  card.append(btn("下載全量備份 JSON（未加密，妥善保管）", "small", async () => {
    const password = prompt("匯出全系統備份需重新輸入管理員密碼：");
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

// ---------- 維護模式 ----------
function renderMaintenance() {
  tabsEl.hidden = true; fab.hidden = true;
  const card = el("div", "card glass maint-wrap");
  card.append(el("div", "maint-gear", "⚙️"), el("h2", "", "系統維護中"),
    el("p", "", (maint && maint.message) || "系統維護中，請稍後再試"),
    el("p", "muted", maint && maint.endsAt ? "預計恢復：" + fmtTime(maint.endsAt) : "恢復時間未定"),
    el("p", "muted", maint && maint.contentMaintenance
      ? "影響範圍：後台與已發布 App 暫時無法開啟" : "影響範圍：後台暫時無法使用，已發布 App 不受影響"),
    el("p", "muted", "此頁會自動重試…"));
  const timer = setTimeout(() => location.reload(), 30000);
  const retry = btn("立即重試", "primary", () => { clearTimeout(timer); location.reload(); });
  const adminLogin = btn("管理員登入", "small", () => { clearTimeout(timer); renderLogin(); });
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
  const close = btn("✕", "small notice-close", async () => {
    overlay.remove();
    if (notice.version !== "preview") showToast("📢 已讀通知：" + notice.title);
    try { await apiJson("/api/notice/seen", "POST", { version: notice.version }); } catch {}
  });
  card.append(close, el("h2", "", "📢 " + notice.title),
    el("p", "notice-body", notice.body),
    btn("知道了", "primary", () => close.click()));
  overlay.append(card);
  document.body.append(overlay);
}
async function noticeCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "登入通知"));
  let cfg = null;
  try { cfg = (await api("/api/admin/notice")).notice; } catch (e) {
    card.append(el("p", "err", e.message)); return card;
  }
  const enabled = el("input"); enabled.type = "checkbox"; enabled.checked = !!(cfg && cfg.enabled);
  const enLabel = el("label", "row"); enLabel.append(enabled, el("span", "", "啟用登入通知彈窗"));
  const title = el("input"); title.placeholder = "通知標題"; title.value = cfg ? cfg.title : "";
  const body = el("textarea"); body.rows = 4; body.placeholder = "通知內容";
  body.value = cfg ? cfg.body : "";
  const starts = el("input"); starts.type = "datetime-local";
  if (cfg && cfg.startsAt) {
    const d = new Date(cfg.startsAt);
    starts.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const msg = el("p", "muted");
  card.append(enLabel, el("label", "", "標題"), title,
    el("label", "", "內容"), body,
    el("label", "", "生效時間（選填，留空立即生效）"), starts,
    btn("儲存通知", "primary", async () => {
      try {
        await apiJson("/api/admin/notice", "PUT", {
          enabled: enabled.checked, title: title.value, body: body.value,
          startsAt: starts.value ? new Date(starts.value).toISOString() : null,
        });
        msg.textContent = "已儲存，使用者下次登入將看到彈窗（已讀者因版本更新會再看到）。";
        showToast("✅ 登入通知已儲存");
      } catch (e) { msg.textContent = e.message; }
    }),
    btn("預覽", "small", () => showNotice({ title: title.value || "（標題）",
      body: body.value || "（內容）", version: "preview" })),
    msg);
  return card;
}

async function maintenanceCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "系統維護模式"));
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
  const sw = mkSwitch("開啟維護模式（一般使用者看到維護畫面，API 回 503）", cfg.enabled);
  const swContent = mkSwitch("同時暫停已發布 App（內容端也顯示維護頁）", cfg.contentMaintenance);
  const msg = el("textarea"); msg.rows = 2; msg.maxLength = 500;
  msg.placeholder = "維護訊息（顯示在維護畫面）"; msg.value = cfg.message || "";
  const starts = el("input"); starts.type = "datetime-local";
  const ends = el("input"); ends.type = "datetime-local";
  const toLocal = (iso) => iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  starts.value = toLocal(cfg.startsAt); ends.value = toLocal(cfg.endsAt);
  card.append(sw.row, swContent.row, el("label", "", "維護訊息"), msg,
    el("label", "", "排程開始（選填，留空立即）"), starts,
    el("label", "", "預計恢復（選填）"), ends, errBox, okBox,
    btn("儲存維護設定", "primary", async () => {
      try {
        const d = await apiJson("/api/admin/maintenance", "PUT", {
          enabled: sw.box.checked, contentMaintenance: swContent.box.checked,
          message: msg.value.trim(),
          startsAt: starts.value ? new Date(starts.value).toISOString() : null,
          endsAt: ends.value ? new Date(ends.value).toISOString() : null,
        });
        okBox.textContent = d.active ? "已儲存，維護模式生效中（約 60 秒全球生效）" : "已儲存，維護模式未生效";
        errBox.textContent = "";
      } catch (e) { errBox.textContent = e.message; }
    }),
    el("p", "muted", "管理員登入後可繞過維護模式；開關約 60 秒內全球生效。"));
  if (cfg.enabled || maintActive) {
    const endBtn = btn("結束維護模式", "primary", async () => {
      if (!confirm("確定結束維護模式？一般使用者將可立即存取後台。")) return;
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
</script>
</body></html>`;
