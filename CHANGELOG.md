# Changelog

## 2.5.1.0 — 2026-12-25

- Audit reads via D1 (dashboard/list), slug cleanup on delete,
  KV list protection wrap-up.

## 2.4.1.1 — 2026-12-21

- KV list protection: project list/stats/users read from D1,
  isolate stats cache, KV fallback.

## 2.4.1.0 — 2026-12-20

- UX: XHR upload progress + stage hints, global pull-to-refresh,
  cached project list instant open, datetime input overflow fix.

## 2.4.0.2 — 2026-12-19

- Performance: parallel stats reads, blob/icon KV cacheTtl, page ETag 304,
  lazy audit loading, 10s principal isolate cache with revocation clearing.

## 2.4.0.1 — 2026-12-19

- Performance: parallel KV reads (project list, storage stats, audit log)
  and parallel overview cards.

## 2.4.0.0 — 2026-12-19

- Batch operations (multi-select backup/tag/delete).
- Custom short slug links (unique, reserved words blocked, coexists with
  random links; guessable, not for sensitive content).
- Admin detailed audit log export (JSON/CSV, range + action filter).
- Upload failure audit logging, icon PNG auto-compression under 512KB,
  upload timeout 180s, login notice popup with toast hints.

## 2.3.1.1 — 2026-12-19

- Upload failure-point fixes: 180s upload timeout with clear timeout
  guidance, client-side size/type prechecks, icon re-encode when over
  512KB, HTML fragment uploads accepted, non-UTF-8 files rejected with a
  clear message, read-back verify retries, audit failures no longer fail
  publishes, every upload attempt/rejection/failure is audit-logged.
- Admin audit-log export (JSON/CSV, 7/30/90 days, paginated, CSV formula
  injection guarded, export itself audited).
- Tests: 229 passing.

## 2.3.1 — 2026-12-19

- Login notice popup: admin-configurable title/body/effective time under
  the maintenance card, glass modal on login, per-user read tracking
  (re-shows when the notice is updated), admin preview, XSS-safe rendering.

## 2.3.0 — 2026-12-19

- Full debug audit fixes: API token default-deny routing and no admin-role
  inheritance; content edge-cache no longer sends long browser cache headers;
  per-account project/storage quotas, retention and pin caps.
- Server-enforced forced password change; token expiry clamped to 1-90 days;
  concurrent-publish protection (required expectedRev, unique version blob
  keys); prune ordering; system export paginated, password step-up, password
  hashes excluded.
- Backup restore completeness (all versions, 404 on missing, warnings),
  stats flush retry, UI listener leaks, maintenance login reload, light-mode
  and session-expiry handling. Legacy password login path removed.
- Tests: 191 passing.

## 2.2.1 — 2026-12-19

- Default version retention changed from 10 to 3 (pinned/current exempt).

## 2.2.0 — 2026-12-19

- Upload limit raised from 2MB to 10MB (upload, paste, publish API),
  within the 25MiB KV value cap with headroom.
- Tests: 161 passing.

## 2.1.2 — 2026-12-19

- Fix blank project list: skeleton/pull-refresh helper definitions were
  missing; regression test now checks for the function definitions.

## 2.1.1 — 2026-12-19

- Fix template library breaking the upload page: template HTML containing
  a closing script tag is now escaped; regression test asserts the served
  page has exactly one closing script tag.
- Tests: 159 passing.

## 2.1.0 — 2026-12-19

- Agent API tokens: Bearer auth bound to an account, scopes
  (projects:read/write/rollback), SHA-256 hashed storage, expiry, revoke,
  admin management UI; tokens cannot reach admin/delete endpoints.
- POST /api/publish JSON endpoint with Idempotency-Key support.
- UX: skeleton loading, pull-to-refresh, upload drag-and-drop with live
  preview, expiring-project reminders, template library (blank/counter/todo).
- Tests: 158 passing.

## 2.0.0 — 2026-12-19

- Search upgrade: tag filter chips, clear button, result count, empty state.
- Add-to-home-screen guide with step-by-step iOS instructions.
- Long-press project cards for an action sheet (open/copy/QR/download/
  home-screen/pin/settings/delete), scroll-safe, reduced-motion aware.
- Light liquid-glass theme with toggle in Settings, persisted, defaults to
  system preference, theme-color synced.
- Tests: 151 passing.

## 1.9.1 — 2026-12-19

- Project icons are tappable: press scale/highlight liquid feedback and
  click opens the project; respects prefers-reduced-motion.

## 1.9.0 — 2026-12-19

- Edge cache for project HTML keyed by content identity (id+version+sha):
  updates/rollbacks naturally miss; disabled/expired/deleted still checked
  from meta on every request; ETag/no-cache semantics unchanged.
- PBKDF2: measured ~0.9-1.1s login round-trip at 100k iterations; kept
  100k, added rehash-on-login upgrade path for future iteration increases
  (iterations are stored per record).
- Tests: 150 passing.

## 1.8.0 — 2026-12-19

- Per-project open statistics: content worker aggregates opens in-isolate
  and flushes to KV periodically (no per-request KV writes, no IP logging);
  counts are coarse. Project cards show opens, overview shows the total.
