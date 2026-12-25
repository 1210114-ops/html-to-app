// Local test harness: mock KV, exercise both workers end to end (v2.5.1.0).
import upload from "../workers/upload.js";
import apps from "../workers/apps.js";

const store = new Map();
const KV = {
  async get(k, type) {
    if (!store.has(k)) return null;
    const v = store.get(k);
    if (type === "arrayBuffer") {
      if (v instanceof Uint8Array) return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
      const bytes = new TextEncoder().encode(String(v));
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }
    return v;
  },
  async put(k, v) { store.set(k, v); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "", limit = 1000, cursor } = {}) {
    const all = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? Number(cursor) : 0;
    const keys = all.slice(start, start + limit).map((name) => ({ name }));
    const done = start + limit >= all.length;
    return { keys, list_complete: done, ...(done ? {} : { cursor: String(start + limit) }) };
  },
};
const env = {
  APPS_KV: KV, UPLOAD_PASSWORD: "test-password", PASSWORD_PEPPER: "test-pepper",
APPS_ORIGIN: "https://html-apps.example.workers.dev",
};
let pass = 0, fail = 0;
function check(name, cond) { console.log((cond ? "PASS" : "FAIL") + " " + name); cond ? pass++ : fail++; }
const H = { "x-requested-with": "fetch" };
const post = (path, body, cookie, extra = {}) => upload.fetch(new Request("https://u" + path, {
  method: "POST", headers: { ...H, "content-type": "application/json", ...(cookie ? { cookie } : {}), ...extra },
  body: JSON.stringify(body),
}), env);
const get = (path, cookie) => upload.fetch(new Request("https://u" + path,
  { headers: cookie ? { cookie } : {} }), env);
const cookieOf = (res) => (res.headers.get("set-cookie") || "").split(";")[0];
const htmlFile = (title, body = "hi") =>
  new File([`<html><head><title>${title}</title></head><body>${body}</body></html>`], "t.html", { type: "text/html" });
async function uploadFile(cookie, file, fields = {}) {
  const fd = new FormData(); fd.append("file", file);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return upload.fetch(new Request("https://u/upload",
    { method: "POST", body: fd, headers: { ...H, cookie } }), env);
}
function fakePng(size) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 0);
  b.set([73, 72, 68, 82], 12);
  const dv = new DataView(b.buffer); dv.setUint32(16, size); dv.setUint32(20, size);
  return b;
}

// --- health / page / CSP ---
check("upload healthz", (await upload.fetch(new Request("https://u/healthz"), env)).status === 200);
check("apps healthz", (await apps.fetch(new Request("https://a/healthz"), env)).status === 200);
check("probe page", (await apps.fetch(new Request("https://a/probe"), env)).status === 200);
const page = await upload.fetch(new Request("https://u/"), env);
const pageText = await page.text();
const csp = page.headers.get("content-security-policy") || "";
check("CSP nonce, no unsafe-inline", csp.includes("nonce-") && !csp.includes("unsafe-inline"));
check("page has no innerHTML", !pageText.includes("innerHTML"));
const scriptMatches = [...pageText.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)];
const scriptBody = scriptMatches[scriptMatches.length - 1][1];
let scriptParses = true;
try { new Function(scriptBody); } catch { scriptParses = false; }
check("page script parses (no syntax error)", scriptParses);
check("QR code UI present", pageText.includes("showQr") && pageText.includes("QR Code"));
check("end maintenance button present", pageText.includes("結束維護模式"));
check("hidden override CSS present", pageText.includes("[hidden]{display:none!important}"));
check("page visual spec colors", pageText.includes("#070A12") && pageText.includes("#4C8DFF"));
check("admin page served", (await upload.fetch(new Request("https://u/admin"), env)).status === 200);

// --- bootstrap / setup ---
const boot0 = await (await get("/api/bootstrap-status")).json();
check("needsSetup initially", boot0.needsSetup === true && boot0.legacyEnabled === false);
check("setup wrong legacy pw 401", (await post("/api/setup",
  { legacyPassword: "no", username: "admin", password: "admin-pass-123" })).status === 401);
check("setup short password 400", (await post("/api/setup",
  { legacyPassword: "test-password", username: "admin", password: "short" })).status === 400);
check("setup bad username 400", (await post("/api/setup",
  { legacyPassword: "test-password", username: "a b!", password: "admin-pass-123" })).status === 400);
const setup = await post("/api/setup",
  { legacyPassword: "test-password", username: "admin", password: "admin-pass-123" });
check("setup creates admin + session", setup.status === 200 && /__Host-session=/.test(setup.headers.get("set-cookie") || ""));
const adminCookie = cookieOf(setup);
check("setup second time 403", (await post("/api/setup",
  { legacyPassword: "test-password", username: "admin2", password: "admin-pass-123" })).status === 403);
check("needsSetup false after", (await (await get("/api/bootstrap-status")).json()).needsSetup === false);
const me = await (await get("/api/me", adminCookie)).json();
check("me is admin", me.principal.username === "admin" && me.principal.role === "admin");
check("me unauth 401", (await get("/api/me")).status === 401);

// --- login / rate limit / CSRF ---
check("login wrong pw 401 generic", (await post("/api/login", { username: "admin", password: "nope-nope" })).status === 401);
check("login unknown user 401 generic", (await post("/api/login", { username: "ghost", password: "nope-nope" })).status === 401);
const login = await post("/api/login", { username: "admin", password: "admin-pass-123" });
check("login ok", login.status === 200);
check("login without CSRF header 403", (await upload.fetch(new Request("https://u/api/login", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "admin-pass-123" }) }), env)).status === 403);
check("login cross-origin 403", (await post("/api/login",
  { username: "admin", password: "admin-pass-123" }, null, { origin: "https://evil.example" })).status === 403);
for (let i = 0; i < 5; i++) await post("/api/login", { username: "victim", password: "bad-password" });
check("rate limit locks after 5 fails", (await post("/api/login",
  { username: "victim", password: "bad-password" })).status === 429);

// --- legacy login removed (2.3.0) ---
check("legacy login route gone 404", (await post("/login", { password: "test-password" })).status === 404);
check("legacy cookie not accepted", (await upload.fetch(new Request("https://u/api/me",
  { headers: { cookie: "__Host-upload_auth=whatever" } }), env)).status === 401);

// --- account management ---
check("admin creates user", (await post("/api/admin/users",
  { username: "alice", password: "alice-pass-123", role: "user" }, adminCookie)).status === 200);
check("duplicate user 409", (await post("/api/admin/users",
  { username: "alice", password: "alice-pass-123", role: "user" }, adminCookie)).status === 409);
check("create user bad role 400", (await post("/api/admin/users",
  { username: "bob", password: "bob-pass-12345", role: "root" }, adminCookie)).status === 400);
const aliceLogin = await post("/api/login", { username: "alice", password: "alice-pass-123" });
const aliceCookie = cookieOf(aliceLogin);
check("alice login mustChangePassword", (await aliceLogin.clone().json()).principal.mustChangePassword === true);
check("user cannot list accounts 403", (await get("/api/admin/users", aliceCookie)).status === 403);
check("user cannot create account 403", (await post("/api/admin/users",
  { username: "mallory", password: "mallory-pass-1", role: "admin" }, aliceCookie)).status === 403);
