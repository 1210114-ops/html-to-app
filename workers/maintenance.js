// Maintenance mode config in KV: maintenance:config
// { enabled, contentMaintenance, message, startsAt, endsAt, updatedBy, updatedAt }
// Fail-open: any KV/parse error means "not in maintenance" so admins are
// never locked out by a broken flag.
let cache = null; // { at, cfg } isolate-local, 10s

export async function getMaintenance(env, fresh = false) {
  if (!fresh && cache && Date.now() - cache.at < 10000) return cache.cfg;
  let cfg = null;
  try {
    const raw = await env.APPS_KV.get("maintenance:config");
    if (raw) cfg = JSON.parse(raw);
  } catch {
    // Fail-open but do not cache the failure: a transient KV error must not
    // extend the open window for another cache period.
    return null;
  }
  cache = { at: Date.now(), cfg };
  return cfg;
}

export function clearMaintenanceCache() { cache = null; }

export function maintenanceActive(cfg, now = Date.now()) {
  if (!cfg || !cfg.enabled) return false;
  if (cfg.startsAt && now < Date.parse(cfg.startsAt)) return false;
  if (cfg.endsAt && now > Date.parse(cfg.endsAt)) return false;
  return true;
}

export function publicMaintenance(cfg) {
  const active = maintenanceActive(cfg);
  return {
    active,
    contentMaintenance: !!(active && cfg.contentMaintenance),
    message: active ? (cfg.message || "") : "",
    // Schedule is only public while maintenance is actually active.
    startsAt: active ? cfg.startsAt || null : null,
    endsAt: active ? cfg.endsAt || null : null,
  };
}

export function retryAfterSeconds(cfg, now = Date.now()) {
  if (cfg && cfg.endsAt) {
    const s = Math.ceil((Date.parse(cfg.endsAt) - now) / 1000);
    if (s > 0) return Math.min(s, 3600);
  }
  return 300;
}
