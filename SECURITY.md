# Security

Please report vulnerabilities privately via GitHub Security Advisories.
Never include real upload passwords, tokens, or private app links in issues.

## Security model (1.2.0)

- **Dual origin**: all interactive surface (accounts, admin, uploads) lives on the
  upload origin; uploaded HTML is served read-only from a different origin/site,
  so its JavaScript can never reach credentials or write APIs.
- **Accounts**: created only by an admin (no registration). Passwords are
  PBKDF2-SHA256 (100k iterations, per-user salt) plus a server-side pepper kept
  as a Worker secret (`PASSWORD_PEPPER`). Sessions are random 256-bit tokens;
  only their SHA-256 is stored in KV, and they are revocable (disable/delete/
  password change invalidates all sessions). Login is rate-limited per IP+user.
- **Authorization**: every project operation checks role + ownership server-side.
  The content origin remains link-as-capability: anyone with an app link can view
  that app. Do not put secrets in uploaded HTML.
- **CSRF**: mutations require a custom header and same-origin `Origin`.
- **CSP**: admin/upload pages use a per-request nonce; no `unsafe-inline`.
- **Legacy password**: during migration the old `UPLOAD_PASSWORD` can still log
  in as admin-equivalent. After creating the first admin, set `LEGACY_LOGIN=off`
  and rotate/remove the secret.