check("user cannot stats 403", (await get("/api/admin/stats", aliceCookie)).status === 403);
const users = await (await get("/api/admin/users", adminCookie)).json();
check("admin lists users without hashes", users.users.length === 2 && !JSON.stringify(users).includes("PBKDF2"));

// change password revokes other sessions
const aliceLogin2 = await post("/api/login", { username: "alice", password: "alice-pass-123" });
const aliceCookie2 = cookieOf(aliceLogin2);
check("change password wrong current 401", (await post("/api/change-password",
  { current: "nope", next: "alice-new-pass-1" }, aliceCookie)).status === 401);
const changed = await post("/api/change-password",
  { current: "alice-pass-123", next: "alice-new-pass-1" }, aliceCookie);
check("change password ok", changed.status === 200);
const aliceCookieNew = cookieOf(changed);
check("old session revoked after pw change", (await get("/api/me", aliceCookie2)).status === 401);
check("new session works", (await get("/api/me", aliceCookieNew)).status === 200);

// disable / enable / guards
check("disable alice", (await upload.fetch(new Request("https://u/api/admin/users/alice", {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ disabled: true }) }), env)).status === 200);
check("disabled session revoked", (await get("/api/me", aliceCookieNew)).status === 401);
check("disabled cannot login", (await post("/api/login",
  { username: "alice", password: "alice-new-pass-1" })).status === 401);
await upload.fetch(new Request("https://u/api/admin/users/alice", {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ disabled: false }) }), env);
const aliceCookie3 = cookieOf(await post("/api/login", { username: "alice", password: "alice-new-pass-1" }));
check("re-enabled can login", (await get("/api/me", aliceCookie3)).status === 200);
check("admin cannot disable self", (await upload.fetch(new Request("https://u/api/admin/users/admin", {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ disabled: true }) }), env)).status === 400);
check("admin cannot delete self", (await upload.fetch(new Request("https://u/api/admin/users/admin", {
  method: "DELETE", headers: { ...H, cookie: adminCookie } }), env)).status === 400);
check("admin cannot demote self/last admin", (await upload.fetch(new Request("https://u/api/admin/users/admin", {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ role: "user" }) }), env)).status === 400);

// --- upload + versions ---
check("unauth upload 401", (await uploadFile("", htmlFile("T"))).status === 401);
const up1 = await uploadFile(aliceCookie3, htmlFile("Alice工具", "<h1>v1</h1>"), { note: "第一版" });
const up1Json = await up1.json();
check("alice upload ok v1", up1.status === 200 && up1Json.version === 1);
const pid = up1Json.id;
check("app page serves v1", (await (await apps.fetch(new Request(`https://a/a/${pid}`), env)).text()).includes("<h1>v1</h1>"));
const detail1 = await (await get(`/api/projects/${pid}`, aliceCookie3)).json();
check("detail shows owner+versions", detail1.project.owner === "alice" && detail1.versions.length === 1);

const up2 = await uploadFile(aliceCookie3, htmlFile("Alice工具", "<h1>v2</h1>"),
  { projectId: pid, expectedRev: String(detail1.project.rev), note: "第二版" });
const up2Json = await up2.json();
check("update same link v2", up2.status === 200 && up2Json.version === 2 && up2Json.id === pid);
check("app page serves v2", (await (await apps.fetch(new Request(`https://a/a/${pid}`), env)).text()).includes("<h1>v2</h1>"));
check("stale rev update 409", (await uploadFile(aliceCookie3, htmlFile("Alice工具", "v3"),
  { projectId: pid, expectedRev: String(detail1.project.rev) })).status === 409);

const detail2 = await (await get(`/api/projects/${pid}`, aliceCookie3)).json();
const rb = await post(`/api/projects/${pid}/rollback`, { version: 1, expectedRev: detail2.project.rev }, aliceCookie3);
check("rollback ok", rb.status === 200 && (await rb.clone().json()).project.currentVersion === 1);
check("app page serves rolled back v1", (await (await apps.fetch(new Request(`https://a/a/${pid}`), env)).text()).includes("<h1>v1</h1>"));
check("rollback missing version 404", (await post(`/api/projects/${pid}/rollback`,
  { version: 99 }, aliceCookie3)).status === 404);

// IDOR: another user cannot access alice's project
await post("/api/admin/users", { username: "bob", password: "bob-pass-12345", role: "user" }, adminCookie);
const bobLogin = await post("/api/login", { username: "bob", password: "bob-pass-12345" });
check("mustChange blocks API 403", (await get("/api/projects", cookieOf(bobLogin))).status === 403);
const bobCookie = cookieOf(await post("/api/change-password",
  { current: "bob-pass-12345", next: "bob-new-pass-123" }, cookieOf(bobLogin)));
check("IDOR detail 403", (await get(`/api/projects/${pid}`, bobCookie)).status === 403);
check("IDOR update 403", (await uploadFile(bobCookie, htmlFile("X"), { projectId: pid })).status === 403);
check("IDOR rollback 403", (await post(`/api/projects/${pid}/rollback`, { version: 1 }, bobCookie)).status === 403);
check("IDOR delete 403", (await upload.fetch(new Request(`https://u/api/projects/${pid}`,
  { method: "DELETE", headers: { ...H, cookie: bobCookie } }), env)).status === 403);
const bobList = await (await get("/api/projects", bobCookie)).json();
check("bob list excludes alice project", !bobList.projects.some((p) => p.id === pid));
const adminList = await (await get("/api/projects", adminCookie)).json();
check("admin list includes all", adminList.projects.some((p) => p.id === pid));

// disable project -> 410, enable restores
const detail3 = await (await get(`/api/projects/${pid}`, aliceCookie3)).json();
await upload.fetch(new Request(`https://u/api/projects/${pid}`, {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: aliceCookie3 },
  body: JSON.stringify({ disabled: true, expectedRev: detail3.project.rev }) }), env);
check("disabled project 410", (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 410);
const detail4 = await (await get(`/api/projects/${pid}`, aliceCookie3)).json();
await upload.fetch(new Request(`https://u/api/projects/${pid}`, {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: aliceCookie3 },
  body: JSON.stringify({ disabled: false, title: "改名工具", expectedRev: detail4.project.rev }) }), env);
