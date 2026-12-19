// Versioned projects: version blobs + meta pointer switch, rollback,
// retention (10 versions), optimistic-lock rev, lazy migration of legacy apps.
import { sha256Hex, sha256BytesHex, extractTitle } from "./shared.js";
import { audit, canAccessProject } from "./auth.js";

export const MAX_VERSIONS = 10;

export async function getMeta(env, id) {
  const raw = await env.APPS_KV.get(`meta:${id}`);
  return raw ? JSON.parse(raw) : null;
}
export const saveMeta = (env, meta) =>
  env.APPS_KV.put(`meta:${meta.id}`, JSON.stringify(meta));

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
    tags: m.tags || [], pinned: !!m.pinned,
    retention: m.retention || MAX_VERSIONS,
    pinnedVersions: m.pinnedVersions || [],
    createdAt: m.createdAt, updatedAt: m.updatedAt || m.createdAt,
    totalBytes: m.versions.reduce((s, v) => s + (v.size || 0) + (v.iconBytes || 0), 0),
  };
}
export const publicVersions = (meta) =>
  normalizeMeta(meta).versions.map((v) => ({ ...v,
    current: v.v === meta.currentVersion,
    pinned: (meta.pinnedVersions || []).includes(v.v) }));

async function writeVersionBlobs(env, id, v, html, icons) {
  await env.APPS_KV.put(`html:${id}:v${v}`, html);
  if (icons) {
    await env.APPS_KV.put(`icon180:${id}:v${v}`, icons.icon180Bytes);
    await env.APPS_KV.put(`icon512:${id}:v${v}`, icons.icon512Bytes);
  }
}
// Mirror current version onto legacy keys (rollback compatibility).
async function mirrorLegacy(env, id, html, icons) {
  await env.APPS_KV.put(`html:${id}`, html);
  if (icons) {
    await env.APPS_KV.put(`icon180:${id}`, icons.icon180Bytes);
    await env.APPS_KV.put(`icon512:${id}`, icons.icon512Bytes);
  }
}

async function pruneVersions(env, meta) {
  const retention = Math.max(1, Math.min(100, meta.retention || MAX_VERSIONS));
  const pinnedSet = new Set(meta.pinnedVersions || []);
  const sorted = [...meta.versions].sort((a, b) => a.v - b.v);
  const keepSet = new Set(sorted
    .filter((v) => v.v === meta.currentVersion || pinnedSet.has(v.v)).map((v) => v.v));
  for (const v of sorted.slice(-retention)) keepSet.add(v.v);
  for (const old of sorted.filter((v) => !keepSet.has(v.v))) {
    meta.versions = meta.versions.filter((v) => v.v !== old.v);
    await env.APPS_KV.delete(`html:${meta.id}:v${old.v}`);
    if (old.iconVersion === old.v &&
        !meta.versions.some((v) => v.iconVersion === old.v)) {
      await env.APPS_KV.delete(`icon180:${meta.id}:v${old.v}`);
      await env.APPS_KV.delete(`icon512:${meta.id}:v${old.v}`);
    }
  }
}

// Create a new project at v1, or append a version to an existing project.
// icons: { icon180Bytes, icon512Bytes } | null (null = inherit previous icon).
export async function publishVersion(env, principal, {
  id, existingMeta, html, fileSize, fileName, title, note, icons, expectedRev,
}) {
  const sha = await sha256Hex(html);
  const iconSha = icons ? await sha256BytesHex(icons.icon180Bytes) : null;
  const iconBytes = icons ? icons.icon180Bytes.length + icons.icon512Bytes.length : 0;
  const now = new Date().toISOString();

  if (!existingMeta) {
    const meta = {
      id, title: title || extractTitle(html, (fileName || "Web App").replace(/\.html?$/i, "")),
      owner: principal.legacy ? null : principal.username,
      size: fileSize, sha256: sha, icon: !!icons, iconSha,
      currentVersion: 1, rev: 1, disabled: false, deleted: false,
      createdAt: now, updatedAt: now,
      versions: [{ v: 1, size: fileSize, sha256: sha, createdAt: now,
        by: principal.username, note: note || "", iconSha,
        iconVersion: icons ? 1 : null, iconBytes }],
    };
    await writeVersionBlobs(env, id, 1, html, icons);
    await mirrorLegacy(env, id, html, icons);
    await saveMeta(env, meta);
    const back = await env.APPS_KV.get(`html:${id}:v1`);
    if (!back || (await sha256Hex(back)) !== sha) throw new Error("STORE_VERIFY");
    await audit(env, principal.username, "project.create", { id, title: meta.title });
    return meta;
  }

  let meta = await ensureMigrated(env, existingMeta);
  if (expectedRev != null && Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT"); e.code = "CONFLICT"; throw e;
  }
  const prev = currentVersion(meta);
  const v = Math.max(...meta.versions.map((x) => x.v)) + 1;
  const version = {
    v, size: fileSize, sha256: sha, createdAt: now, by: principal.username,
    note: note || "",
    iconSha: icons ? iconSha : (prev ? prev.iconSha : null),
    iconVersion: icons ? v : (prev ? prev.iconVersion : null),
    iconBytes: icons ? iconBytes : 0,
  };
  await writeVersionBlobs(env, id, v, html, icons);
  const back = await env.APPS_KV.get(`html:${id}:v${v}`);
  if (!back || (await sha256Hex(back)) !== sha) throw new Error("STORE_VERIFY");
  meta.versions.push(version);
  meta.currentVersion = v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = now;
  meta.size = fileSize; meta.sha256 = sha;
  meta.icon = !!version.iconSha; meta.iconSha = version.iconSha;
  if (title) meta.title = title;
  await pruneVersions(env, meta);
  await saveMeta(env, meta); // atomic pointer switch
  await mirrorLegacy(env, id, html, icons);
  await audit(env, principal.username, "project.update", { id, version: v });
  return meta;
}

