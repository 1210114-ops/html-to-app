// Versioned projects: version blobs + meta pointer switch, rollback,
// retention (default 3 versions), optimistic-lock rev, lazy migration.
import { sha256Hex, sha256BytesHex, extractTitle, listAllKeys } from "./shared.js";
import { audit, canAccessProject } from "./auth.js";

export const MAX_VERSIONS = 3;
export const MAX_PROJECTS_PER_USER = 100;
export const MAX_USER_BYTES = 200 * 1024 * 1024; // non-admin total project bytes

// Version blob keys carry a random suffix so two concurrent publishes that
// both compute the same version number cannot overwrite each other's blob.
// Older records without `blob` fall back to the deterministic v{n} key.
const randSuffix = () => [...crypto.getRandomValues(new Uint8Array(6))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
export const blobKeyFor = (id, version) =>
  (version && version.blob) || `html:${id}:v${version ? version.v : 1}`;
export const iconKeyFor = (kind, id, version) =>
  (version && (kind === "icon180" ? version.iconKey180 : version.iconKey512)) ||
  `${kind}:${id}:v${version ? version.iconVersion : 1}`;

export async function getMeta(env, id) {
  if (env.DB && env.READ_META_D1 === "on") {
    try {
      const row = await env.DB.prepare("SELECT meta_json FROM projects WHERE id=?").bind(id).first();
      if (row) return JSON.parse(row.meta_json);
    } catch {}
  }
  const raw = await env.APPS_KV.get(`meta:${id}`);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; } // corrupt meta: absent
}
export async function saveMeta(env, meta) {
  await env.APPS_KV.put(`meta:${meta.id}`, JSON.stringify(meta));
  if (env.DB) { // D1 shadow dual-write; KV remains source of truth
    try { await env.DB.prepare("INSERT OR REPLACE INTO projects VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(meta.id, meta.owner || null, meta.title || null, meta.slug || null,
        meta.disabled ? 1 : 0, meta.deleted ? 1 : 0, meta.expiresAt || null,
        meta.updatedAt || null, JSON.stringify(meta)).run(); } catch {}
  }
}

export const currentVersion = (meta) =>
  meta.versions ? meta.versions.find((v) => v.v === meta.currentVersion) : null;

// Synthesize a v1 view for legacy (pre-versioning) metas without writing.
export function normalizeMeta(meta) {
  if (meta.versions) return meta;
  return {
    ...meta, owner: meta.owner || null, rev: meta.rev || 1,
    currentVersion: 1, updatedAt: meta.updatedAt || meta.createdAt,
    versions: [{
      v: 1, size: meta.size, sha256: meta.sha256, createdAt: meta.createdAt,
      by: null, note: "", iconSha: meta.iconSha || null, iconVersion: meta.icon ? 1 : null,
      iconBytes: meta.iconBytes || 0,
    }],
  };
}

// Lazy migration: copy legacy blobs to versioned keys, then persist meta.
// Legacy keys stay as mirrors so old code can still serve during transition.
export async function ensureMigrated(env, meta) {
  if (meta.versions) return meta;
  const html = await env.APPS_KV.get(`html:${meta.id}`);
  if (html) await env.APPS_KV.put(`html:${meta.id}:v1`, html);
  if (meta.icon) {
    for (const kind of ["icon180", "icon512"]) {
      const buf = await env.APPS_KV.get(`${kind}:${meta.id}`, "arrayBuffer");
      if (buf) await env.APPS_KV.put(`${kind}:${meta.id}:v1`, new Uint8Array(buf));
    }
  }
  const migrated = normalizeMeta(meta);
  await saveMeta(env, migrated);
  return migrated;
}