check("re-enabled 200 + renamed", (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 200);
const dl = await get(`/api/projects/${pid}/download`, aliceCookie3);
check("download current html", dl.status === 200 && (await dl.text()).includes("<h1>v1</h1>"));

// retention: 12 more versions -> keep 3 (default)
let rev = (await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).project.rev;
for (let i = 3; i <= 14; i++) {
  const r = await uploadFile(aliceCookie3, htmlFile("Alice工具", "v" + i),
    { projectId: pid, expectedRev: String(rev) });
  rev = (await r.json()).rev;
}
const detail5 = await (await get(`/api/projects/${pid}`, aliceCookie3)).json();
check("retention keeps 3 versions", detail5.versions.length === 3 && detail5.project.currentVersion === 14);
check("pruned blob gone", ![...store.keys()].some((k) => k.startsWith(`html:${pid}:v1:`) || k === `html:${pid}:v1`)
  && [...store.keys()].some((k) => k.startsWith(`html:${pid}:v14`)));

// --- legacy format project + lazy migration ---
const legacyId = "LegacyProjectId12345";
store.set(`html:${legacyId}`, "<html><head><title>舊專案</title></head><body>legacy</body></html>");
store.set(`meta:${legacyId}`, JSON.stringify({
  id: legacyId, title: "舊專案", size: 60, sha256: "a".repeat(64),
  createdAt: "2026-12-18T00:00:00.000Z", deleted: false }));
check("legacy project serves", (await apps.fetch(new Request(`https://a/a/${legacyId}`), env)).status === 200);
check("legacy project user IDOR 403", (await get(`/api/projects/${legacyId}`, aliceCookie3)).status === 403);
const legacyDetail = await (await get(`/api/projects/${legacyId}`, adminCookie)).json();
check("detail GET does not migrate (read-only)", legacyDetail.versions.length === 1 && !store.has(`html:${legacyId}:v1`));
const legacyUp = await uploadFile(adminCookie, htmlFile("舊專案", "legacy v2"),
  { projectId: legacyId, expectedRev: String(legacyDetail.project.rev) });
check("legacy project update v2 + migrates", legacyUp.status === 200 && (await legacyUp.json()).version === 2 && store.has(`html:${legacyId}:v1`));

// --- icon upload + inherit on update ---
async function uploadWithIcon(cookie, fields = {}) {
  const fd = new FormData();
  fd.append("file", new File(["<html><head><title>IconApp</title></head><body>x</body></html>"], "i.html"));
  fd.append("icon180", new File([fakePng(180)], "icon.png", { type: "image/png" }));
  fd.append("icon512", new File([fakePng(512)], "icon-512.png", { type: "image/png" }));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return upload.fetch(new Request("https://u/upload",
    { method: "POST", body: fd, headers: { ...H, cookie } }), env);
}
const iconUp = await (await uploadWithIcon(adminCookie)).json();
check("icon upload ok", iconUp.icon === true);
check("custom icon served", (await apps.fetch(new Request(`https://a/a/${iconUp.id}/icon.png`), env)).status === 200);
check("icon-512 served", (await apps.fetch(new Request(`https://a/a/${iconUp.id}/icon-512.png`), env)).status === 200);
const iconDetail = await (await get(`/api/projects/${iconUp.id}`, adminCookie)).json();
await uploadFile(adminCookie, htmlFile("IconApp", "v2 no icon"),
  { projectId: iconUp.id, expectedRev: String(iconDetail.project.rev) });
check("icon inherited on update", (await apps.fetch(new Request(`https://a/a/${iconUp.id}/icon.png`), env)).status === 200);
const man = await (await apps.fetch(new Request(`https://a/a/${iconUp.id}/manifest.json`), env)).json();
check("manifest standalone + 512", man.display === "standalone" && man.icons.some((i) => i.sizes === "512x512"));

// validation (legacy behavior preserved)
check("non-html ext rejected", (await uploadFile(adminCookie, new File(["<html></html>"], "x.txt"))).status === 400);
check("empty rejected", (await uploadFile(adminCookie, new File([""], "x.html"))).status === 400);
check("non-html content rejected", (await uploadFile(adminCookie, new File(["hello"], "x.html"))).status === 400);
check("oversize rejected", (await uploadFile(adminCookie,
  new File(["<html>" + "a".repeat(11 * 1024 * 1024) + "</html>"], "x.html"))).status === 413);
check("apps POST 405", (await apps.fetch(new Request(`https://a/a/${pid}`, { method: "POST" }), env)).status === 405);
check("unknown id 404", (await apps.fetch(new Request("https://a/a/AAAAAAAAAAAAAAAAAAAAAA"), env)).status === 404);
const pageRes = await apps.fetch(new Request(`https://a/a/${pid}`), env);
const etag = pageRes.headers.get("etag");
check("etag 304", (await apps.fetch(new Request(`https://a/a/${pid}`,
  { headers: { "if-none-match": etag } }), env)).status === 304);

// --- stats / audit / delete ---
const stats = await (await get("/api/admin/stats", adminCookie)).json();
check("stats counts projects+bytes", stats.stats.projects >= 3 && stats.stats.totalBytes > 0 && stats.stats.quotaBytes === 1073741824);
check("stats byOwner", stats.stats.byOwner.alice > 0);
const auditRes = await (await get("/api/admin/audit", adminCookie)).json();
check("audit events recorded", auditRes.events.length > 0 && [...store.values()].some((v) => typeof v === "string" && v.includes('"login.ok"')));
const delRes = await upload.fetch(new Request(`https://u/api/projects/${iconUp.id}`,
  { method: "DELETE", headers: { ...H, cookie: adminCookie } }), env);
check("delete project ok", delRes.status === 200);
check("deleted app 410", (await apps.fetch(new Request(`https://a/a/${iconUp.id}`), env)).status === 410);
check("deleted blobs removed", ![...store.keys()].some((k) => k.startsWith(`html:${iconUp.id}`))
  && !store.has(`stats:${iconUp.id}`));

// logout revokes session
await post("/api/logout", {}, bobCookie);
check("logout revokes session", (await get("/api/me", bobCookie)).status === 401);
// delete user
check("delete bob", (await upload.fetch(new Request("https://u/api/admin/users/bob",
  { method: "DELETE", headers: { ...H, cookie: adminCookie } }), env)).status === 200);
check("deleted user cannot login", (await post("/api/login",
  { username: "bob", password: "bob-new-pass-123" })).status === 401);


// --- maintenance mode + glass UI ---
check("glass UI markers", pageText.includes("backdrop-filter:blur(22px) saturate(180%)")
  && pageText.includes("prefers-reduced-transparency") && pageText.includes('content="#070A12"')
  && pageText.includes("nav.tabs{position:fixed;left:14px"));
const putMaint = (body, cookie) => upload.fetch(new Request("https://u/api/admin/maintenance", {
  method: "PUT", headers: { ...H, "content-type": "application/json", cookie },
  body: JSON.stringify(body) }), env);
check("user cannot set maintenance", (await putMaint({ enabled: true }, aliceCookie3)).status === 403);
check("admin enables maintenance", (await putMaint(
  { enabled: true, message: "升級中 <script>alert(1)</script>", endsAt: new Date(Date.now() + 3600000).toISOString() },
  adminCookie)).status === 200);
const bootMaint = await (await get("/api/bootstrap-status")).json();
check("bootstrap reports maintenance", bootMaint.maintenance.active === true
  && bootMaint.maintenance.contentMaintenance === false);
check("healthz still 200 in maintenance",
  (await upload.fetch(new Request("https://u/healthz"), env)).status === 200);
const maintRes = await get("/api/projects", aliceCookie3);
check("non-admin API 503 in maintenance", maintRes.status === 503
  && maintRes.headers.get("retry-after") !== null
  && (await maintRes.json()).error.code === "MAINTENANCE");
check("unauthenticated API 503 in maintenance", (await get("/api/projects")).status === 503);
check("admin bypasses maintenance", (await get("/api/projects", adminCookie)).status === 200);
check("page still served in maintenance",
  (await upload.fetch(new Request("https://u/"), env)).status === 200);
check("content unaffected by default",
  (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 200);
check("admin login works in maintenance",
  (await post("/api/login", { username: "alice", password: "alice-new-pass-1" })).status === 200);
await putMaint({ enabled: true, contentMaintenance: true, message: "升級中 <b>x</b>" }, adminCookie);
const contentMaint = await apps.fetch(new Request(`https://a/a/${pid}`), env);
const contentMaintText = await contentMaint.text();
check("content maintenance 503 + escaped message", contentMaint.status === 503
  && contentMaintText.includes("系統維護中") && !contentMaintText.includes("<b>x</b>"));
await putMaint({ enabled: true, startsAt: new Date(Date.now() + 3600000).toISOString() }, adminCookie);
check("scheduled future maintenance not active", (await get("/api/projects", aliceCookie3)).status === 200);
check("invalid schedule rejected", (await putMaint(
  { enabled: true, startsAt: "2026-12-19T10:00:00Z", endsAt: "2026-12-19T09:00:00Z" },
  adminCookie)).status === 400);
await putMaint({ enabled: false }, adminCookie);
check("maintenance off restores access", (await get("/api/projects", aliceCookie3)).status === 200
  && (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 200);
const audit2 = await (await get("/api/admin/audit", adminCookie)).json();
check("maintenance audited", audit2.events.some((e) => e.action === "maintenance.update"));


// --- backup space (10MB/account) ---
const bkList0 = await (await get("/api/backups", aliceCookie3)).json();
check("backup quota default 10MB", bkList0.quotaBytes === 10485760 && bkList0.usedBytes === 0);
const bk1 = await post("/api/backups", { projectId: pid, note: "測試備份" }, aliceCookie3);
const bk1Json = await bk1.json();
check("create backup ok + compressed", bk1.status === 200 && bk1Json.backup.storedBytes > 0
  && bk1Json.usedBytes === bk1Json.backup.storedBytes);
const bkId = bk1Json.backup.id;
check("backup stored gzipped in KV", store.get(`backup:alice:${bkId}`) instanceof Uint8Array);
const bkDl = await get(`/api/backups/${bkId}/download`, aliceCookie3);
check("backup download round-trip", bkDl.status === 200 && (await bkDl.text()).includes("<html>"));
const bkRestoreNew = await post(`/api/backups/${bkId}/restore`, { mode: "new" }, aliceCookie3);
const bkRestoreNewJson = await bkRestoreNew.json();
check("restore as new project", bkRestoreNew.status === 200
  && bkRestoreNewJson.project.id !== pid && bkRestoreNewJson.project.title.includes("還原"));
const revBefore = (await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).project.rev;
const bkOverwrite = await post(`/api/backups/${bkId}/restore`,
  { mode: "overwrite", expectedRev: revBefore }, aliceCookie3);
check("restore overwrite same link new version", bkOverwrite.status === 200
  && (await bkOverwrite.json()).project.id === pid);
check("overwrite stale rev 409", (await post(`/api/backups/${bkId}/restore`,
  { mode: "overwrite", expectedRev: revBefore }, aliceCookie3)).status === 409);
const bkVersions = await post("/api/backups", { projectId: pid, includeVersions: true }, aliceCookie3);
check("backup include versions", bkVersions.status === 200
  && (await bkVersions.clone().json()).backup.includeVersions === true);
const bkBundleDl = await get(`/api/backups/${(await bkVersions.json()).backup.id}/download`, aliceCookie3);
check("bundle download is JSON with versions", (await bkBundleDl.json()).versions.length >= 2);
// IDOR: admin-created second user cannot touch alice backups
await post("/api/admin/users", { username: "carol", password: "carol-pass-123", role: "user" }, adminCookie);
const carolLogin = await post("/api/login", { username: "carol", password: "carol-pass-123" });
const carolCookie = cookieOf(await post("/api/change-password",
  { current: "carol-pass-123", next: "carol-new-pass-1" }, cookieOf(carolLogin)));
check("IDOR backup download blocked", (await get(`/api/backups/${bkId}/download`, carolCookie)).status === 404);
check("IDOR backup delete blocked", (await upload.fetch(new Request(`https://u/api/backups/${bkId}`,
  { method: "DELETE", headers: { ...H, cookie: carolCookie } }), env)).status === 404);
check("IDOR backup create on others project", (await post("/api/backups",
  { projectId: pid }, carolCookie)).status === 403);
// quota: shrink carol quota then backup own project exceeding it
const carolUp = await (await uploadFile(carolCookie, htmlFile("Carol工具", "x".repeat(5000)))).json();
await upload.fetch(new Request("https://u/api/admin/users/carol", { method: "PATCH",
  headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ backupQuotaBytes: 10 }) }), env);
const carolCookie2 = cookieOf(await post("/api/login", { username: "carol", password: "carol-new-pass-1" }));
const bkQuota = await post("/api/backups", { projectId: carolUp.id }, carolCookie2);
check("quota exceeded 409 BACKUP_QUOTA", bkQuota.status === 409
  && (await bkQuota.json()).error.code === "BACKUP_QUOTA");
// corrupt backup detection
const savedGz = store.get(`backup:alice:${bkId}`);
const corrupted = new Uint8Array(savedGz); corrupted[corrupted.length - 5] ^= 0xff;
store.set(`backup:alice:${bkId}`, corrupted);
check("corrupt backup rejected", [503, 500].includes(
  (await get(`/api/backups/${bkId}/download`, aliceCookie3)).status));
store.set(`backup:alice:${bkId}`, savedGz);
// admin overview + delete + account cleanup
const adminBk = await (await get("/api/admin/backups", adminCookie)).json();
check("admin backup overview committed quota", adminBk.totalCommittedBytes >= 10485760
  && adminBk.users.some((u) => u.username === "alice" && u.usedBytes > 0));
const usedBefore = (await (await get("/api/backups", aliceCookie3)).json()).usedBytes;
check("delete backup releases quota", (await upload.fetch(new Request(`https://u/api/backups/${bkId}`,
  { method: "DELETE", headers: { ...H, cookie: aliceCookie3 } }), env)).status === 200
  && (await (await get("/api/backups", aliceCookie3)).json()).usedBytes < usedBefore);
await post("/api/backups", { projectId: carolUp.id }, adminCookie).catch(() => {});
check("delete account cleans backups", (await upload.fetch(new Request("https://u/api/admin/users/carol",
  { method: "DELETE", headers: { ...H, cookie: adminCookie } }), env)).status === 200
  && ![...store.keys()].some((k) => k.startsWith("backupmeta:carol:")));
const audit3 = await (await get("/api/admin/audit", adminCookie)).json();
check("backup audited", audit3.events.some((e) => e.action === "backup.create")
  && audit3.events.some((e) => e.action === "backup.restore"));


// --- system backup export ---
const sysStatus = await (await get("/api/admin/system-backup", adminCookie)).json();
check("system backup status endpoint", sysStatus.ok === true && "last" in sysStatus);
check("system backup export admin only", (await post("/api/admin/system-backup/export",
  { password: "alice-new-pass-1" }, aliceCookie3)).status === 403);
check("system export wrong password 401", (await post("/api/admin/system-backup/export",
  { password: "wrong-password" }, adminCookie)).status === 401);
check("system export GET gone 404", (await get("/api/admin/system-backup/export", adminCookie)).status === 404);
const sysExport = await (await post("/api/admin/system-backup/export",
  { password: "admin-pass-123" }, adminCookie)).json();
check("system export complete + no pw hashes", sysExport.complete === true
  && sysExport.passwordHashesExcluded === true
  && !JSON.stringify(sysExport.entries).includes("PBKDF2"));
const sysKeys = Object.keys(sysExport.entries);
check("system export whitelist excludes session/ratelimit/audit",
  sysKeys.length > 0 && !sysKeys.some((k) => k.startsWith("session:") || k.startsWith("ratelimit:") || k.startsWith("audit:"))
  && sysKeys.some((k) => k.startsWith("meta:")) && sysKeys.some((k) => k.startsWith("user:")));
check("system backup card in page", pageText.includes("全系統備份"));


// --- per-project HTML download ---
const dlRes = await get(`/api/projects/${pid}/download`, aliceCookie3);
check("download own project HTML", dlRes.status === 200
  && (dlRes.headers.get("content-disposition") || "").includes("filename*=UTF-8''")
  && (await dlRes.text()).includes("<html>"));
check("download IDOR blocked", [401, 403].includes((await get(`/api/projects/${pid}/download`, carolCookie2)).status));
check("project card mobile layout CSS", pageText.includes(".proj .actions{flex:1 1 100%") && pageText.includes("flex-wrap:wrap"));
check("download button in project list UI", pageText.includes("下載 HTML"));


// --- 1.7.0: expiry / tags / pin / retention / pin-version / paste UI ---
check("paste-code upload UI", pageText.includes("貼上程式碼"));
const patchReq = (path, body, cookie) => upload.fetch(new Request("https://u" + path, {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie },
  body: JSON.stringify(body),
}), env);
const patch170 = async (body) => {
  const cur = (await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).project;
  return patchReq(`/api/projects/${pid}`, { ...body, expectedRev: cur.rev }, aliceCookie3);
};
let r170 = await patch170({ tags: ["<script>x</script>", "工具"], pinned: true, retention: 3 });
check("patch tags/pinned/retention", r170.status === 200
  && (await r170.clone().json()).project.tags.includes("工具"));
