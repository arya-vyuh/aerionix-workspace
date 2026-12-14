# Aerionix Workspace

Company workspace for Aerionix (legal entity: Redinium Technologies Private Limited, editable in Settings). One place to answer three questions: what do I need to do today, what is waiting on someone else, and where does this stand.

Next.js 16 (App Router, React 19, TypeScript) · PostgreSQL 16 · plain SQL migrations · server-side permission checks on every page, API call, search, download and export.

The handover (structure, permission matrix, flows, test results, performance) is in [docs/HANDOVER.md](docs/HANDOVER.md).

## Run it locally

Requirements: Node.js 22+, PostgreSQL 14+ (16 tested).

```bash
npm ci
cp .env.example .env.local          # then edit the values (see below)
createdb aerionix
npm run migrate                     # applies db/migrations/*.sql in order, once each
npm run seed                        # optional: labelled demo companies (Aerionix demo + Northwind demo)
npm run dev                         # http://localhost:3000
npm run worker                      # second terminal: emails, reminders, low-stock alerts
```

Without the seed, open `/signup` to create your company and its Super Admin, then follow the setup wizard at `/setup`.

Demo sign-ins (password `demo-pass-2026`): `admin@aerionix.demo` (Super Admin), `meera@` (Management), `rohan@` (Engineering head), `priya@` and `karthik@` (engineers), `nikhil@` (Operations head), `sneha@` (Procurement), `imran@` (Stores), `ananya@` (Finance), `vikram@` (Sales), `divya@` (HR). Second tenant: `admin@northwind.demo`. Demo data is marked with a banner and `is_demo` flags; `npm run seed -- --reset` deletes and recreates only demo companies.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `SESSION_SECRET` | yes | 64+ random hex characters |
| `APP_URL` | yes | Public base URL, used in email links and invitations |
| `DATA_ENCRYPTION_KEY` | yes in production | 64 hex chars (32 bytes). Encrypts stored files and MFA secrets. Back it up separately from the database: without it, files can't be decrypted |
| `SESSION_TTL_HOURS` | no (12) | Idle session expiry |
| `STORAGE_DRIVER` / `STORAGE_DIR` | no (`local`, `./storage`) | Encrypted file storage on the server's disk. `s3` is not implemented yet and reports "not configured" |
| `SMTP_URL` / `EMAIL_FROM` | no | SMTP for email, e.g. `smtps://user:pass@smtp.example.com:465`. Blank = emails are logged as skipped and Settings shows "not configured" |
| `INSECURE_COOKIES` | no | `1` drops the `Secure` cookie flag in production. Only for a plain-http test server, never on the internet |
| `ALLOW_SIGNUP` | no | `1` allows creating more companies from `/signup` (the first is always allowed) |

Generate secrets with `openssl rand -hex 32`.

## Tests and checks

```bash
npm run typecheck
npm test                          # workflows A–E over HTTP against a running server (BASE_URL, default http://localhost:3100)
npm run seed -- --reset           # run before each full test pass: the tests change demo data
node scripts/a11y.mjs             # axe-core WCAG 2.2 AA audit (needs Playwright + Chrome)
node scripts/perf.mjs             # dashboard timing (needs Playwright + Chrome)
```

## Deploy

Any Node host with a PostgreSQL database works (a VM, Render, Railway, Fly, or a container).

1. Set the environment variables above as secrets on the host. Never commit `.env.local`.
2. `npm ci && npm run build && npm run migrate`
3. Run two processes: `npm start` (web, port from `PORT`) and `npm run worker` (jobs). Put HTTPS in front (Caddy, nginx or the platform's proxy). Session cookies are `Secure`, `HttpOnly` and `SameSite=Lax` in production.
4. Keep `STORAGE_DIR` on a persistent volume (or wire the S3 driver in `lib/storage.ts` before running several web instances).
5. The login rate limiter is in memory; with several web instances, move it to a shared store.

## Backup and restore

What to back up: the database, the `STORAGE_DIR` folder, and `DATA_ENCRYPTION_KEY` (stored separately, e.g. in a password manager).

```bash
# nightly
pg_dump --format=custom --file=aerionix-$(date +%F).dump "$DATABASE_URL"
tar czf storage-$(date +%F).tgz -C "$(dirname $STORAGE_DIR)" "$(basename $STORAGE_DIR)"

# restore into an empty database
createdb aerionix_restore
pg_restore --no-owner --dbname=postgres://.../aerionix_restore aerionix-2026-12-14.dump
tar xzf storage-2026-12-14.tgz -C /path/to/parent
```

Test a restore at least once a quarter: restore to a scratch database, point a local copy at it, sign in and open a document.
