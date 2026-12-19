# Changelog

## 1.1.0

- Optional custom home-screen icon: browser-side normalization to 180×180 + 512×512 PNG, server-side PNG validation, stored in KV, deleted with the app.
- Uploaded HTML's own apple-touch-icon/manifest links are stripped so the hosted icon wins.

## 1.0.0
- Initial release: dual-origin Cloudflare Workers + KV, owner-only upload,
  immutable 128-bit links, serve-time PWA meta injection with viewport
  fallback, probe page, 25 local tests. Verified on a real iPhone.