check("retention validation", (await patch170({ retention: 0 })).status === 400);
await patch170({ expiresAt: new Date(Date.now() - 60000).toISOString() });
check("expired content 410", (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 410);
await patch170({ expiresAt: null });
check("expiry cleared content 200", (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 200);
// pin v1, shrink retention to 2, publish more versions -> v1 survives
const oldestV = Math.min(...(await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).versions.map((v) => v.v));
const pinRev = (await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).project.rev;
check("pin-version without rev 400", (await post(`/api/projects/${pid}/pin-version`,
  { version: oldestV, pinned: true }, aliceCookie3)).status === 400);
await post(`/api/projects/${pid}/pin-version`,
  { version: oldestV, pinned: true, expectedRev: pinRev }, aliceCookie3);
await patch170({ retention: 2 });
for (let i = 0; i < 4; i++) {
  const cur = (await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).project;
  await uploadFile(aliceCookie3, htmlFile("T", "pin-test-" + i), { projectId: pid, expectedRev: String(cur.rev) });
}
const afterPin = await (await get(`/api/projects/${pid}`, aliceCookie3)).json();
check("pinned version survives pruning", afterPin.versions.some((v) => v.v === oldestV && v.pinned)
  && afterPin.versions.length <= 4);


// --- 1.8.0: open stats + audit collapsible ---
check("audit collapsible UI", pageText.includes("點擊展開"));
const ctx180 = { waits: [], waitUntil(p) { this.waits.push(p); } };
for (let i = 0; i < 25; i++)
  await apps.fetch(new Request(`https://a/a/${pid}`), env, ctx180);
await Promise.all(ctx180.waits);
const statsRaw = store.get(`stats:${pid}`);
check("open stats flushed", !!statsRaw && JSON.parse(statsRaw).opens >= 15);
const list180 = (await (await get("/api/projects", aliceCookie3)).json()).projects;
check("project list carries opens", list180.find((p) => p.id === pid).opens >= 15);


// --- 1.9.0: edge cache + rehash path present ---
check("UX 2.0 UI present", pageText.includes("chip-row") && pageText.includes("加入主畫面") && pageText.includes("attachLongPress") && pageText.includes('data-theme="light"'));
check("icon press feedback CSS", pageText.includes(".proj-icon:active") && pageText.includes("prefers-reduced-motion")); // behavior: content-addressed key, verified by code path below
const cacheStore = new Map();
globalThis.caches = { default: {
  async match(k) { const v = cacheStore.get(k.url); return v ? v.clone() : null; },
  async put(k, v) { cacheStore.set(k.url, v); },
} };
const ctx190 = { waits: [], waitUntil(p) { this.waits.push(p); } };
await apps.fetch(new Request(`https://a/a/${pid}`), env, ctx190);
await Promise.all(ctx190.waits);
check("edge cache populated", cacheStore.size >= 1);
const cachedRes = await apps.fetch(new Request(`https://a/a/${pid}`), env, ctx190);
check("edge cache serves 200", cachedRes.status === 200);
delete globalThis.caches;


// --- 2.1.0: API token + publish + UX ---
check("templates do not break page script", (pageText.match(/<\/script>/g) || []).length === 2);
check("UX 2.1 UI present", pageText.includes("function skeletonCards") && pageText.includes("function attachPullRefresh") && pageText.includes("範本")
  && pageText.includes("Agent API Token"));
const tokRes = await post("/api/admin/tokens",
  { name: "Agent", owner: "alice", scopes: ["projects:read", "projects:write", "projects:rollback"], expiresDays: 90 },
  adminCookie);
const tokData = await tokRes.json();
check("token created", tokRes.status === 200 && tokData.token.startsWith("hta_"));
const bearer = { authorization: "Bearer " + tokData.token };
const pub = await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...bearer, "idempotency-key": "k1" },
  body: JSON.stringify({ html: "<html><head><title>AgentPub</title></head><body>x</body></html>" }),
}), env);
const pubData = await pub.json();
check("token publish", pub.status === 200 && !!pubData.id);
const pub2 = await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...bearer, "idempotency-key": "k1" },
  body: JSON.stringify({ html: "<html><head><title>AgentPub</title></head><body>x</body></html>" }),
}), env);
check("publish idempotent same payload", (await pub2.json()).id === pubData.id);
const pub3 = await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...bearer, "idempotency-key": "k1" },
  body: JSON.stringify({ html: "<html><head><title>Other</title></head><body>y</body></html>" }),
}), env);
check("idempotency different payload 409", pub3.status === 409);
check("token blocked from admin", (await upload.fetch(new Request("https://u/api/admin/stats",
  { headers: bearer }), env)).status === 403);