export function publicMeta(meta, appsOrigin) {
  const m = normalizeMeta(meta);
  const cur = currentVersion(m);
  return {
    id: m.id, title: m.title, owner: m.owner || null,
    url: `${appsOrigin}/a/${m.id}`,
    iconUrl: `${appsOrigin}/a/${m.id}/icon.png`,
    hasIcon: !!(cur && cur.iconSha),
    currentVersion: m.currentVersion, versionCount: m.versions.length,
    size: cur ? cur.size : m.size, rev: m.rev || 1,
    disabled: !!m.disabled, deleted: !!m.deleted,
    expiresAt: m.expiresAt || null,
    expired: !!(m.expiresAt && Date.now() > Date.parse(m.expiresAt)),
    tags: m.tags || [], pinned: !!m.pinned, slug: m.slug || null,
    shortUrl: m.slug ? `${appsOrigin}/a/${m.slug}` : null,
    retention: m.retention || MAX_VERSIONS,
    pinnedVersions: m.pinnedVersions || [],
    createdAt: m.createdAt, updatedAt: m.updatedAt || m.createdAt,
    totalBytes: m.versions.reduce((s, v) => s + (v.size || 0) + (v.iconBytes || 0), 0),
  };
}
export const publicVersions = (meta) =>
  normalizeMeta(meta).versions.map((v) => {
    const { blob, iconKey180, iconKey512, ...pub } = v;
    return { ...pub, current: v.v === meta.currentVersion,
      pinned: (meta.pinnedVersions || []).includes(v.v) };
  });

async function writeVersionBlobs(env, id, v, html, icons) {
  const suffix = randSuffix();
  const keys = { blob: `html:${id}:v${v}:${suffix}`, iconKey180: null, iconKey512: null };
  await env.APPS_KV.put(keys.blob, html);
  if (icons) {
    keys.iconKey180 = `icon180:${id}:v${v}:${suffix}`;
    keys.iconKey512 = `icon512:${id}:v${v}:${suffix}`;
    await env.APPS_KV.put(keys.iconKey180, icons.icon180Bytes);
    await env.APPS_KV.put(keys.iconKey512, icons.icon512Bytes);
  }
  return keys;
}
// Legacy mirror keys (html:{id}, icon*:{id}) are no longer written: the
// content worker reads version keys. Stale mirrors are deleted on write
// paths so they can never serve outdated content.
async function clearLegacyMirrors(env, id, { iconsOnly = false } = {}) {
  if (!iconsOnly) await env.APPS_KV.delete(`html:${id}`);
  await env.APPS_KV.delete(`icon180:${id}`);
  await env.APPS_KV.delete(`icon512:${id}`);
}

// Plan pruning (mutates meta.versions) and return removed records. Blob
// deletion happens only AFTER saveMeta switches the pointer, so a failed
// meta write never leaves the live meta pointing at deleted blobs.
function planPrune(meta) {
  const retention = Math.max(1, Math.min(100, meta.retention || MAX_VERSIONS));
  const pinnedSet = new Set(meta.pinnedVersions || []);
  const sorted = [...meta.versions].sort((a, b) => a.v - b.v);
  const keepSet = new Set(sorted
    .filter((v) => v.v === meta.currentVersion || pinnedSet.has(v.v)).map((v) => v.v));
  for (const v of sorted.slice(-retention)) keepSet.add(v.v);
  const removed = sorted.filter((v) => !keepSet.has(v.v));
  meta.versions = meta.versions.filter((v) => keepSet.has(v.v));
  return removed;
}
async function deletePrunedBlobs(env, meta, removed) {
  for (const old of removed) {
    await env.APPS_KV.delete(blobKeyFor(meta.id, old));
    const iconStillUsed = meta.versions.some((v) =>
      v.iconVersion === old.iconVersion && v.iconKey180 === old.iconKey180);
    if (old.iconVersion && !iconStillUsed) {
      await env.APPS_KV.delete(iconKeyFor("icon180", meta.id, old));
      await env.APPS_KV.delete(iconKeyFor("icon512", meta.id, old));
    }
  }
}