export async function rollbackVersion(env, principal, meta, version, expectedRev) {
  meta = await ensureMigrated(env, meta);
  if (expectedRev != null && Number(expectedRev) !== (meta.rev || 1)) {
    const e = new Error("CONFLICT"); e.code = "CONFLICT"; throw e;
  }
  const target = meta.versions.find((v) => v.v === Number(version));
  if (!target) return null;
  const html = await env.APPS_KV.get(`html:${meta.id}:v${target.v}`);
  if (!html) return null;
  meta.currentVersion = target.v;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = new Date().toISOString();
  meta.size = target.size; meta.sha256 = target.sha256;
  meta.icon = !!target.iconSha; meta.iconSha = target.iconSha;
  await saveMeta(env, meta);
  // Refresh legacy mirrors to the rolled-back content.
  await env.APPS_KV.put(`html:${meta.id}`, html);
  if (target.iconVersion) {
    for (const kind of ["icon180", "icon512"]) {
      const buf = await env.APPS_KV.get(`${kind}:${meta.id}:v${target.iconVersion}`, "arrayBuffer");
      if (buf) await env.APPS_KV.put(`${kind}:${meta.id}`, new Uint8Array(buf));
    }
  }
  await audit(env, principal.username, "project.rollback", { id: meta.id, version: target.v });
  return meta;
}

export async function deleteProject(env, principal, meta) {
  meta = normalizeMeta(meta);
  for (const v of meta.versions) {
    await env.APPS_KV.delete(`html:${meta.id}:v${v.v}`);
    await env.APPS_KV.delete(`icon180:${meta.id}:v${v.v}`);
    await env.APPS_KV.delete(`icon512:${meta.id}:v${v.v}`);
  }
  await env.APPS_KV.delete(`html:${meta.id}`);
  await env.APPS_KV.delete(`icon180:${meta.id}`);
  await env.APPS_KV.delete(`icon512:${meta.id}`);
  meta.deleted = true;
  meta.rev = (meta.rev || 1) + 1;
  meta.updatedAt = new Date().toISOString();
  await saveMeta(env, meta);
  await audit(env, principal.username, "project.delete", { id: meta.id });
  return meta;
}

export async function listProjects(env, principal, appsOrigin) {
  const listed = await env.APPS_KV.list({ prefix: "meta:", limit: 1000 });
  const out = [];
  for (const key of listed.keys) {
    const raw = await env.APPS_KV.get(key.name);
    if (!raw) continue;
    const meta = JSON.parse(raw);
    if (meta.deleted) continue;
    if (!canAccessProject(principal, meta)) continue;
    const pm = publicMeta(meta, appsOrigin);
    try {
      const rawStats = await env.APPS_KV.get(`stats:${meta.id}`);
      const st = rawStats ? JSON.parse(rawStats) : null;
      pm.opens = st ? st.opens || 0 : 0;
      pm.lastOpenAt = st ? st.lastOpenAt : null;
    } catch { pm.opens = 0; pm.lastOpenAt = null; }
    out.push(pm);
  }
  out.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return out;
}

export async function storageStats(env) {
  const listed = await env.APPS_KV.list({ prefix: "meta:", limit: 1000 });
  let projects = 0, versions = 0, htmlBytes = 0, iconBytes = 0;
  const byOwner = {};
  for (const key of listed.keys) {
    const raw = await env.APPS_KV.get(key.name);
    if (!raw) continue;
    const meta = normalizeMeta(JSON.parse(raw));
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
  try {
    const statKeys = await env.APPS_KV.list({ prefix: "stats:", limit: 1000 });
    for (const k of statKeys.keys) {
      const raw = await env.APPS_KV.get(k.name);
      if (raw) totalOpens += JSON.parse(raw).opens || 0;
    }
  } catch {}
  return {
    projects, versions, htmlBytes, iconBytes, totalOpens,
    totalBytes: htmlBytes + iconBytes,
    quotaBytes: 1024 * 1024 * 1024, byOwner,
    note: "估算值：依 meta 記錄加總，不含 KV 內部開銷與其他用途 key",
  };
}