check("token blocked from delete", (await upload.fetch(new Request(`https://u/api/projects/${pubData.id}`,
  { method: "DELETE", headers: bearer }), env)).status === 403);
await upload.fetch(new Request(`https://u/api/admin/tokens/${tokData.record.id}`,
  { method: "DELETE", headers: { ...H, cookie: adminCookie } }), env);
check("revoked token rejected", (await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...bearer },
  body: JSON.stringify({ html: "<html><body>x</body></html>" }),
}), env)).status === 401);


// --- 2.2.0: 10MB upload limit ---
const bigHtml = "<html><head><title>Big</title></head><body>" + "x".repeat(5 * 1024 * 1024) + "</body></html>";
check("5MB upload accepted", (await uploadFile(aliceCookie3,
  new File([bigHtml], "big.html", { type: "text/html" }))).status === 200);
const tooBig = "<html><body>" + "x".repeat(11 * 1024 * 1024) + "</body></html>";
check("11MB upload rejected 413", (await uploadFile(aliceCookie3,
  new File([tooBig], "big.html", { type: "text/html" }))).status === 413);

// --- 2.3.0: debug-fix regressions ---
check("healthz version 2.5.1.0", (await (await upload.fetch(
  new Request("https://u/healthz"), env )).json()).version === "2.5.1.0");