- Recent-activity log in the overview is collapsed by default and expands
  on click with full details.
- Tests: 147 passing.

## 1.7.0 — 2026-12-19

- Paste-code upload: paste HTML directly instead of choosing a file.
- Adjustable version retention (1-100) and pinned versions that pruning
  never deletes (current version is always kept too).
- Expiring links: optional per-project expiry; content returns 410 after
  expiry, extendable/clearable in project settings.
- Project tags, pin-to-top, and list sorting (updated/title/size/created);
  search matches tags too.
- Tests: 144 passing.

## 1.6.1 — 2026-12-19

- QR Code sharing: per-project QR button (list + detail) generating the QR
  locally in the browser (vendored MIT qrcode-generator, no external API),
  with PNG download and native share/copy.
- Fix "end maintenance" button sometimes missing: admin maintenance read
  bypasses the isolate cache, button shows when enabled or active, and the
  admin maintenance banner now carries its own end-maintenance button.
- Tests: 138 passing.

## 1.5.2 — 2026-12-19

- Fix project-card layout on phones: action buttons move to their own row
  below icon+info; meta line truncates instead of wrapping per character.
- Tests: 137 passing.

## 1.5.1 — 2026-12-19

- Per-project "Download HTML" button in the project list (detail page already
  had one); filename uses the sanitized project title; owner/admin checks and
  audit logging apply.
- Tests: 136 passing.

## 1.5.0 — 2026-12-19

- Full-system backup: admin overview card with last-backup status and a
  whitelist JSON export (projects, versions, icons, accounts, personal
  backups, maintenance config; sessions/rate-limit/audit/secrets excluded).
- `tools/backup-crypto.mjs`: passphrase-encrypted backup envelope
  (PBKDF2-SHA256 600k + AES-256-GCM) for storing backups in a private repo.
- `tools/restore.mjs`: decrypt + dry-run report, optional apply to a KV
  namespace via the Cloudflare API. Account logins after restore need the
  original `PASSWORD_PEPPER` secret, which is never part of a backup.
- Tests: 133 passing.

## 1.4.2 — 2026-12-19

- Admin overview: one-tap "End maintenance mode" button (with confirmation)
  shown while maintenance is enabled.
- Tests: 129 passing.

## 1.4.1 — 2026-12-19

- Fix: a literal newline inside a confirm string broke the whole admin page
  script (blank page). Added a test that parses the served page script, and a
  `[hidden]` CSS override so the tab capsule stays hidden before login.
- Tests: 128 passing.

## 1.4.0 — 2026-12-19

- Per-account backup space (10 MB default quota, admin-adjustable): gzip-compressed
  project snapshots (current version or full version history, icons included),
  restore as a new project or overwrite the same link as a new version,
  download, delete. Quota counts compressed bytes; SHA-256 verified on restore;
  decompression size capped; backups removed when the account is deleted.
  Admin overview shows per-account usage and total committed quota.
- Tests: 126 passing.

## 1.3.0 — 2026-12-19

- Liquid-glass UI: floating capsule tab bar, FAB, login card and sticky header use real
  `backdrop-filter` glass; cards use a faux-glass gradient for scroll performance.
  Aurora background, `prefers-reduced-transparency` / `prefers-reduced-motion` /
  no-backdrop-filter fallbacks, theme-color `#070A12`.
- Maintenance mode: admin toggle in the overview with custom message and optional
  schedule window. Non-admins see a maintenance screen and the API returns
  `503 MAINTENANCE` with `Retry-After`; admins bypass with a banner. Published apps
  keep working unless the separate content-maintenance switch is enabled.
  Fail-open if the flag cannot be read.
- Tests: 108 passing.

## 1.2.0

- Account system: admin-created accounts only (no public registration), PBKDF2-SHA256
  + pepper password hashing, revocable KV sessions, login rate limiting, CSRF
  protection (custom header + Origin check), admin/user roles with per-project
  ownership (IDOR-safe), audit log. First admin is created via a one-time setup
  gated by the legacy upload password; legacy login can then be disabled with
  `LEGACY_LOGIN=off`.
- Version history: same-link updates with versioned blobs and an atomic meta
  pointer switch, rollback, 10-version retention, optimistic-lock `rev` (409 on
  conflict), lazy migration of pre-1.2 projects, icons versioned/inherited.
- Admin dashboard: project list/search, storage usage estimate vs the 1 GB KV
  free quota, per-user usage, account management, version timeline, recent
  activity. Mobile-first UI (bottom tabs + FAB, dark blue-grey theme).
- Security fixes: upload page `innerHTML` XSS removed (all `textContent`), CSP
  now uses a per-request nonce (no `unsafe-inline`).
- 92 local tests (was 35).

## 1.1.0

- Optional custom home-screen icon: browser-side normalization to 180×180 + 512×512 PNG, server-side PNG validation, stored in KV, deleted with the app.
- Uploaded HTML's own apple-touch-icon/manifest links are stripped so the hosted icon wins.

## 1.0.0
- Initial release: dual-origin Cloudflare Workers + KV, owner-only upload,
  immutable 128-bit links, serve-time PWA meta injection with viewport
  fallback, probe page, 25 local tests. Verified on a real iPhone.
