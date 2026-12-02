# Render environment template (free tier)

This file contains **no secrets**. It is a fill-in checklist for a free Render + Supabase
deployment. Put real values in the Render dashboard (or a local `.env` that stays untracked).
Never commit `.env`, keys, or connection strings.

## Free stack

| Layer | Free option | Notes |
|---|---|---|
| Web host | Render Free web service | Spins down after inactivity; no persistent disk |
| Database + Auth | Supabase Free | Postgres, Auth, 500 MB; pauses after 7 days idle |
| Email | Resend Free | 100/day, 3,000/month; verify a sending domain |
| Payments | Razorpay test mode | Test keys until KYC and live activation |
| AI drafts | OpenRouter free models | Rate-limited; keep `AI_REDACT_PII=true` |
| Errors | Sentry Free | Optional |
| Scheduler | GitHub Actions or cron-job.org | Render's free web service has no built-in scheduler; POST the jobs endpoint |

Because Render Free has no disk, `DATABASE_URL` is required. Do not rely on SQLite in production.

## 1. Supabase

1. Create a project and choose the region closest to your users (for India, `ap-south-1`).
2. Copy **Project URL**, **anon public key**, and **service_role key** from Project Settings → API.
3. Copy a **Session pooler** connection string (port `5432`, host
   `aws-0-<region>.pooler.supabase.com`, user `postgres.<project-ref>`) for
   `DATABASE_URL`. For `MIGRATION_DATABASE_URL`, prefer the direct connection
   (`db.<project-ref>.supabase.co`) from a machine with IPv6; otherwise use the session
   pooler. Do not append `?pgbouncer=true`; this app does not use prepared statements.
4. Set `DATABASE_REGION` to the region you chose.
5. In Authentication → URL Configuration, set the Site URL to your production origin and add
   `https://<your-domain>/api/auth/callback` to the redirect allow list.

## 2. Render

1. Push this repository to GitHub.
2. Render → **New → Blueprint** → select the repository. Render reads `render.yaml`.
3. Keep the plan on **Free** and the region on **Singapore** (or your Supabase region).
4. Fill every `sync: false` variable listed below in the dashboard.
5. Add your custom domain and wait for the certificate. Keep `BASE_URL` on `https://`.

`render.yaml` runs `npm ci --include=dev && npm run build && npm run typecheck && npm test` on
every deploy. The Postgres test suite uses `@electric-sql/pglite`, so no live database is
needed at build time.

## 3. Generate secrets

```bash
openssl rand -base64 32   # TOKEN_ENCRYPTION_KEY (only when Google is enabled)
openssl rand -hex 32      # JOBS_SECRET (32+ characters)
```

`TOKEN_ENCRYPTION_KEY_ID` starts at `v1`. Losing this key means every Google connection must be
re-authorized. Rotate with `TOKEN_ENCRYPTION_PREVIOUS_KEY` / `..._ID` and keep the old key until
all rows are re-sealed.

## 4. Migrate and verify

Run migrations with the operator-only connection, from your machine or a Render shell:

```bash
MIGRATION_DATABASE_URL='postgres://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
  npm run migrate:postgres
```

Then:

```bash
NODE_ENV=production \
BASE_URL='https://<your-domain>' \
DATABASE_URL='postgres://...' \
OPERATOR_NAME='<legal entity>' \
SUPPORT_EMAIL='<inbox@your-domain>' \
HOSTING_REGION='Singapore' \
TRUST_PROXY=true \
JOBS_SECRET='<32+ chars>' \
  npm run preflight -- --mode=pilot
```

Repeat with `--mode=paid` or `--mode=full` as you enable features. Preflight is read-only and
prints missing key names, never values.

## 5. Environment variables

Blank means "fill in" unless a default is shown. Pilot is the safe launch (no billing, admin,
Google, AI, or lifecycle).