// Per-account quota (admin exempt): project count + total version bytes.
async function checkQuota(env, principal, { isNew, addBytes }) {
  if (principal.role === "admin" && !principal.token) return;
  let count = 0, bytes = 0;
  const metaNames = await listAllKeys(env, "meta:");
  const metaRaws = await Promise.all(metaNames.map((n) => env.APPS_KV.get(n)));
  for (const raw of metaRaws) {
    if (!raw) continue;
    let m; try { m = JSON.parse(raw); } catch { continue; }
    if (m.deleted || m.owner !== principal.username) continue;
    count++;
    bytes += normalizeMeta(m).versions
      .reduce((sum, v) => sum + (v.size || 0) + (v.iconBytes || 0), 0);
  }
  const fail = (msg) => { const e = new Error(msg); e.code = "QUOTA"; throw e; };
  if (isNew && count >= MAX_PROJECTS_PER_USER)
    fail(`專案數已達上限 ${MAX_PROJECTS_PER_USER} 個`);
  if (bytes + addBytes > MAX_USER_BYTES)
    fail(`專案總量將超過 ${MAX_USER_BYTES / 1048576}MB 上限（目前 ${(bytes / 1048576).toFixed(1)}MB）`);
}

// Create a new project at v1, or append a version to an existing project.
// icons: { icon180Bytes, icon512Bytes } | null (null = inherit previous icon).
// KV is eventually consistent: a put-then-get can briefly miss. Retry the
// read-back a few times before declaring STORE_VERIFY, otherwise a good
// publish 503s and the user's retry creates a duplicate project.
async function verifyBlob(env, key, sha) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const back = await env.APPS_KV.get(key);
    if (back && (await sha256Hex(back)) === sha) return true;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

export async function publishVersion(env, principal, {
  id, existingMeta, html, fileSize, fileName, title, note, icons, expectedRev, requestId,
}) {
  const sha = await sha256Hex(html);
  const iconSha = icons ? await sha256BytesHex(icons.icon180Bytes) : null;
  const iconBytes = icons ? icons.icon180Bytes.length + icons.icon512Bytes.length : 0;
  const now = new Date().toISOString();
  await checkQuota(env, principal, { isNew: !existingMeta, addBytes: fileSize + iconBytes });

  if (!existingMeta) {
    const keys = await writeVersionBlobs(env, id, 1, html, icons);
    // Read-back verify BEFORE the meta pointer goes live.
    if (!(await verifyBlob(env, keys.blob, sha))) throw new Error("STORE_VERIFY");
    const meta = {
      id, title: title || extractTitle(html, (fileName || "Web App").replace(/\.html?$/i, "")),
      owner: principal.username,
      size: fileSize, sha256: sha, icon: !!icons, iconSha,
      currentVersion: 1, rev: 1, disabled: false, deleted: false,
      createdAt: now, updatedAt: now,
      versions: [{ v: 1, size: fileSize, sha256: sha, createdAt: now,
        by: principal.username, note: note || "", iconSha,
        iconVersion: icons ? 1 : null, iconBytes, ...keys }],
    };
    await saveMeta(env, meta);
    await audit(env, principal.username, "project.create", { id, title: meta.title, request_id: requestId || null });
    return meta;
  }

  let meta = await ensureMigrated(env, existingMeta);
  // Optimistic lock is mandatory for updates (no silent last-writer-wins).
  if (expectedRev == null || Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT"); e.code = "CONFLICT"; throw e;
  }
  const prev = currentVersion(meta);
  const v = Math.max(...meta.versions.map((x) => x.v)) + 1;
  const keys = await writeVersionBlobs(env, id, v, html, icons);
  if (!(await verifyBlob(env, keys.blob, sha))) throw new Error("STORE_VERIFY");
  const version = {
    v, size: fileSize, sha256: sha, createdAt: now, by: principal.username,
    note: note || "",
    iconSha: icons ? iconSha : (prev ? prev.iconSha : null),
    iconVersion: icons ? v : (prev ? prev.iconVersion : null),
    iconBytes: icons ? iconBytes : 0,
    blob: keys.blob,
    iconKey180: icons ? keys.iconKey180 : (prev ? prev.iconKey180 || null : null),
    iconKey512: icons ? keys.iconKey512 : (prev ? prev.iconKey512 || null : null),
  };
  meta.versions.push(version);
  meta.currentVersion = v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = now;
  meta.size = fileSize; meta.sha256 = sha;
  meta.icon = !!version.iconSha; meta.iconSha = version.iconSha;
  if (title) meta.title = title;
  const removed = planPrune(meta);
  await saveMeta(env, meta); // atomic pointer switch first...
  await deletePrunedBlobs(env, meta, removed); // ...then delete old blobs
  await clearLegacyMirrors(env, id);
  await audit(env, principal.username, "project.update", { id, version: v, request_id: requestId || null });
  return meta;
}

