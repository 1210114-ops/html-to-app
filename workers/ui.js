// Admin + upload SPA. All DOM built with textContent/createElement (no innerHTML).
// Served with a per-request CSP nonce; no unsafe-inline.
export function renderPage(nonce, config) {
  return PAGE.replaceAll("__NONCE__", nonce)
    .replace("__CONFIG__", JSON.stringify(config).replaceAll("<", "\\u003c"));
}

const PAGE = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>HTML-to-App 管理</title>
<style nonce="__NONCE__">
:root{--bg:#0B0E14;--panel:#131824;--panel2:#1A2130;--line:#232C3F;--text:#E8EDF7;--muted:#8B96AD;--accent:#4C8DFF;--danger:#FF5C5C;--ok:#3ECF8E;--warn:#FFB340}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;font-family:-apple-system,"PingFang TC",sans-serif;background:var(--bg);color:var(--text)}
header{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:10px;padding:14px 16px;padding-top:calc(14px + env(safe-area-inset-top));background:rgba(11,14,20,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
header h1{font-size:18px;margin:0}
header .who{margin-left:auto;color:var(--muted);font-size:13px}
main{max-width:880px;margin:0 auto;padding:16px 16px 110px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:12px}
input,select,textarea{width:100%;font-size:16px;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--panel2);color:var(--text);margin:6px 0}
label{font-size:13px;color:var(--muted);display:block;margin-top:10px}
button{font-size:15px;padding:11px 16px;border-radius:12px;border:1px solid var(--line);background:var(--panel2);color:var(--text);cursor:pointer}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600;width:100%}
button.danger{color:var(--danger)}button.small{padding:7px 11px;font-size:13px;border-radius:9px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.muted{color:var(--muted);font-size:13px}.err{color:var(--danger);font-size:14px;min-height:20px}
.ok{color:var(--ok)}a{color:var(--accent);word-break:break-all}
.proj{display:flex;gap:14px;align-items:center}
.proj img{width:56px;height:56px;border-radius:14px;flex:0 0 auto;background:var(--panel2)}
.proj .grow{flex:1;min-width:0}.proj .title{font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.badge{font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
.badge.off{color:var(--warn);border-color:var(--warn)}
nav.tabs{position:fixed;left:0;right:0;bottom:0;z-index:10;display:flex;background:rgba(19,24,36,.97);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
nav.tabs button{flex:1;background:none;border:none;color:var(--muted);padding:12px 4px;font-size:13px;border-radius:0}
nav.tabs button.active{color:var(--accent);font-weight:700}
#fab{position:fixed;right:18px;bottom:calc(84px + env(safe-area-inset-bottom));width:58px;height:58px;border-radius:50%;background:var(--accent);color:#fff;font-size:28px;border:none;box-shadow:0 8px 24px rgba(76,141,255,.45);z-index:11}
.gauge{height:12px;border-radius:999px;background:var(--panel2);overflow:hidden}
.gauge>div{height:100%;background:linear-gradient(90deg,var(--accent),#7AB0FF);border-radius:999px}
.stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.stat{background:var(--panel2);border-radius:14px;padding:14px}.stat b{font-size:22px;display:block}
.timeline{border-left:2px solid var(--line);margin-left:8px;padding-left:18px}
.timeline .ver{position:relative;padding:10px 0}
.timeline .ver::before{content:"";position:absolute;left:-25px;top:16px;width:12px;height:12px;border-radius:50%;background:var(--panel2);border:2px solid var(--muted)}
.timeline .ver.current::before{background:var(--accent);border-color:var(--accent)}
h2{font-size:17px;margin:4px 0 12px}h3{font-size:15px;margin:16px 0 8px}
@media(min-width:760px){nav.tabs{left:50%;transform:translateX(-50%);max-width:880px;border:1px solid var(--line);border-bottom:none;border-radius:16px 16px 0 0}}
</style></head>
<body>
<header><h1>HTML-to-App</h1><span class="badge" id="role-badge" hidden></span><span class="who" id="who"></span></header>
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

async function boot() {
  try { me = (await api("/api/me")).principal; }
  catch { return renderLogin(); }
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
  const defs = [["projects", "📱 專案"], ["upload", "⬆️ 上傳"]];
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
  ({ projects: renderProjects, upload: renderUpload, overview: renderOverview,
     accounts: renderAccounts, settings: () => renderSettings() })[id]();
  window.scrollTo(0, 0);
}

// ---------- 登入 / 初始設定 ----------
async function renderLogin() {
  tabsEl.hidden = true; fab.hidden = true;
  const status = await api("/api/bootstrap-status").catch(() => ({}));
  const card = el("div", "card");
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
  const actions = el("div", "row");
  const open = btn("開啟", "small", () => window.open(p.url, "_blank"));
  const copy = btn("複製連結", "small", async () => { await navigator.clipboard.writeText(p.url); copy.textContent = "已複製"; });
  const detail = btn("版本", "small", () => renderDetail(p));
  actions.append(open, copy, detail);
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
  app.replaceChildren(card, auditCard);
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

boot();
</script>
</body></html>`;