check("UI fix markers", pageText.includes("pullState.registered")
  && pageText.includes("clearTimeout(timer)") && pageText.includes("AbortController")
  && pageText.includes('html[data-theme="light"] #fab')
  && pageText.includes("suppressClickUntil") && pageText.includes("v2.5.1.0"));

// token default-deny + no admin inheritance
const roTok = await (await post("/api/admin/tokens",
  { name: "ro", owner: "alice", scopes: ["projects:read"], expiresDays: 30 }, adminCookie)).json();
const roBearer = { authorization: "Bearer " + roTok.token };
check("read token cannot publish", (await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...roBearer },
  body: JSON.stringify({ html: "<html><body>x</body></html>" }) }), env)).status === 403);
check("read token cannot upload", (await upload.fetch(new Request("https://u/upload", {
  method: "POST", headers: { ...H, ...roBearer }, body: new FormData() }), env)).status === 403);
check("read token cannot backups", (await upload.fetch(new Request("https://u/api/backups",
  { headers: roBearer }), env)).status === 403);
check("read token cannot delete via /a", (await upload.fetch(new Request(`https://u/a/${pid}`,
  { method: "DELETE", headers: roBearer }), env)).status === 403);
check("read token can list own", (await upload.fetch(new Request("https://u/api/projects",
  { headers: roBearer }), env)).status === 200);
const admTok = await (await post("/api/admin/tokens",
  { name: "adm", owner: "admin", scopes: ["projects:read", "projects:write"], expiresDays: 30 },
  adminCookie)).json();
const admBearer = { authorization: "Bearer " + admTok.token };
check("admin token cannot read others project", (await upload.fetch(
  new Request(`https://u/api/projects/${pid}`, { headers: admBearer }), env)).status === 403);
const admTokList = await (await upload.fetch(new Request("https://u/api/projects",
  { headers: admBearer }), env)).json();
check("admin token list excludes others", !admTokList.projects.some((x) => x.id === pid));
check("token expiry 0 rejected", (await post("/api/admin/tokens",
  { name: "x", owner: "alice", scopes: ["projects:read"], expiresDays: 0 }, adminCookie)).status === 400);
check("token expiry 91 rejected", (await post("/api/admin/tokens",
  { name: "x", owner: "alice", scopes: ["projects:read"], expiresDays: 91 }, adminCookie)).status === 400);

// retention cap by role + PATCH rev required
check("PATCH without rev 400", (await patchReq(`/api/projects/${pid}`,
  { pinned: false }, aliceCookie3)).status === 400);
check("user retention >10 rejected", (await patch170({ retention: 50 })).status === 400);
const admProj = await (await uploadFile(adminCookie, htmlFile("AdmProj"))).json();
check("admin retention 50 ok", (await patchReq(`/api/projects/${admProj.id}`,
  { retention: 50, expectedRev: 1 }, adminCookie)).status === 200);

// publish update requires expectedRev; non-string title normalized
check("publish update without rev 409", (await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...admBearer },
  body: JSON.stringify({ projectId: admProj.id, html: "<html><body>y</body></html>" }) }), env)).status === 409);
const weirdTitle = await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { "content-type": "application/json", ...admBearer },
  body: JSON.stringify({ html: "<html><head><title>WT</title></head><body>z</body></html>",
    title: { evil: 1 }, note: 42 }) }), env);
check("publish non-string title ok", weirdTitle.status === 200
  && (await apps.fetch(new Request(`https://a/a/${(await weirdTitle.json()).id}`), env)).status === 200);

// quota: seed 100 projects for a fresh user
await post("/api/admin/users", { username: "quota", password: "quota-pass-123", role: "user" }, adminCookie);
const quotaLogin = await post("/api/login", { username: "quota", password: "quota-pass-123" });
const quotaCookie = cookieOf(await post("/api/change-password",
  { current: "quota-pass-123", next: "quota-new-pass-1" }, cookieOf(quotaLogin)));
for (let i = 0; i < 100; i++) {
  const qid = "QuotaProject" + String(i).padStart(8, "0");
  store.set(`meta:${qid}`, JSON.stringify({ id: qid, title: "q", owner: "quota",
    currentVersion: 1, rev: 1, deleted: false,
    versions: [{ v: 1, size: 10, sha256: "a".repeat(64) }] }));
}
check("project count quota 413", (await uploadFile(quotaCookie, htmlFile("Over"))).status === 413);

// backup: missing restore 404, quota 0 disables, version history restore
check("restore missing backup 404", (await post("/api/backups/AAAAAAAAAAAAAAAAAAAAAA/restore",
  { mode: "new" }, aliceCookie3)).status === 404);
await upload.fetch(new Request("https://u/api/admin/users/alice", { method: "PATCH",
  headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ backupQuotaBytes: 0 }) }), env);
check("quota patch does not logout user", (await get("/api/me", aliceCookie3)).status === 200);
check("backup quota 0 means disabled", (await (await get("/api/backups", aliceCookie3)).json()).quotaBytes === 0);
await upload.fetch(new Request("https://u/api/admin/users/alice", { method: "PATCH",
  headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ backupQuotaBytes: 10485760 }) }), env);
const bkHist = await (await post("/api/backups",
  { projectId: pid, includeVersions: true }, aliceCookie3)).json();
const bkHistRestore = await (await post(`/api/backups/${bkHist.backup.id}/restore`,
  { mode: "new" }, aliceCookie3)).json();