export async function rollbackVersion(env, principal, meta, version, expectedRev) {
  meta = await ensureMigrated(env, meta);
  if (expectedRev != null && Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT"); e.code = "CONFLICT"; throw e;
  }
  const target = meta.versions.find((v) => v.v === Number(version));
  if (!target) return null;
  const html = await env.APPS_KV.get(blobKeyFor(meta.id, target));
  if (!html) return null;
  meta.currentVersion = target.v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = new Date().toISOString();
  meta.size = target.size; meta.sha256 = target.sha256;
  meta.icon = !!target.iconSha; meta.iconSha = target.iconSha;
  await saveMeta(env, meta);
  // No legacy mirrors anymore; clear stale ones (incl. icon mirror when the
  // target version has no icon, so the old icon cannot keep being served).
  await clearLegacyMirrors(env, meta.id);
  await audit(env, principal.username, "project.rollback", { id: meta.id, version: target.v });
  return meta;
}

export async function deleteProject(env, principal, meta) {
  meta = normalizeMeta(meta);
  for (const v of meta.versions) {
    await env.APPS_KV.delete(blobKeyFor(meta.id, v));
    if (v.iconVersion) {
      await env.APPS_KV.delete(iconKeyFor("icon180", meta.id, v));
      await env.APPS_KV.delete(iconKeyFor("icon512", meta.id, v));
    }
  }
  await env.APPS_KV.delete(`stats:${meta.id}`);
  await env.APPS_KV.delete(`html:${meta.id}`);
  await env.APPS_KV.delete(`icon180:${meta.id}`);
  await env.APPS_KV.delete(`icon512:${meta.id}`);
  meta.deleted = true;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = new Date().toISOString();
  await saveMeta(env, meta);
  if (meta.slug) await env.APPS_KV.delete(`slug:${meta.slug}`).catch(() => {});
  await audit(env, principal.username, "project.delete", { id: meta.id });
  return meta;
}

let d1Fail = { n: 0, until: 0 };
export async function listProjects(env, principal, appsOrigin) {
  if (env.DB && env.READ_META_D1 === "on" && Date.now() > d1Fail.until) {
    try {
      const { results } = await env.DB.prepare(
        "SELECT meta_json FROM projects WHERE deleted=0").all();
      const metas = results.map((r) => JSON.parse(r.meta_json))
        .filter((m) => canAccessProject(principal, m));
      const stats = await Promise.all(metas.map((m) => env.APPS_KV.get(`stats:${m.id}`)));
      const out = metas.map((meta, i) => {
        const pm = publicMeta(meta, appsOrigin);
        try { const st = stats[i] ? JSON.parse(stats[i]) : null;
          pm.opens = st ? st.opens || 0 : 0; pm.lastOpenAt = st ? st.lastOpenAt : null;
        } catch { pm.opens = 0; pm.lastOpenAt = null; }
        return pm;
      });
      out.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
      return out;
    } catch { d1Fail.n++; if (d1Fail.n >= 3) { d1Fail.until = Date.now() + 60000; d1Fail.n = 0; } }
  }
  let names;
  try { names = await listAllKeys(env, "meta:"); }
  catch { return []; } // K5 429 degrade: empty list, no 500
  const raws = await Promise.all(names.map((n) => env.APPS_KV.get(n)));
  const metas = [];
  for (const raw of raws) {
    if (!raw) continue;
    let meta; try { meta = JSON.parse(raw); } catch { continue; }
    if (meta.deleted || !canAccessProject(principal, meta)) continue;
    metas.push(meta);
  }
  const stats = await Promise.all(metas.map((m) => env.APPS_KV.get(`stats:${m.id}`)));
  const out = metas.map((meta, i) => {
    const pm = publicMeta(meta, appsOrigin);
    try {
      const st = stats[i] ? JSON.parse(stats[i]) : null;
      pm.opens = st ? st.opens || 0 : 0;
      pm.lastOpenAt = st ? st.lastOpenAt : null;
    } catch { pm.opens = 0; pm.lastOpenAt = null; }
    return pm;
  });
  out.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return out;
}

