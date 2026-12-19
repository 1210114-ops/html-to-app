#!/usr/bin/env node
// Restore an HTML-to-App system backup into a KV namespace.
// Usage:
//   HTA_BACKUP_PASSPHRASE=... node tools/restore.mjs backup-encrypted.json          (dry-run)
//   HTA_BACKUP_PASSPHRASE=... CLOUDFLARE_API_TOKEN=... node tools/restore.mjs \
//     backup-encrypted.json --apply --account <id> --namespace <id>
// Plain (unencrypted) export JSON from the admin backend is also accepted.
// Sessions/rate-limit keys are never restored. Remember: account logins need
// the original PASSWORD_PEPPER Worker secret, which is NOT in the backup.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { decryptBackup } from "./backup-crypto.mjs";

const [file, ...args] = process.argv.slice(2);
if (!file) { console.error("usage: restore.mjs <backup.json> [--apply --account ID --namespace ID]"); process.exit(1); }
const apply = args.includes("--apply");
const argVal = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };

let text = readFileSync(file, "utf8");
// Manifest with parts: reassemble the envelope from sibling part files.
try {
  const man = JSON.parse(text);
  if (Array.isArray(man.parts) && man.parts.length)
    text = man.parts.map((part) => readFileSync(join(dirname(file), part), "utf8")).join("");
} catch {}
if (text.includes("hta-backup-encrypted-v1")) {
  const pass = process.env.HTA_BACKUP_PASSPHRASE;
  if (!pass) { console.error("set HTA_BACKUP_PASSPHRASE"); process.exit(1); }
  let bytes = await decryptBackup(text, pass);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
  text = new TextDecoder().decode(bytes);
}
const backup = JSON.parse(text);
const entries = Object.entries(backup.entries || {});
const SKIP = ["session:", "ratelimit:", "audit:"];
const todo = entries.filter(([k]) => !SKIP.some((p) => k.startsWith(p)));
const byPrefix = {};
let total = 0;
for (const [k, v] of todo) {
  const pre = k.split(":")[0] + ":";
  byPrefix[pre] = (byPrefix[pre] || 0) + 1;
  total += v.bytes || 0;
}
console.log(`backup exportedAt=${backup.exportedAt || "?"} keys=${todo.length} bytes=${total}`);
console.log("by prefix:", byPrefix);
if (!apply) { console.log("dry-run only; pass --apply --account ID --namespace ID to write"); process.exit(0); }

const account = argVal("--account"), ns = argVal("--namespace");
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!account || !ns || !token) { console.error("--apply needs --account, --namespace, CLOUDFLARE_API_TOKEN"); process.exit(1); }
let done = 0;
for (const [k, v] of todo) {
  const body = v.encoding === "base64" ? Buffer.from(v.data, "base64") : v.data;
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${ns}/values/${encodeURIComponent(k)}`,
    { method: "PUT", headers: { authorization: `Bearer ${token}` }, body });
  if (!r.ok) { console.error("failed", k, r.status); process.exit(1); }
  if (++done % 20 === 0) console.log(done, "/", todo.length);
}
console.log("restored", done, "keys. Verify healthz and a project link next.");