const histDetail = await (await get(`/api/projects/${bkHistRestore.project.id}`, aliceCookie3)).json();
check("restore brings back version history", histDetail.versions.length >= 2);

// overwrite restore clears disabled/expired
await patch170({ disabled: true, expiresAt: new Date(Date.now() - 1000).toISOString() });
const revDis = (await (await get(`/api/projects/${pid}`, aliceCookie3)).json()).project.rev;
const bkRevive = await post(`/api/backups/${bkHist.backup.id}/restore`,
  { mode: "overwrite", expectedRev: revDis }, aliceCookie3);
check("overwrite restore revives link", bkRevive.status === 200
  && (await apps.fetch(new Request(`https://a/a/${pid}`), env)).status === 200);

// corrupt meta does not break listing
store.set("meta:CorruptProject123456", "{not json");
check("corrupt meta tolerated in list", (await get("/api/projects", adminCookie)).status === 200);
store.delete("meta:CorruptProject123456");

// account-level rate limit across IPs
for (let i = 0; i < 5; i++)
  await post("/api/login", { username: "victim2", password: "bad-password" },
    null, { "cf-connecting-ip": "10.0.0." + i });
check("account rate limit across IPs", (await post("/api/login",
  { username: "victim2", password: "bad-password" },
  null, { "cf-connecting-ip": "10.9.9.9" })).status === 429);

// delete user transfers projects to admin
await post("/api/admin/users", { username: "dave", password: "dave-pass-1234", role: "user" }, adminCookie);
const daveLogin = await post("/api/login", { username: "dave", password: "dave-pass-1234" });
const daveCookie = cookieOf(await post("/api/change-password",
  { current: "dave-pass-1234", next: "dave-new-pass-12" }, cookieOf(daveLogin)));
const daveProj = await (await uploadFile(daveCookie, htmlFile("DaveProj"))).json();
const daveDel = await (await upload.fetch(new Request("https://u/api/admin/users/dave",
  { method: "DELETE", headers: { ...H, cookie: adminCookie } }), env)).json();
check("delete user transfers projects", daveDel.transferredProjects >= 1
  && JSON.parse(store.get(`meta:${daveProj.id}`)).owner === "admin");

// edge cache hit must not leak long max-age to browser; icon no-cache
const cacheStore2 = new Map();
globalThis.caches = { default: {
  async match(k) { const v = cacheStore2.get(k.url); return v ? v.clone() : null; },
  async put(k, v) { cacheStore2.set(k.url, v); },
} };
const ctx230 = { waits: [], waitUntil(p) { this.waits.push(p); } };
await apps.fetch(new Request(`https://a/a/${pid}`), env, ctx230);
await Promise.all(ctx230.waits);
const hitRes = await apps.fetch(new Request(`https://a/a/${pid}`), env, ctx230);
check("edge hit returns no-cache to browser",
  hitRes.headers.get("cache-control") === "no-cache");
delete globalThis.caches;
const iconRes = await apps.fetch(new Request(`https://a/a/${pid}/icon.png`), env);
check("icon cache-control no-cache", iconRes.headers.get("cache-control") === "no-cache");



// --- 2.3.0: login notice ---
await post("/api/admin/notice", {}, adminCookie).catch(() => {});
const noticePut = await upload.fetch(new Request("https://u/api/admin/notice", {
  method: "PUT", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ enabled: true, title: "系統公告", body: "<b>hi</b> 明天維護" }),
}), env);
check("notice saved", noticePut.status === 200);
const meNotice = await (await get("/api/me", aliceCookie3)).json();
check("notice pending for user", !!meNotice.notice && meNotice.notice.title === "系統公告");
await post("/api/notice/seen", { version: meNotice.notice.version }, aliceCookie3);
const meNotice2 = await (await get("/api/me", aliceCookie3)).json();
check("notice seen not repeated", meNotice2.notice === null);
check("notice UI present", pageText.includes("登入通知") && pageText.includes("showNotice"));


// --- audit export ---
const expJson = await get("/api/admin/audit/export?format=json&days=7", adminCookie);
const expData = await expJson.json();
check("audit export json", expJson.status === 200 && Array.isArray(expData.events) && expData.count >= 1);
const expCsv = await get("/api/admin/audit/export?format=csv&days=7&action=login", adminCookie);
check("audit export csv", expCsv.status === 200 && (await expCsv.text()).startsWith("at,actor,action"));
check("audit export admin only", (await get("/api/admin/audit/export", aliceCookie3)).status === 403);
check("audit export UI", pageText.includes("匯出日誌 JSON") && pageText.includes("匯出日誌 CSV") && pageText.includes("保留 90 天"));


// --- 2.5.1.0: upload failure fixes ---
const fragUp = await uploadFile(adminCookie,
  new File(["<div><h1>片段</h1><p>hi</p></div>"], "frag.html", { type: "text/html" }));
check("fragment upload accepted", fragUp.status === 200);
const fragPub = await post("/api/publish", { html: "<section>片段發布</section>" }, adminCookie);
check("fragment publish accepted", fragPub.status === 200);
const nulUp = await uploadFile(adminCookie,
  new File(["<html><body>a\u0000b</body></html>"], "nul.html", { type: "text/html" }));
check("NUL binary upload rejected", nulUp.status === 400
  && (await nulUp.json()).error.message.includes("二進位"));
const big5Up = await uploadFile(adminCookie, new File(
  [new Uint8Array([0x3c,0x68,0x74,0x6d,0x6c,0x3e,0xa4,0x40,0xa4,0x40,0x3c,0x2f,0x68,0x74,0x6d,0x6c,0x3e])],
  "big5.html", { type: "text/html" }));
check("non-UTF8 upload rejected clearly", big5Up.status === 400
  && (await big5Up.json()).error.message.includes("UTF-8"));
const plainUp = await uploadFile(adminCookie,
  new File(["just plain text, no tags"], "plain.html", { type: "text/html" }));
check("plain text upload rejected", plainUp.status === 400);
const clPub = await upload.fetch(new Request("https://u/api/publish", {
  method: "POST", headers: { ...H, "content-type": "application/json",
    cookie: adminCookie, "content-length": String(12 * 1024 * 1024) },
  body: JSON.stringify({ html: "<html></html>" }) }), env);
check("publish content-length 413", clPub.status === 413);
const clFd = new FormData(); clFd.append("file", htmlFile("CL"));
const clUp = await upload.fetch(new Request("https://u/upload", {
  method: "POST", body: clFd,
  headers: { ...H, cookie: adminCookie, "content-length": String(13 * 1024 * 1024) } }), env);
check("upload content-length 413", clUp.status === 413);

// audit: attempt/success/fail with request_id
const auditActions = () => [...store.entries()]
  .filter(([k]) => k.startsWith("audit:"))
  .map(([, v]) => { try { return JSON.parse(v); } catch { return null; } })
  .filter(Boolean);
check("upload.attempt audited", auditActions().some((e) => e.action === "upload.attempt"
  && e.detail.request_id && e.detail.ext === "html" && typeof e.detail.size === "number"));
check("upload.success audited with request_id", auditActions()
  .some((e) => e.action === "upload.success" && e.detail.request_id));
