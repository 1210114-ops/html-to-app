// Per-account project backup space: gzip snapshots in KV, quota on stored bytes.
// Keys: backup:{username}:{id} (gzip binary), backupmeta:{username}:{id} (JSON),
// backupindex:{username} ({ ids, usedBytes } cache; metas are the source of truth).
import { getUser, audit } from "./auth.js";
import { getMeta, ensureMigrated, normalizeMeta, publishVersion } from "./projects.js";
import { newAppId } from "./shared.js";

export const DEFAULT_BACKUP_QUOTA = 10 * 1024 * 1024;
const MAX_DECOMPRESSED = 32 * 1024 * 1024; // zip-bomb guard

const b64encode = (bytes) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192)
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
};
const b64decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const chunks = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_DECOMPRESSED) throw new Error("BACKUP_TOO_LARGE");
    chunks.push(value);
  }
  const out = new Uint8Array(total); let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function backupQuota(env, username) {
  const u = await getUser(env, username);
  return (u && u.backupQuotaBytes) || DEFAULT_BACKUP_QUOTA;
}

export async function listBackups(env, username) {
  const listed = await env.APPS_KV.list({ prefix: `backupmeta:${username}:`, limit: 1000 });
  const metas = [];
  for (const k of listed.keys) {
    const raw = await env.APPS_KV.get(k.name);
    if (raw) metas.push(JSON.parse(raw));
  }
  metas.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return metas;
}
export const usedBytes = (metas) => metas.reduce((s, m) => s + (m.storedBytes || 0), 0);

async function saveIndex(env, username) {
  const metas = await listBackups(env, username);
  await env.APPS_KV.put(`backupindex:${username}`,
    JSON.stringify({ ids: metas.map((m) => m.id), usedBytes: usedBytes(metas) }));
  return metas;
}

export async function createBackup(env, principal, { projectId, note, includeVersions }) {
  const meta = await getMeta(env, projectId);
  if (!meta || meta.deleted) return { error: ["VALIDATE", "專案不存在", 404] };
  const migrated = await ensureMigrated(env, meta);
  const m = normalizeMeta(migrated);
  const readHtml = (v) => env.APPS_KV.get(`html:${projectId}:v${v}`);
  const html = await readHtml(m.currentVersion);
  if (!html) return { error: ["STORE", "內容暫時不可用", 503] };
  const cur = m.versions.find((v) => v.v === m.currentVersion);
  let icons = null;
  if (cur && cur.iconVersion) {
    const i180 = await env.APPS_KV.get(`icon180:${projectId}:v${cur.iconVersion}`, "arrayBuffer");
    const i512 = await env.APPS_KV.get(`icon512:${projectId}:v${cur.iconVersion}`, "arrayBuffer");
    if (i180 && i512) icons = { icon180: b64encode(new Uint8Array(i180)), icon512: b64encode(new Uint8Array(i512)) };
  }
  const payload = {
    title: m.title, projectId, version: m.currentVersion, html, icons,
    versions: null,
  };
  if (includeVersions) {
    payload.versions = [];
    for (const v of m.versions) {
      const vh = v.v === m.currentVersion ? html : await readHtml(v.v);
      if (vh) payload.versions.push({ v: v.v, html: vh, note: v.note || "", createdAt: v.createdAt });
    }
  }
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const gz = await gzip(raw);
  const quota = await backupQuota(env, principal.username);
  const used = usedBytes(await listBackups(env, principal.username));
  if (used + gz.length > quota)
    return { error: ["BACKUP_QUOTA",
      `備份空間不足：已用 ${used} / ${quota} bytes，此備份需 ${gz.length} bytes，請先刪除舊備份`, 409],
      usedBytes: used, quotaBytes: quota, neededBytes: gz.length };
  const id = newAppId();
  const bmeta = {
    id, username: principal.username, projectId, title: m.title,
    version: m.currentVersion, includeVersions: !!includeVersions,
    note: String(note || "").slice(0, 200),
    createdAt: new Date().toISOString(),
    rawBytes: raw.length, storedBytes: gz.length,
    sha256: await sha256Hex(raw), hasIcon: !!icons,
  };
  await env.APPS_KV.put(`backup:${principal.username}:${id}`, gz);
  await env.APPS_KV.put(`backupmeta:${principal.username}:${id}`, JSON.stringify(bmeta));
  await saveIndex(env, principal.username);
  await audit(env, principal.username, "backup.create",
    { id, projectId, storedBytes: gz.length });
  return { backup: bmeta, usedBytes: used + gz.length, quotaBytes: quota };
}

export async function getBackupMeta(env, username, id) {
  const raw = await env.APPS_KV.get(`backupmeta:${username}:${id}`);
  return raw ? JSON.parse(raw) : null;
}

export async function readBackupPayload(env, username, id) {
  const bmeta = await getBackupMeta(env, username, id);
  if (!bmeta) return null;
  const gz = await env.APPS_KV.get(`backup:${username}:${id}`, "arrayBuffer");
  if (!gz) throw new Error("BACKUP_MISSING");
  const raw = await gunzip(new Uint8Array(gz));
  if ((await sha256Hex(raw)) !== bmeta.sha256) throw new Error("BACKUP_CORRUPT");
  return { bmeta, payload: JSON.parse(new TextDecoder().decode(raw)) };
}

export async function restoreBackup(env, principal, id, { mode, expectedRev }) {
  const { bmeta, payload } = await readBackupPayload(env, principal.username, id);
  const icons = payload.icons ? {
    icon180Bytes: b64decode(payload.icons.icon180),
    icon512Bytes: b64decode(payload.icons.icon512),
  } : null;
  const htmlBytes = new TextEncoder().encode(payload.html).length;
  if (mode === "overwrite") {
    const existing = await getMeta(env, payload.projectId);
    if (!existing || existing.deleted)
      return { error: ["VALIDATE", "原專案已不存在，只能還原成新專案", 404] };
    if (principal.role !== "admin" && existing.owner !== principal.username)
      return { error: ["FORBIDDEN", "無權覆蓋此專案", 403] };
    const meta = await publishVersion(env, principal, {
      id: existing.id, existingMeta: existing, html: payload.html,
      fileSize: htmlBytes, fileName: "backup.html", title: payload.title,
      note: `還原備份 v${bmeta.version}`, icons, expectedRev,
    });
    await audit(env, principal.username, "backup.restore", { id, mode, projectId: meta.id });
    return { project: meta, mode };
  }
  const newId = newAppId();
  const meta = await publishVersion(env, principal, {
    id: newId, existingMeta: null, html: payload.html,
    fileSize: htmlBytes, fileName: "backup.html",
    title: (payload.title + "（還原）").slice(0, 120),
    note: `還原備份 v${bmeta.version}`, icons,
  });
  await audit(env, principal.username, "backup.restore", { id, mode: "new", projectId: meta.id });
  return { project: meta, mode: "new" };
}

export async function deleteBackup(env, actor, username, id) {
  const bmeta = await getBackupMeta(env, username, id);
  if (!bmeta) return false;
  await env.APPS_KV.delete(`backup:${username}:${id}`);
  await env.APPS_KV.delete(`backupmeta:${username}:${id}`);
  await saveIndex(env, username);
  await audit(env, actor, "backup.delete", { id, username });
  return true;
}

export async function deleteAllBackups(env, username) {
  const metas = await listBackups(env, username);
  for (const m of metas) {
    await env.APPS_KV.delete(`backup:${username}:${m.id}`);
    await env.APPS_KV.delete(`backupmeta:${username}:${m.id}`);
  }
  await env.APPS_KV.delete(`backupindex:${username}`);
  return metas.length;
}
