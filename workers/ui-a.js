export const PAGE_A = `<!DOCTYPE html>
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


`;