await post("/api/publish", {}, adminCookie);
check("publish failure audited", auditActions()
  .some((e) => e.action === "project.publish.fail" && e.detail.request_id && e.detail.status === 400));
check("upload failure audited with request_id", auditActions()
  .some((e) => e.action === "project.upload.fail" && e.detail.request_id));

// auth rejection audited (no silent failures)
const noAuthUp = await upload.fetch(new Request("https://u/upload", {
  method: "POST", body: (() => { const f = new FormData(); f.append("file", htmlFile("X")); return f; })(),
  headers: { ...H } }), env);
check("unauth upload 401 + audited", noAuthUp.status === 401 && auditActions()
  .some((e) => e.action === "upload.rejected" && e.detail.reason === "auth"
    && e.detail.path === "/upload" && e.detail.hasSessionCookie === false));

// maintenance gate rejection audited
await upload.fetch(new Request("https://u/api/admin/maintenance", {
  method: "PUT", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ enabled: true, contentMaintenance: false, message: "維護中",
    startsAt: null, endsAt: null }) }), env);
const maintUp = await uploadFile(aliceCookie3, htmlFile("MaintUp"));
check("maintenance upload 503 + audited", maintUp.status === 503 && auditActions()
  .some((e) => e.action === "upload.rejected" && e.detail.reason === "maintenance"
    && e.detail.role === "user"));
await upload.fetch(new Request("https://u/api/admin/maintenance", {
  method: "PUT", headers: { ...H, "content-type": "application/json", cookie: adminCookie },
  body: JSON.stringify({ enabled: false, contentMaintenance: false, message: "",
    startsAt: null, endsAt: null }) }), env);

// audit KV failure must not break publish
const origPut = KV.put;
KV.put = async (k, v, o) => { if (k.startsWith("audit:")) throw new Error("kv down"); return origPut(k, v, o); };
const auditDownPub = await post("/api/publish", { html: "<html><body>audit down</body></html>" }, adminCookie);
KV.put = origPut;
check("publish succeeds despite audit failure", auditDownPub.status === 200);

// read-back verify retries under eventual consistency
const origGet = KV.get;
let blobMisses = 0;
KV.get = async (k, t) => {
  if (k.startsWith("html:") && k.includes(":v1:") && blobMisses < 2) { blobMisses++; return null; }
  return origGet(k, t);
};
const retryPub = await post("/api/publish", { html: "<html><body>retry verify</body></html>" }, adminCookie);
KV.get = origGet;
check("read-back verify retries", retryPub.status === 200 && blobMisses === 2);

// --- 2.5.1.0: audit export detail ---
check("audit export token 403", (await upload.fetch(
  new Request("https://u/api/admin/audit/export", { headers: admBearer }), env)).status === 403);
const nowIso = new Date().toISOString();
store.set("audit:" + nowIso + ":formula1", JSON.stringify({
  at: nowIso, actor: "=evil", action: "+inject",
  detail: { note: 'a,"b"\nc', code: "X" } }));
store.set("audit:" + nowIso + ":corrupt1", "{not json");
const old40 = new Date(Date.now() - 40 * 86400000).toISOString();
store.set("audit:" + old40 + ":old40day", JSON.stringify({
  at: old40, actor: "alice", action: "old.event", detail: {} }));
const expCsv2 = await (await get("/api/admin/audit/export?format=csv&days=7", adminCookie)).text();
check("csv header exact", expCsv2.startsWith("at,actor,action,detail"));
check("csv formula injection guarded", expCsv2.includes("\"'=evil\"") && expCsv2.includes("\"'+inject\""));
check("csv quoting escaped", expCsv2.includes(String.fromCharCode(92,34,34) + "b"));
check("csv days filter excludes 40d", !expCsv2.includes("old.event"));
const expDefault = await (await get("/api/admin/audit/export?format=json", adminCookie)).json();
check("json export default 90d includes 40d", expDefault.days === 90
  && expDefault.events.some((e) => e.action === "old.event"));
check("json export skipped corrupt", expDefault.skipped >= 1 && !!expDefault.exportedAt);
check("export itself audited", auditActions()
  .some((e) => e.action === "audit.export" && e.detail.format === "json" && e.detail.count >= 1));
for (let i = 0; i < 1005; i++) {
  const at = new Date(Date.now() - i * 1000).toISOString();
  store.set("audit:" + at + ":bulk" + i, JSON.stringify({
    at, actor: "bulk", action: "bulk.event", detail: { i } }));
}
const expBulk = await (await get("/api/admin/audit/export?format=json&days=90", adminCookie)).json();
check("audit export not truncated at 1000", expBulk.count >= 1005
  && expBulk.events.filter((e) => e.action === "bulk.event").length === 1005);

// UI markers for upload fixes
check("UI upload timeout 180s", pageText.includes("xhr.timeout = 180000")
  && pageText.includes("請勿離開此頁") && pageText.includes("可能已上傳成功"));
check("UI upload list failure not silent", pageText.includes("專案清單載入失敗")
  && pageText.includes("不在你的專案清單中"));
check("UI source indicator + precheck", pageText.includes("目前使用來源")
  && pageText.includes("超過 10MB 上限，已清除選擇"));
check("UI icon fallback confirm", pageText.includes("要不用圖標直接上傳嗎")
  && pageText.includes("圖標編碼失敗"));
check("UI error distinction + request_id", pageText.includes("登入已失效")
  && pageText.includes("request_id: ") && pageText.includes("未自動重送"));
check("UI login cookie-jar hint", pageText.includes("Safari 與主畫面 App 的登入狀態互不相通"));



// --- slug + batch UI ---
const slugPatch = await upload.fetch(new Request(`https://u/api/projects/${pubData.id}`, {
  method: "PATCH", headers: { ...H, "content-type": "application/json", cookie: aliceCookie3 },
  body: JSON.stringify({ slug: "my-tool", expectedRev: 1 }),
}), env);
check("slug set", slugPatch.status === 200 && (await slugPatch.clone().json()).project.slug === "my-tool");
check("slug serves content", (await apps.fetch(new Request("https://a/a/my-tool"), env)).status === 200);
check("batch UI present", pageText.includes("批次操作") && pageText.includes("自訂短連結"));

check("ux upload progress", pageText.includes("XMLHttpRequest") && pageText.includes("上傳中"));
check("ux cache list", pageText.includes("hta-projects-"));
check("ux pull hint", pageText.includes("pull-hint"));
console.log(`\n${pass} passed, ${fail} failed`);

// T1: KV list budget guard — listAllKeys call sites must not grow silently.
import { readFileSync as _rfs } from "node:fs";
{
  let sites = 0;
  for (const f of ["upload.js","projects.js","auth.js","backups.js"]) {
    const src = _rfs(new URL("../workers/"+f, import.meta.url), "utf8");
    sites += (src.match(/listAllKeys\(env/g) || []).length;
  }
  if (sites > 14) { console.error("T1 FAIL list sites", sites); process.exit(1); }
  console.log("T1 list budget ok:", sites, "sites");
}

process.exit(fail ? 1 : 0);