```dotenv
# Core (required in every mode)
NODE_ENV=production
PORT=10000
BASE_URL=https://<your-domain>
OPERATOR_NAME=
SUPPORT_EMAIL=
HOSTING_REGION=Singapore
DATABASE_REGION=
GRIEVANCE_OFFICER=

# Storage and Auth (required because Render Free has no disk)
DATABASE_URL=
DATABASE_CA_CERT=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_GOOGLE_SIGN_IN=false

# Proxy and headers
TRUST_PROXY=true
HSTS_INCLUDE_SUBDOMAINS=false

# Jobs and operations
JOBS_SECRET=
LIFECYCLE_ENABLED=false
LIFECYCLE_DELETE_ENABLED=false

# Billing (paid mode)
BILLING_ENABLED=false
BILLING_TERM_PRICES=
BILLING_RECEIPT_FOOTER=
TAX_POLICY_CONFIRMED=false
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_WEBHOOK_PREVIOUS_SECRET=
RESEND_API_KEY=
EMAIL_FROM=

# Admin (full mode)
ADMIN_ENABLED=false

# Google Business Profile (full mode)
GOOGLE_BUSINESS_ENABLED=false
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://<your-domain>/api/google/callback
TOKEN_ENCRYPTION_KEY=
TOKEN_ENCRYPTION_KEY_ID=v1
TOKEN_ENCRYPTION_PREVIOUS_KEY=
TOKEN_ENCRYPTION_PREVIOUS_KEY_ID=
GOOGLE_POLICY_VERIFIED=false

# AI drafts (optional)
AI_DRAFTS_ENABLED=false
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
AI_MODELS=
AI_REQUEST_TIMEOUT_MS=8000
AI_TOTAL_TIMEOUT_MS=12000
AI_REDACT_PII=true
AI_MONTHLY_GENERATIONS=500
AI_TENANT_MONTHLY_BUDGET_USD=1
AI_MONTHLY_BUDGET_USD=20
AI_TENANT_ALLOWLIST=

# Analytics, errors, SEO identity
ANALYTICS_ENABLED=false
SENTRY_DSN=
GOOGLE_SITE_VERIFICATION=
BING_SITE_VERIFICATION=
BLOG_AUTHOR_NAME=
BLOG_AUTHOR_URL=
ORGANIZATION_SAME_AS=
CONTENT_SIGNAL=search=yes, ai-input=yes, ai-train=no
SITE_MODIFIED=2026-12-02
```

`BILLING_TERM_PRICES` is a JSON object keyed by `basic`, `growth`, `pro`; each maps `1`, `3`,
`6`, `12` months to an integer paise amount. Use the prices you have approved:

```json
{"basic":{"1":0,"3":0,"6":0,"12":0},"growth":{"1":0,"3":0,"6":0,"12":0},"pro":{"1":0,"3":0,"6":0,"12":0}}
```

Zero is a placeholder, not a valid live price. `preflight --mode=paid` rejects these values
until every amount is replaced with an approved paise amount of at least 100.

## 6. Scheduler

Render's free web service does not include a built-in scheduler. Call the jobs endpoint every
5 minutes with the `JOBS_SECRET`.
GitHub Actions example (store the secret in the repository settings):

```yaml
name: reviewkare-jobs
on:
  schedule:
    - cron: "*/5 * * * *"
jobs:
  tick:
    runs-on: ubuntu-latest
    steps:
      - run: >
          curl -fsS -X POST
          -H "Authorization: Bearer ${{ secrets.JOBS_SECRET }}"
          https://<your-domain>/api/internal/jobs/tick
```

`GET /api/internal/ops` with the same bearer token returns queue and failure counts.

## 7. Provider setup

- **Razorpay**: create a test key pair, add the webhook
  `https://<your-domain>/api/webhooks/razorpay`, subscribe to payment and refund events, and set
  the webhook secret. Run one test purchase, replay the webhook, and issue a dry-run refund
  before setting `BILLING_ENABLED=true`.
- **Resend**: verify your sending domain and set `EMAIL_FROM` to an address on it. The sandbox
  `onboarding@resend.dev` only delivers to your own account email.
- **Google**: create an OAuth client, enable the Business Profile APIs, add
  `https://<your-domain>/api/google/callback` as an authorized redirect URI, complete the
  consent-screen/policy review, then set `GOOGLE_POLICY_VERIFIED=true` and
  `GOOGLE_BUSINESS_ENABLED=true`.
- **OpenRouter**: create a key, leave `AI_MODELS` empty to use the free allowlist, or list IDs
  from `src/server/ai-models.js`. Unknown IDs fail startup. The paid set was checked against
  OpenRouter on 2026-11-30; re-check prices and deprecations before enabling.

## 8. Acceptance checklist

- [ ] `GET /api/health` returns `200` with `storage: "postgres"`.
- [ ] `npm run preflight -- --mode=pilot` passes against the deployed values.
- [ ] Sign up, confirm email, sign in, create a workspace, generate a QR, submit a draft.
- [ ] Sitemap and `robots.txt` load; a private page sends `noindex`.
- [ ] Test-mode purchase, webhook replay, receipt email, and refund dry run succeed.
- [ ] Google connect/sync/reply works with a test location (full mode only).
- [ ] AI draft works with a free model and PII redaction on (optional).
- [ ] Jobs tick runs from the scheduler and `/api/internal/ops` is healthy.
- [ ] Provider backups are enabled for Supabase; `npm run backup` is SQLite-only.
- [ ] Legal pages show the real operator, support, grievance, hosting, and database region.

## 9. Free-tier limits to plan around

- Render Free spins down after inactivity, so the first request is slow. Keep the health check
  or an uptime monitor warm if that matters.
- Supabase Free pauses after 7 days without activity and has a 500 MB database limit.
- Resend Free allows 100 emails/day and 3,000/month.
- OpenRouter free models are rate-limited and may be unavailable at peak times.
- Free-tier limits and plan names change; confirm them on each provider before launch.
