# HTML to App

[繁體中文](README.zh-TW.md)

Upload a single HTML file, get a link, add it to your iPhone home screen — it opens
fullscreen like a native app. No build step, no app store, no server to maintain.

**Live demo architecture:** two Cloudflare Workers + one KV namespace, entirely on the
Cloudflare free tier.

## Why

Single-file HTML tools (instruments, calculators, dashboards, games) are easy to write
but awkward to use on a phone: they live in a browser tab, get lost, and never feel
like apps. HTML to App turns any self-contained HTML file into a home-screen web app
with its own icon, name, and fullscreen standalone display.

## How it works

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│ html-upload.<you>.workers.dev│        │ html-apps.<you>.workers.dev  │
│ (upload origin, interactive) │        │ (content origin, read-only)  │
│                              │  KV    │                              │
│  GET  /        upload page   │ ─────▶ │  GET /a/:id            app   │
│  POST /login   password auth │ shared │  GET /a/:id/manifest.json    │
│  POST /upload  store HTML    │        │  GET /a/:id/icon.png         │
│  DELETE /a/:id delete app    │        │  GET /probe       probe page │
└─────────────────────────────┘        └──────────────────────────────┘
```

Key design decisions:

- **Per-account backup space** (10 MB): compressed project snapshots with restore to a new link or over the same link.
- **Maintenance mode** with a glass maintenance screen, custom message and schedule; published apps stay up unless you also pause content.
- **Dual origin isolation.** Uploaded HTML contains arbitrary JavaScript. Serving it
  from the same origin as the upload page would let it read the upload credential and
  call the upload/delete APIs (stored XSS by design). Two `workers.dev` subdomains are
  different origins *and* different sites (public suffix list), so cookies,
  localStorage, and service workers are fully isolated. The content worker has no
  write endpoints at all.
- **Accounts + admin dashboard.** Admin-created accounts only (no registration),
  PBKDF2+pepper password hashing, revocable sessions, login rate limiting, CSRF
  protection, admin/user roles with per-project ownership, audit log, storage
  usage overview. The first admin is created through a one-time setup gated by
  the legacy upload password, which can then be disabled.
- **Unguessable links.** App IDs are 128-bit random. No listing, no indexing.
- **Version history, same-link updates.** Updating a project keeps its link (no
  re-adding to the home screen): versioned blobs with an atomic meta pointer
  switch, rollback to any of the last 10 versions, optimistic-lock conflict
  detection. New uploads still get fresh unguessable 128-bit links.
- **Serve-time meta injection.** The stored HTML is never modified. At serve time the
  content worker injects `apple-mobile-web-app-capable`, status-bar style, title,
  touch icon, and manifest link — and a viewport meta **only if the file doesn't
  already have one**. (Missing viewport is the #1 cause of "layout looks wrong on the
  home screen": iOS falls back to a ~980px layout viewport. Status bar defaults to
  opaque `default` so content is never hidden under it.)
- **Optional custom icon.** Pick any image on the upload page; the browser
  center-crops it, fills transparency with a chosen background, and converts it to
  180×180 + 512×512 PNG before upload — the original photo and its EXIF never leave
  the device. The server validates PNG format/dimensions (512 KB cap), stores the
  icons in KV, and deletes them with the app. Invalid icons are rejected with an
  error, never silently replaced by the default.
- **Read-back verification.** Uploads are read back from KV and SHA-256-verified
  before the link is returned.
- **Honest limits.** 2 MB file cap, relative-path resource references are detected
  and warned about at upload time, no offline guarantee in v1, and all apps share the
  content origin's localStorage (per-app subdomain isolation needs a custom domain —
  documented as a v2 upgrade path).

## Quick start

Prerequisites: a free Cloudflare account.

```bash
npm install -g wrangler   # or use npx
wrangler login
./deploy.sh               # creates KV namespace, deploys both workers, sets secret
```

Or deploy manually:

1. Create a KV namespace named `APPS_KV`; put its ID in both `wrangler.*.toml`.
2. `wrangler deploy -c wrangler.apps.toml`
3. Set `APPS_ORIGIN` in `wrangler.upload.toml` to your apps worker URL.
4. `wrangler secret put UPLOAD_PASSWORD -c wrangler.upload.toml`
5. `wrangler deploy -c wrangler.upload.toml`

Then open the upload page, upload an HTML file, open the returned link in Safari,
and choose **Share → Add to Home Screen**.

Verify standalone behavior first with the built-in probe page:
`https://html-apps.<you>.workers.dev/probe`

## Development

```bash
node test/local-test.mjs   # 35 tests: auth, upload, read-back, manifest, errors, delete
```

The test harness mocks KV and exercises both workers end to end with no Cloudflare
account needed.

## API

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/` (upload) | GET | – | Upload page (the only UI) |
| `/login` | POST | password | Sets auth cookie |
| `/upload` | POST | cookie | Multipart `file` field; returns `{id, url, title, size, sha256_prefix, warnings}` |
| `/a/:id` (upload) | DELETE | cookie | Deletes app (link then returns 410) |
| `/a/:id` (apps) | GET | – | Serves the app with injected PWA meta |
| `/a/:id/manifest.json` | GET | – | Web app manifest (`display: standalone`) |
| `/a/:id/icon.png` | GET | – | 180×180 touch icon (custom if uploaded) |
| `/a/:id/icon-512.png` | GET | – | 512×512 manifest icon (custom uploads only) |
| `/probe` | GET | – | Standalone behavior probe page |
| `/healthz` | GET | – | JSON health check (both workers) |

Errors carry a stage code (`AUTH` / `VALIDATE` / `STORE`) and a `request_id` for
bug reports. Deleted links return 410, unknown links 404, storage failures 503.

## Security notes

- Anyone with a link can open it and view the HTML source. Never put passwords,
  tokens, or private data in uploaded HTML.
- Upload is owner-only; keep the upload password secret and rotate it by updating
  the Worker secret.
- Content pages are served with `nosniff` and `Referrer-Policy: no-referrer`, and
  deliberately **without** CSP `sandbox` (an opaque origin would break
  localStorage and normal app behavior).

## Roadmap

- Per-app subdomain isolation (custom domain + wildcard routes)
- Custom name upload, same-link updates with version display
- Offline support via service worker, larger files / multi-file ZIP sites
- Optional private links (per-app password)

## License

MIT
