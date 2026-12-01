# ReviewKare

Review collection and reply workspace for local businesses. Customers open a QR link, pick a
draft reply, and publish it after approval. ReviewKare never posts on its own and never gates
the request on a star rating.

## Stack

- Node.js **24.22.1** (`node:http`, no framework)
- SQLite (`node:sqlite`) for local work, Postgres (Supabase) in production
- Supabase Auth for hosted accounts; platform admins require TOTP
- Razorpay for prepaid plans, Resend for email
- Optional: Google Business Profile connector, OpenRouter AI drafts

## Local development

```bash
npm ci
cp .env.example .env
npm run dev            # http://localhost:3000
npm run verify         # build + typecheck + full test suite
```

The app uses SQLite under `DATA_DIR` when `DATABASE_URL` is empty. Production requires a
valid `BASE_URL`, `OPERATOR_NAME`, `SUPPORT_EMAIL`, `HOSTING_REGION`, and a storage target,
otherwise it refuses to start.

## Launch modes

`render.yaml` ships in **pilot mode**: billing, admin, Google, AI, and lifecycle are off.
That is a working free/copy-paste product, not a paid one.

```bash
npm run preflight -- --mode=pilot   # production basics only
npm run preflight -- --mode=paid    # adds billing, Razorpay, email, jobs
npm run preflight -- --mode=full    # adds admin, Google, lifecycle
```

`preflight` is read-only and prints missing keys, never their values. Move to paid or full
only after its checks pass.

## Environment

| Variable | Required | Notes |
|---|---|---|
| `BASE_URL` | yes | Canonical HTTPS origin, e.g. `https://reviewkare.in` |
| `OPERATOR_NAME`, `SUPPORT_EMAIL`, `HOSTING_REGION` | yes | Shown in legal copy; startup fails without them |
| `DATABASE_URL` | production | Supabase pooler connection; enables Postgres |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | with Postgres | Auth project origin and public key |
| `SUPABASE_SERVICE_ROLE_KEY` | account deletion | Server-only; never expose |
| `TRUST_PROXY` | behind a proxy | `true` on Render; the app uses the right-most `X-Forwarded-For` entry |
| `BILLING_ENABLED` + 8 billing keys | paid mode | Startup fails if enabled but incomplete |
| `ADMIN_ENABLED` | full mode | Requires a Supabase admin with verified TOTP |
| `GOOGLE_BUSINESS_ENABLED` + OAuth/encryption keys | full mode | Also needs `GOOGLE_POLICY_VERIFIED=true` |
| `AI_DRAFTS_ENABLED` + `OPENROUTER_API_KEY` | optional | Validate every ID in `src/server/ai-models.js` first |
| `JOBS_SECRET` | paid/full | 32+ chars; also protects `/api/internal/ops` |
| `SENTRY_DSN` | recommended | Hosted Sentry project DSN only |
| `BLOG_AUTHOR_NAME`, `BLOG_AUTHOR_URL` | recommended | Named Person author in blog metadata/JSON-LD; without it the Organization is the author |
| `ORGANIZATION_SAME_AS` | optional | Comma-separated profile URLs for Organization `sameAs` |
| `SITE_MODIFIED` | optional | `YYYY-MM-DD`; update when marketing copy changes |
| `HSTS_INCLUDE_SUBDOMAINS` | optional | `true` only after every subdomain is HTTPS-only |

Full list: `.env.example`. A fill-in template for a free Render + Supabase deployment is in
[`RENDER_ENV.md`](RENDER_ENV.md).

## Production deploy (Render)

1. Create the service from `render.yaml` and set the `sync: false` variables in the dashboard.
2. Point `DATABASE_URL` at Supabase. Without it the app falls back to SQLite, which needs
   `DATA_DIR` on a persistent disk — Render Free has neither, so use Postgres or a paid plan.
3. Apply migrations with an operator-only connection:

   ```bash
   MIGRATION_DATABASE_URL='postgres://...' npm run migrate:postgres
   ```

4. Confirm `/api/health` returns 200 with `storage: "postgres"`.
5. Run `npm run preflight -- --mode=pilot` (or `paid`/`full`) against the deploy environment.
6. Keep `TRUST_PROXY=true` so per-client rate limits work. Remove it only if you terminate
   traffic yourself and sanitize `X-Forwarded-For`.

## Payments

Billing is server-priced (`src/server/catalog.js`). Razorpay signatures are verified over the
raw webhook body, events are idempotent by event ID, and refunds are manual:

```bash
npm run refund:order -- <refund-request-id> <paise>          # dry run
npm run refund:order -- <refund-request-id> <paise> --apply  # Postgres only
```

Verify a full test-mode purchase, webhook replay, receipt email, and refund before setting
`BILLING_ENABLED=true` in production.

## Operations

| Task | Command | Storage |
|---|---|---|
| Run queued jobs | `npm run jobs:tick` | Postgres or SQLite |
| Health check | `GET /api/health` | — |
| Ops counts (secret) | `GET /api/internal/ops` | — |
| SQLite backup | `DATA_DIR=... BACKUP_DIR=... npm run backup` | SQLite only |
| Provider reconcile | `npm run reconcile` | Postgres (`DATABASE_URL`) or SQLite (`DATA_DIR`) |
| Request summary | `npm run requests` or `npm run requests -- --details` | Postgres (`DATABASE_URL`) or SQLite (`DATA_DIR`) |
| Refund request | `npm run refund:order -- ...` | Postgres only |

Schedule `jobs:tick` every few minutes with cron, GitHub Actions, or another scheduler. Back up Postgres with your
provider; the bundled `backup` script only covers SQLite.

## Security notes

- Sessions use `__Host-` cookies in production, HttpOnly and SameSite=Lax.
- CSRF is double-submit; unsafe methods require the token.
- Passwords are scrypt-hashed; login is timing-safe and caps sessions.
- Admin actions require Supabase TOTP (AAL2) and are audited.
- Google refresh tokens are AES-256-GCM sealed with a versioned key.
- AI strips markup, redacts PII, and is disabled for Google-fetched reviews in production.

## SEO and indexing

Public pages are indexable with self-canonicals, unique titles/descriptions, a sitemap, and
JSON-LD. Private pages are `noindex` and disallowed in `robots.txt`. Public HTML now sends
`Cache-Control: private, no-cache, must-revalidate` instead of `no-store`; a shared CDN cache
still needs CSRF-free page variants. Blog posts use a named `Person` author and
`Organization.sameAs` when the author/profile variables are set.

## Known limitations

- Render Free spins down and has no persistent disk.
- `backup` is SQLite-only; back up Postgres with your provider. `refund-order` is Postgres-only.
- AI model IDs are an allowlist and unknown IDs fail startup. IDs were checked against
  OpenRouter on 2026-11-30; re-verify prices/availability when enabling AI.
- Typecheck covers only the four files listed in `jsconfig.json`; CI is the real gate.

## Tests

`npm run verify` runs the syntax/asset build, typecheck, and the eight test suites. CI uses
Node 24.22.1 and also runs `npm audit --omit=dev --audit-level=moderate`.
