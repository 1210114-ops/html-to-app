// Per-account project backup space: gzip snapshots in KV, quota on stored bytes.
// Keys: backup:{username}:{id} (gzip binary), backupmeta:{username}:{id} (JSON),
// backupindex:{username} ({ ids, usedBytes } cache; metas are the source of truth).
import { getUser, audit } from "./auth.js";
import { getMeta, ensureMigrated, normalizeMeta, publishVersion, saveMeta,
  blobKeyFor, iconKeyFor, rollbackVersion } from "./projects.js";
import { newAppId, listAllKeys, validatePngIcon } from "./shared.js";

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
  // ?? semantics: an explicit 0 disables backup space; only unset = default.
  return (u && u.backupQuotaBytes) ?? DEFAULT_BACKUP_QUOTA;
}

export async function listBackups(env, username) {
  const metas = [];
  for (const name of await listAllKeys(env, `backupmeta:${username}:`)) {
    const raw = await env.APPS_KV.get(name);
    if (!raw) continue;
    try { metas.push(JSON.parse(raw)); } catch {} // skip corrupt meta, keep listing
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
  const warnings = [];
  const readHtml = (ver) => env.APPS_KV.get(blobKeyFor(projectId, ver));
  const cur = m.versions.find((v) => v.v === m.currentVersion);
  const html = await readHtml(cur);
  if (!html) return { error: ["STORE", "內容暫時不可用", 503] };
  let icons = null;
  if (cur && cur.iconVersion) {
    const i180 = await env.APPS_KV.get(iconKeyFor("icon180", projectId, cur), "arrayBuffer");
    const i512 = await env.APPS_KV.get(iconKeyFor("icon512", projectId, cur), "arrayBuffer");
    if (i180 && i512) icons = { icon180: b64encode(new Uint8Array(i180)), icon512: b64encode(new Uint8Array(i512)) };
    else warnings.push("圖標遺失，備份不含圖標");
  }
  const payload = {
    title: m.title, projectId, version: m.currentVersion, html, icons,
    versions: null,
  };
  if (includeVersions) {
    payload.versions = [];
    for (const v of m.versions) {
      const vh = v.v === m.currentVersion ? html : await readHtml(v);
      if (vh) payload.versions.push({ v: v.v, html: vh, note: v.note || "", createdAt: v.createdAt });
      else warnings.push(`版本 v${v.v} 內容遺失，未納入備份`);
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
    sha256: await sha256Hex(raw), hasIcon: !!icons, warnings,
  };
  await env.APPS_KV.put(`backup:${principal.username}:${id}`, gz);
  await env.APPS_KV.put(`backupmeta:${principal.username}:${id}`, JSON.stringify(bmeta));
  await saveIndex(env, principal.username);
  await audit(env, principal.username, "backup.create",
    { id, projectId, storedBytes: gz.length });
  return { backup: bmeta, usedBytes: used + gz.length, quotaBytes: quota, warnings };
}

export async function getBackupMeta(env, username, id) {
  const raw = await env.APPS_KV.get(`backupmeta:${username}:${id}`);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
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
  const got = await readBackupPayload(env, principal.username, id);
  if (!got) return { error: ["VALIDATE", "備份不存在", 404] };
  const { bmeta, payload } = got;
  let icons = null;
  if (payload.icons) {
    const icon180Bytes = b64decode(payload.icons.icon180);
    const icon512Bytes = b64decode(payload.icons.icon512);
    if (validatePngIcon(icon180Bytes, 180) && validatePngIcon(icon512Bytes, 512))
      icons = { icon180Bytes, icon512Bytes };
  }
  // Version list to replay, oldest first; single-version backups replay one.
  const versions = (Array.isArray(payload.versions) && payload.versions.length)
    ? [...payload.versions].sort((a, b) => a.v - b.v)
    : [{ v: bmeta.version, html: payload.html, note: "" }];
  const bytesOf = (h) => new TextEncoder().encode(h).length;

  if (mode === "overwrite") {
    const existing = await getMeta(env, payload.projectId);
    if (!existing || existing.deleted)
      return { error: ["VALIDATE", "原專案已不存在，只能還原成新專案", 404] };
    if (principal.role !== "admin" && existing.owner !== principal.username)
      return { error: ["FORBIDDEN", "無權覆蓋此專案", 403] };
    if (expectedRev == null || Number(expectedRev) !== (existing.rev || 1))
      return { error: ["CONFLICT", "專案已被其他操作更新，請重新整理", 409] };
    // Retention must not prune the versions being restored.
    let meta = await ensureMigrated(env, existing);
    if ((meta.retention || 3) < versions.length) {
      meta.retention = Math.min(100, versions.length);
      await saveMeta(env, meta);
    }
    const mapped = new Map();
    for (const ver of versions) {
      meta = await publishVersion(env, principal, {
        id: meta.id, existingMeta: meta, html: ver.html,
        fileSize: bytesOf(ver.html), fileName: "backup.html",
        title: payload.title, note: `還原備份 v${ver.v}`,
        icons: ver.v === bmeta.version ? icons : null, expectedRev: meta.rev,
      });
      mapped.set(ver.v, meta.currentVersion);
    }
    const targetNew = mapped.get(bmeta.version);
    if (targetNew && meta.currentVersion !== targetNew)
      meta = await rollbackVersion(env, principal, meta, targetNew, meta.rev);
    // Overwrite restore revives the link: clear expiry/disabled explicitly.
    if (meta.expiresAt || meta.disabled) {
      meta.expiresAt = null; meta.disabled = false;
      meta.rev = (meta.rev || 1) + 1;
      await saveMeta(env, meta);
    }
    await audit(env, principal.username, "backup.restore", { id, mode, projectId: meta.id });
    return { project: meta, mode };
  }

  const newId = newAppId();
  let meta = null;
  const mapped = new Map();
  for (const ver of versions) {
    meta = await publishVersion(env, principal, {
      id: newId, existingMeta: meta, html: ver.html,
      fileSize: bytesOf(ver.html), fileName: "backup.html",
      title: (payload.title + "（還原）").slice(0, 120),
      note: `還原備份 v${ver.v}`,
      icons: ver.v === bmeta.version ? icons : null,
      expectedRev: meta ? meta.rev : undefined,
    });
    mapped.set(ver.v, meta.currentVersion);
    if ((meta.retention || 3) < versions.length) {
      meta.retention = Math.min(100, versions.length);
      await saveMeta(env, meta);
    }
  }
  const targetNew = mapped.get(bmeta.version);
  if (targetNew && meta.currentVersion !== targetNew)
    meta = await rollbackVersion(env, principal, meta, targetNew, meta.rev);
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
