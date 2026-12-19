// Local test harness: mock KV, exercise both workers end to end.
import upload from "../workers/upload.js";
import apps from "../workers/apps.js";

const store = new Map();
const KV = {
  async get(k, type) { if (!store.has(k)) return null; const v = store.get(k);
    if (type === "arrayBuffer") return v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v;
    return v; },
  async put(k, v) { store.set(k, v); },
  async delete(k) { store.delete(k); },
};
const env = { APPS_KV: KV, UPLOAD_PASSWORD: "test-password", APPS_ORIGIN: "https://html-apps.example.workers.dev" };
let pass = 0, fail = 0;
function check(name, cond) { console.log((cond ? "PASS" : "FAIL") + " " + name); cond ? pass++ : fail++; }

// healthz
check("upload healthz", (await upload.fetch(new Request("https://u/healthz"), env)).status === 200);
check("apps healthz", (await apps.fetch(new Request("https://a/healthz"), env)).status === 200);
check("probe page", (await apps.fetch(new Request("https://a/probe"), env)).status === 200);

// unauthenticated upload rejected
const fd0 = new FormData();
fd0.append("file", new File(["<html><head><title>T</title></head><body>hi</body></html>"], "t.html", { type: "text/html" }));
check("unauth upload 401", (await upload.fetch(new Request("https://u/upload", { method: "POST", body: fd0 }), env)).status === 401);

// wrong password
check("wrong password 401", (await upload.fetch(new Request("https://u/login", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "no" }) }), env)).status === 401);

// login
const login = await upload.fetch(new Request("https://u/login", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "test-password" }) }), env);
const cookie = login.headers.get("set-cookie");
check("login ok + HttpOnly cookie", login.status === 200 && /HttpOnly/.test(cookie));

// upload valid html with relative ref warning
const html = `<!DOCTYPE html><html><head><title>我的工具</title></head><body><h1>hi</h1><img src="./pic.png"><script>localStorage.setItem('x',1)</script></body></html>`;
const fd = new FormData();
fd.append("file", new File([html], "tool.html", { type: "text/html" }));
const up = await upload.fetch(new Request("https://u/upload", { method: "POST", body: fd, headers: { cookie } }), env);
const upJson = await up.json();
check("upload ok", up.status === 200 && upJson.ok && /^[A-Za-z0-9_-]{22}$/.test(upJson.id));
check("relative ref warning", upJson.warnings.includes("./pic.png"));
check("url uses apps origin", upJson.url.startsWith("https://html-apps.example.workers.dev/a/"));
const id = upJson.id;

// serve app: meta injected, original content preserved
const page = await apps.fetch(new Request(`https://a/a/${id}`), env);
const pageText = await page.text();
check("app page 200", page.status === 200);
check("standalone meta injected", pageText.includes("apple-mobile-web-app-capable"));
check("manifest link injected", pageText.includes(`/a/${id}/manifest.json`));
check("original content preserved", pageText.includes("<h1>hi</h1>") && pageText.includes("我的工具"));

// manifest + icon
const man = await (await apps.fetch(new Request(`https://a/a/${id}/manifest.json`), env)).json();
check("manifest standalone + start_url", man.display === "standalone" && man.start_url === `/a/${id}` && man.name === "我的工具");
const icon = await apps.fetch(new Request(`https://a/a/${id}/icon.png`), env);
check("icon png", icon.status === 200 && icon.headers.get("content-type") === "image/png");

// etag 304
const etag = page.headers.get("etag");
check("etag 304", (await apps.fetch(new Request(`https://a/a/${id}`, { headers: { "if-none-match": etag } }), env)).status === 304);

// validation failures
async function tryUpload(file) {
  const f = new FormData(); f.append("file", file);
  return upload.fetch(new Request("https://u/upload", { method: "POST", body: f, headers: { cookie } }), env);
}
check("non-html ext rejected", (await tryUpload(new File(["<html></html>"], "x.txt"))).status === 400);
check("empty rejected", (await tryUpload(new File([""], "x.html"))).status === 400);
check("non-html content rejected", (await tryUpload(new File(["hello world"], "x.html"))).status === 400);
check("oversize rejected", (await tryUpload(new File(["<html>" + "a".repeat(2 * 1024 * 1024) + "</html>"], "x.html"))).status === 413);

