// Local test harness: mock KV, exercise both workers end to end.
import upload from "../workers/upload.js";
import apps from "../workers/apps.js";

const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