let statsCache = { at: 0, val: null };
export async function storageStats(env) {
  if (statsCache.val && Date.now() - statsCache.at < 45000) return statsCache.val;
  if (env.DB && env.READ_META_D1 === "on") {
    try {
      const { results } = await env.DB.prepare(
        "SELECT meta_json FROM projects WHERE deleted=0").all();
      let projects = 0, versions = 0, htmlBytes = 0, iconBytes = 0;
      const byOwner = {};
      for (const r of results) {
        const meta = normalizeMeta(JSON.parse(r.meta_json));
        projects++; let ob = 0;
        for (const v of meta.versions) { versions++; htmlBytes += v.size || 0;
          iconBytes += v.iconBytes || 0; ob += (v.size || 0) + (v.iconBytes || 0); }
        byOwner[meta.owner || "(legacy)"] = (byOwner[meta.owner || "(legacy)"] || 0) + ob;
      }
      const ac = await env.DB.prepare("SELECT COUNT(*) c FROM audit").first();
      const val = { projects, versions, htmlBytes, iconBytes, totalOpens: 0,
        backupBytes: 0, auditKeys: ac ? ac.c : 0,
        totalBytes: htmlBytes + iconBytes, quotaBytes: 1024 * 1024 * 1024, byOwner,
        note: "D1 統計（不含備份空間細項）" };
      statsCache = { at: Date.now(), val };
      return val;
    } catch {}
  }
  let projects = 0, versions = 0, htmlBytes = 0, iconBytes = 0;
  const byOwner = {};
  const metaNames = await listAllKeys(env, "meta:");
  for (const raw of await Promise.all(metaNames.map((n) => env.APPS_KV.get(n)))) {
    if (!raw) continue;
    let parsed; try { parsed = JSON.parse(raw); } catch { continue; }
    const meta = normalizeMeta(parsed);
    if (meta.deleted) continue;
    projects++;
    let ownerBytes = 0;
    for (const v of meta.versions) {
      versions++;
      htmlBytes += v.size || 0;
      iconBytes += v.iconBytes || 0;
      ownerBytes += (v.size || 0) + (v.iconBytes || 0);
    }
    const owner = meta.owner || "(legacy)";
    byOwner[owner] = (byOwner[owner] || 0) + ownerBytes;
  }
  let totalOpens = 0;
  const statsNames = await listAllKeys(env, "stats:");
  for (const raw of await Promise.all(statsNames.map((n) => env.APPS_KV.get(n)))) {
    if (!raw) continue;
    try { totalOpens += JSON.parse(raw).opens || 0; } catch {}
  }
  // Backup-space and audit usage, so the overview is not systematically low.
  let backupBytes = 0;
  const bkNames = await listAllKeys(env, "backupmeta:");
  for (const raw of await Promise.all(bkNames.map((n) => env.APPS_KV.get(n)))) {
    if (!raw) continue;
    try { backupBytes += JSON.parse(raw).storedBytes || 0; } catch {}
  }
  const auditKeys = (await listAllKeys(env, "audit:")).length;
  return {
    projects, versions, htmlBytes, iconBytes, totalOpens, backupBytes, auditKeys,
    totalBytes: htmlBytes + iconBytes + backupBytes,
    quotaBytes: 1024 * 1024 * 1024, byOwner,
    note: "估算值：專案版本＋圖標＋備份空間（gzip 後）；不含 audit 內容、session 與 KV 內部開銷",
  };
}
