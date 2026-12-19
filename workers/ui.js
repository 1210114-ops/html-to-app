// Admin + upload SPA. All DOM built with textContent/createElement (no innerHTML).
// Served with a per-request CSP nonce; no unsafe-inline.
export function renderPage(nonce, config) {
  return PAGE.replaceAll("__NONCE__", nonce)
    .replace("__CONFIG__", JSON.stringify(config).replaceAll("<", "\\u003c"));
}

const PAGE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070A12">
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
input,select,textarea{width:100%;font-size:16px;padding:13px 14px;border-radius:16px;border:1px solid var(--line);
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
.proj{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.proj img{width:56px;height:56px;border-radius:16px;flex:0 0 auto;background:rgba(255,255,255,.08);box-shadow:var(--hi)}
.proj .grow{flex:1 1 180px;min-width:0}
.proj .grow .muted{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.proj .actions{flex:1 1 100%;display:flex;gap:8px;flex-wrap:wrap}.proj .title{font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.badge{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted);background:rgba(255,255,255,.06)}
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
.stat{background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.04));border:1px solid var(--line);border-radius:18px;padding:14px;box-shadow:var(--hi)}
.stat b{font-size:22px;display:block}
.timeline{border-left:2px solid var(--line);margin-left:8px;padding-left:18px}
.timeline .ver{position:relative;padding:10px 0}
.timeline .ver::before{content:"";position:absolute;left:-25px;top:16px;width:12px;height:12px;border-radius:50%;background:#1A2130;border:2px solid var(--muted)}
.timeline .ver.current::before{background:var(--accent);border-color:var(--accent)}
h2{font-size:17px;margin:4px 0 12px}h3{font-size:15px;margin:16px 0 8px}
.banner{margin:12px 14px 0;padding:12px 16px;border-radius:18px;color:#FFD9A0;font-size:14px;
background:rgba(255,179,64,.14);border:1px solid rgba(255,179,64,.45);box-shadow:var(--hi);
-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%)}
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
</style></head>
<body>
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
<header><h1>HTML-to-App</h1><span class="badge" id="role-badge" hidden></span><span class="who" id="who"></span></header>
<div id="banner"></div>
<main id="app"></main>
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
  const r = await fetch(path, { ...opts, headers: { "x-requested-with": "fetch", ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data.error && data.error.message) || ("HTTP " + r.status));
  return data;
}
const apiJson = (path, method, body) => api(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
const fmtBytes = (n) => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
const fmtTime = (s) => s ? new Date(s).toLocaleString("zh-TW", { hour12: false }) : "-";

let maint = null;
async function boot() {
  const status = await api("/api/bootstrap-status").catch(() => ({}));
  maint = status.maintenance || null;
  try { me = (await api("/api/me")).principal; }
  catch {
    if (maint && maint.active && !status.needsSetup) return renderMaintenance();
    return renderLogin(status);
  }
  if (maint && maint.active && me.role !== "admin") return renderMaintenance();
  if (maint && maint.active && me.role === "admin") {
    const b = el("div", "banner", "⚠️ 維護模式開啟中：一般使用者目前無法存取後台，記得維護完到總覽關閉。");
    document.getElementById("banner").replaceChildren(b);
  }
  document.getElementById("who").textContent = me.username;
  const badge = document.getElementById("role-badge");
  badge.hidden = false; badge.textContent = me.legacy ? "舊密碼" : me.role;
  renderTabs();
  if (me.mustChangePassword) return renderSettings("首次登入請先變更密碼");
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
  for (const b of tabsEl.children) b.className = b.dataset.tab === id ? "active" : "";
  ({ projects: renderProjects, upload: renderUpload, backups: renderBackups, overview: renderOverview,
     accounts: renderAccounts, settings: () => renderSettings() })[id]();
  window.scrollTo(0, 0);
}

// ---------- 登入 / 初始設定 ----------
async function renderLogin(status) {
  tabsEl.hidden = true; fab.hidden = true;
  status = status || await api("/api/bootstrap-status").catch(() => ({}));
  const card = el("div", "card glass login-wrap");
  if (status.needsSetup) {
    card.append(el("h2", "", "建立第一個管理員帳號"),
      el("p", "muted", "用現有上傳密碼驗證身分，建立後即以帳號密碼登入。帳號只能由管理員在後台新增，不開放註冊。"));
    const legacy = el("input"); legacy.type = "password"; legacy.placeholder = "現有上傳密碼"; legacy.autocomplete = "current-password";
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
    card.append(user, pw, errBox, btn("登入", "primary", doLogin));
    if (status.legacyEnabled) {
      const legacyPw = el("input"); legacyPw.type = "password"; legacyPw.placeholder = "舊上傳密碼（遷移期）";
      card.append(el("h3", "", "舊密碼登入"), legacyPw, btn("以舊密碼登入", "", async () => {
        try { await apiJson("/login", "POST", { password: legacyPw.value }); boot(); }
        catch (e) { errBox.textContent = e.message; }
      }));
    }
  }
  app.replaceChildren(card);
}

// ---------- 專案清單 ----------
async function renderProjects() {
  app.replaceChildren(el("p", "muted", "載入中…"));
  try { projects = (await api("/api/projects")).projects; }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const search = el("input"); search.placeholder = "🔍 搜尋專案名稱或擁有者";
  const list = el("div");
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = projects.filter((p) => !q || p.title.toLowerCase().includes(q) || (p.owner || "").toLowerCase().includes(q));
    list.replaceChildren(...(rows.length ? rows.map(projectCard) : [el("div", "card", "尚無專案，點右下 ＋ 上傳第一個 HTML。")]));
  };
  search.oninput = draw;
  app.replaceChildren(el("h2", "", "專案（" + projects.length + "）"), search, list);
  draw();
}
function projectCard(p) {
  const card = el("div", "card proj");
  const img = el("img"); img.src = p.iconUrl; img.alt = "";
  const grow = el("div", "grow");
  const titleRow = el("div", "row");
  titleRow.append(el("span", "title", p.title));
  if (p.disabled) titleRow.append(el("span", "badge off", "已停用"));
  grow.append(titleRow, el("div", "muted",
    "v" + p.currentVersion + " · " + fmtBytes(p.size) + " · " + (p.owner || "舊專案") + " · " + fmtTime(p.updatedAt)));
  const actions = el("div", "actions");
  const open = btn("開啟", "small", () => window.open(p.url, "_blank"));
  const copy = btn("複製連結", "small", async () => { await navigator.clipboard.writeText(p.url); copy.textContent = "已複製"; });
  const detail = btn("版本", "small", () => renderDetail(p));
  const dl = btn("下載 HTML", "small", () => { location.href = "/api/projects/" + p.id + "/download"; });
  actions.append(open, copy, dl, detail);
  card.append(img, grow, actions);
  return card;
}

// ---------- 專案詳情 / 版本 ----------
async function renderDetail(p) {
  app.replaceChildren(el("p", "muted", "載入中…"));
  let d;
  try { d = await api("/api/projects/" + p.id); }
  catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const proj = d.project;
  const head = el("div", "card");
  const img = el("img"); img.src = proj.iconUrl; img.width = 56; img.height = 56; img.style.borderRadius = "14px";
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
    btn("備份此專案", "small", async () => {
      const includeVersions = confirm("備份「" + proj.title + "」到個人備份空間（10MB 配額）？\\n按確定 = 含全部版本；按取消 = 只備目前版本。");
      try {
        const d = await apiJson("/api/backups", "POST", { projectId: proj.id, includeVersions });
        alert("備份完成，用量 " + fmtBytes(d.usedBytes) + " / " + fmtBytes(d.quotaBytes));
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
  tl.append(el("h2", "", "版本歷史（保留最近 10 版）"));
  const timeline = el("div", "timeline");
  for (const v of [...d.versions].reverse()) {
    const row = el("div", "ver" + (v.current ? " current" : ""));
    row.append(el("div", "", "v" + v.v + (v.current ? "（目前版本）" : "") + (v.note ? " · " + v.note : "")),
      el("div", "muted", fmtTime(v.createdAt) + " · " + fmtBytes(v.size) + " · " + (v.by || "-") + " · sha " + (v.sha256 || "").slice(0, 8)));
    if (!v.current) row.append(btn("回滾到此版", "small", async () => {
      if (!confirm("回滾到 v" + v.v + "？連結不變，內容換回該版。")) return;
      try { await apiJson("/api/projects/" + proj.id + "/rollback", "POST", { version: v.v, expectedRev: proj.rev }); renderDetail(proj); }
      catch (e) { errBox.textContent = e.message; }
    }));
    timeline.append(row);
  }
  tl.append(timeline);
  app.replaceChildren(head, tl);
}

// ---------- 上傳 ----------
async function renderUpload(target) {
  if (!projects.length) projects = (await api("/api/projects").catch(() => ({ projects: [] }))).projects;
  const card = el("div", "card");
  card.append(el("h2", "", target ? "更新「" + target.title + "」" : "上傳 HTML"));
  const select = el("select");
  const optNew = el("option", "", "＋ 新專案"); optNew.value = "";
  select.append(optNew, ...projects.map((p) => {
    const o = el("option", "", "更新：" + p.title + "（v" + p.currentVersion + "）");
    o.value = p.id; o.dataset.rev = p.rev; return o;
  }));
  if (target) select.value = target.id;
  const file = el("input"); file.type = "file"; file.accept = ".html,.htm,text/html";
  const title = el("input"); title.placeholder = "自訂名稱（選填，留空用 <title>）";
  const note = el("input"); note.placeholder = "版本備註（選填）";
  const icon = el("input"); icon.type = "file"; icon.accept = "image/*";
  const bg = el("input"); bg.type = "color"; bg.value = "#111111"; bg.style.width = "80px";
  const prev = el("img"); prev.width = 72; prev.height = 72; prev.style.borderRadius = "16px"; prev.hidden = true;
  const out = el("div"); const errBox = el("div", "err");
  let iconBlobs = null;
  async function normalizeIcon(f, bgColor) {
    const bmp = await createImageBitmap(f).catch(() => null);
    let img = bmp;
    if (!img) img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
    const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2;
    const make = (size) => new Promise((r) => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d"); x.fillStyle = bgColor; x.fillRect(0, 0, size, size);
      x.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      c.toBlob(r, "image/png");
    });
    return { icon180: await make(180), icon512: await make(512) };
  }
  const refreshIcon = async () => {
    const f = icon.files[0];
    if (!f) { iconBlobs = null; prev.hidden = true; return; }
    try {
      iconBlobs = await normalizeIcon(f, bg.value);
      prev.src = URL.createObjectURL(iconBlobs.icon180); prev.hidden = false;
    } catch { iconBlobs = null; prev.hidden = true; errBox.textContent = "圖標讀取失敗，請改選 JPG/PNG"; }
  };
  icon.onchange = refreshIcon; bg.onchange = refreshIcon;
  const go = btn(target ? "上傳新版" : "上傳並產生連結", "primary", async () => {
    errBox.textContent = ""; out.replaceChildren();
    if (!file.files[0]) { errBox.textContent = "請先選擇 HTML 檔案"; return; }
    go.disabled = true; go.textContent = "上傳中…";
    try {
      const fd = new FormData();
      fd.append("file", file.files[0]);
      if (select.value) {
        fd.append("projectId", select.value);
        fd.append("expectedRev", select.selectedOptions[0].dataset.rev || "");
      }
      if (title.value.trim()) fd.append("title", title.value.trim());
      if (note.value.trim()) fd.append("note", note.value.trim());
      if (iconBlobs) { fd.append("icon180", iconBlobs.icon180, "icon.png"); fd.append("icon512", iconBlobs.icon512, "icon-512.png"); }
      const d = await api("/upload", { method: "POST", body: fd });
      const link = el("a", "", d.url); link.href = d.url; link.target = "_blank";
      out.append(el("p", "ok", "完成（v" + d.version + "）："), link,
        el("p", "muted", "用 Safari 開啟後，分享 → 加入主畫面。" +
          (d.warnings && d.warnings.length ? " 警告：引用本機相對路徑（" + d.warnings.join(", ") + "），單檔無法包含。" : "")));
      projects = [];
    } catch (e) { errBox.textContent = e.message; }
    go.disabled = false; go.textContent = target ? "上傳新版" : "上傳並產生連結";
  });
  card.append(el("label", "", "目標"), select,
    el("label", "", "HTML 檔案（上限 2MB）"), file,
    el("label", "", "名稱"), title,
    el("label", "", "版本備註"), note,
    el("label", "", "自訂圖標（選填，更新時留空沿用舊圖標）"), icon,
    el("label", "", "圖標背景色"), bg, prev, errBox, go, out);
  app.replaceChildren(card);
}

// ---------- 總覽 ----------
async function renderOverview() {
  app.replaceChildren(el("p", "muted", "載入中…"));
  let s, audit;
  try {
    s = (await api("/api/admin/stats")).stats;
    audit = (await api("/api/admin/audit")).events;
  } catch (e) { app.replaceChildren(el("p", "err", e.message)); return; }
  const pct = Math.min(100, s.totalBytes / s.quotaBytes * 100);
  const card = el("div", "card");
  const gauge = el("div", "gauge"); const fill = el("div"); fill.style.width = Math.max(pct, 0.5) + "%"; gauge.append(fill);
  const grid = el("div", "stat-grid");
  for (const [label, value] of [["專案", s.projects], ["版本總數", s.versions],
      ["HTML 總量", fmtBytes(s.htmlBytes)], ["圖標總量", fmtBytes(s.iconBytes)]]) {
    const st = el("div", "stat"); st.append(el("b", "", String(value)), el("span", "muted", label)); grid.append(st);
  }
  card.append(el("h2", "", "儲存空間"), gauge,
    el("p", "muted", fmtBytes(s.totalBytes) + " / 1 GB（" + pct.toFixed(2) + "%）· " + s.note), grid,
    el("h3", "", "各使用者用量"),
    ...Object.entries(s.byOwner).map(([o, b]) => el("div", "row", o + "：" + fmtBytes(b))));
  const auditCard = el("div", "card");
  auditCard.append(el("h2", "", "最近活動"),
    ...(audit.length ? audit.map((e) => el("div", "muted", fmtTime(e.at) + " · " + e.actor + " · " + e.action)) : [el("p", "muted", "尚無紀錄")]));
  app.replaceChildren(card, await adminBackupsCard(), await systemBackupCard(), await maintenanceCard(), auditCard);
}

// ---------- 帳號管理 ----------
async function renderAccounts() {
  app.replaceChildren(el("p", "muted", "載入中…"));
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
  app.replaceChildren(create, list);
}

// ---------- 設定 ----------
function renderSettings(notice) {
  const card = el("div", "card");
  card.append(el("h2", "", "設定"),
    el("p", "muted", "帳號 " + me.username + " · 角色 " + me.role + (me.legacy ? "（舊密碼登入，請儘快建立管理員帳號）" : "")));
  const errBox = el("div", "err"); const okBox = el("div", "ok");
  if (notice) card.append(el("p", "err", notice));
  if (!me.legacy) {
    const cur = el("input"); cur.type = "password"; cur.placeholder = "目前密碼"; cur.autocomplete = "current-password";
    const next = el("input"); next.type = "password"; next.placeholder = "新密碼（至少 10 字）"; next.autocomplete = "new-password";
    card.append(el("h3", "", "變更密碼"), cur, next,
      btn("變更密碼", "primary", async () => {
        try {
          await apiJson("/api/change-password", "POST", { current: cur.value, next: next.value });
          okBox.textContent = "密碼已變更，其他裝置登入已失效";
          me.mustChangePassword = false;
        } catch (e) { errBox.textContent = e.message; }
      }));
  }
  card.append(errBox, okBox, el("h3", "", "登出"),
    btn("登出", "", async () => { await apiJson("/api/logout", "POST", {}).catch(() => {}); location.reload(); }));
  app.replaceChildren(card);
}


// ---------- 備份空間 ----------
async function renderBackups() {
  app.replaceChildren(el("p", "muted", "載入中…"));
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
          const r = await apiJson("/api/backups/" + b.id + "/restore", "POST", { mode: "overwrite" });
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
  card.append(btn("下載全量備份 JSON（未加密，妥善保管）", "small",
    () => { location.href = "/api/admin/system-backup/export"; }));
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
  const retry = btn("立即重試", "primary", () => location.reload());
  const adminLogin = btn("管理員登入", "small", () => renderLogin());
  card.append(retry, el("p", ""), adminLogin);
  app.replaceChildren(card);
  setTimeout(() => location.reload(), 30000);
}

async function maintenanceCard() {
  const card = el("div", "card");
  card.append(el("h2", "", "系統維護模式"));
  let cfg;
  try { cfg = (await api("/api/admin/maintenance")).maintenance; }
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
  if (cfg.enabled) {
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

boot();
</script>
</body></html>`;