// fragment html (no head) gets wrapped
const frag = await tryUpload(new File(["<body><p>frag</p></body>"], "frag.html"));
const fragJson = await frag.json();
const fragPage = await (await apps.fetch(new Request(`https://a/a/${fragJson.id}`), env)).text();
check("fragment wrapped with meta", fragPage.includes("apple-mobile-web-app-capable") && fragPage.includes("<p>frag</p>"));

// apps worker is read-only
check("apps POST 405", (await apps.fetch(new Request(`https://a/a/${id}`, { method: "POST" }), env)).status === 405);

// unknown id 404
check("unknown id 404", (await apps.fetch(new Request("https://a/a/AAAAAAAAAAAAAAAAAAAAAA"), env)).status === 404);

// delete then 410
const del = await upload.fetch(new Request(`https://u/a/${id}`, { method: "DELETE", headers: { cookie } }), env);
check("delete ok", del.status === 200);
check("deleted app 410", (await apps.fetch(new Request(`https://a/a/${id}`), env)).status === 410);

// custom icon upload
function fakePng(size) {
  const b = new Uint8Array(33);
  b.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,13], 0);
  b.set([73,72,68,82], 12); // IHDR
  const dv = new DataView(b.buffer); dv.setUint32(16, size); dv.setUint32(20, size);
  return b;
}
async function uploadWithIcon(icon180, icon512) {
  const f = new FormData();
  f.append("file", new File(["<html><head><title>IconApp</title><link rel=\"apple-touch-icon\" href=\"/old.png\"></head><body>x</body></html>"], "i.html"));
  if (icon180) f.append("icon180", new File([icon180], "icon.png", { type: "image/png" }));
  if (icon512) f.append("icon512", new File([icon512], "icon-512.png", { type: "image/png" }));
  return upload.fetch(new Request("https://u/upload", { method: "POST", body: f, headers: { cookie } }), env);
}
const iconUp = await uploadWithIcon(fakePng(180), fakePng(512));
const iconJson = await iconUp.json();
check("icon upload ok", iconUp.status === 200 && iconJson.icon === true);
const servedIcon = await apps.fetch(new Request(`https://a/a/${iconJson.id}/icon.png`), env);
check("custom icon served", servedIcon.status === 200 && servedIcon.headers.get("content-type") === "image/png"
  && new Uint8Array(await servedIcon.arrayBuffer()).length === 33);
check("icon-512 served", (await apps.fetch(new Request(`https://a/a/${iconJson.id}/icon-512.png`), env)).status === 200);
const iconManifest = await (await apps.fetch(new Request(`https://a/a/${iconJson.id}/manifest.json`), env)).json();
check("manifest has 512 icon", iconManifest.icons.some(i => i.sizes === "512x512"));
const iconPage = await (await apps.fetch(new Request(`https://a/a/${iconJson.id}`), env)).text();
check("old apple-touch-icon stripped", !iconPage.includes("/old.png") && iconPage.includes(`/a/${iconJson.id}/icon.png`));
check("non-png icon rejected", (await uploadWithIcon(new Uint8Array([1,2,3,4]), fakePng(512))).status === 400);
check("wrong-size icon rejected", (await uploadWithIcon(fakePng(100), fakePng(512))).status === 400);
check("oversize icon rejected", (await uploadWithIcon(new Uint8Array(600*1024), fakePng(512))).status === 413);
check("partial icon rejected", (await uploadWithIcon(fakePng(180), null)).status === 400);
await upload.fetch(new Request(`https://u/a/${iconJson.id}`, { method: "DELETE", headers: { cookie } }), env);
check("deleted icon 410", (await apps.fetch(new Request(`https://a/a/${iconJson.id}/icon.png`), env)).status === 410);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
