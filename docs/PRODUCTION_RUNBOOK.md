# NYAYA Production Operations & Hardening Runbook

## 1. Required Production Environment Variables
Copy `.env.example` to `.env` (or inject via your secret manager). Server startup (`NODE_ENV=production`) fails fast if required variables are missing:
- `NODE_ENV=production`
- `PORT=5001`
- `JWT_SECRET` (minimum 24 random characters; never reuse dev secret)
- `PUBLIC_APP_ORIGIN` (e.g. `https://app.nyaya.example`)
- `ALLOWED_ORIGINS` (comma-separated HTTPS origins)
- `DB_PATH` (persistent disk path, e.g. `/var/lib/nyaya/nyaya.db`)
- `GEMINI_API_KEY` and/or `OPENAI_API_KEY` (server-side only)
- `AI_PROVIDER` (`gemini` or `openai`)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (all three required if Google Sign-In is enabled)
- `ENABLE_DEMO_PAYMENTS=false` (default in production; keep disabled until a real payment gateway + verified webhooks are integrated)
- `ENABLE_LIVE_VIDEO=false` (default; keep disabled until an authorized WebRTC/video provider is integrated)

## 2. First-Admin Provisioning (No Demo Seeding in Production)
When `NODE_ENV=production`, `server/db.js` does **not** run `seedDatabase()`. Provision the initial administrator via CLI:
```bash
DB_PATH=/var/lib/nyaya/nyaya.db \
NYAYA_ADMIN_EMAIL=admin@yourdomain.com \
NYAYA_ADMIN_PASSWORD='use-a-strong-12+-char-passphrase' \
NYAYA_ADMIN_NAME='Platform Admin' \
npm run provision:admin
```
Admins sign in exclusively at `/admin` (public admin registration and Google Sign-In for admins are disabled).

## 3. SQLite Suitability & Migration Path
- **Current suitability:** SQLite in `WAL` mode (`better-sqlite3`) is suitable for a single-instance deployment with low-to-moderate write concurrency (up to tens of concurrent active users and ~100k rows) when hosted on a persistent local SSD/volume (not ephemeral container storage or NFS).
- **When to migrate to PostgreSQL:** Multi-instance horizontal scaling, high concurrent writes (uploads/draft autosaves/quotes), or managed HA failover requirements.
- **Migration risks & rollback plan:**
  1. Schema differences (`INTEGER` booleans, JSON text columns vs `JSONB`, timestamp types).
  2. Dual-read/maintenance window required so no in-flight `sessions` or `client_drafts` are lost during cutover.
  3. Rollback: keep the pre-migration SQLite snapshot read-only for 72h; revert app deployment + `DB_PATH` if Postgres cutover fails.

## 4. Backup & Restore
- **Hot backup (safe with WAL mode):**
  ```bash
  sqlite3 /var/lib/nyaya/nyaya.db ".backup '/var/backups/nyaya/nyaya-$(date +%F-%H%M).db'"
  ```
- **Restore:** Stop the Node process, replace `nyaya.db` (and remove stale `-wal`/`-shm` files from the old instance), verify integrity (`PRAGMA integrity_check;`), then start the server.

## 5. File Upload Security & Malware Scanning Plan
- Current controls: extension + MIME allowlist (`.pdf`, `.docx`, `.txt`, `.md`), magic-byte signature verification (`%PDF-`, `PK\x03\x04`), 25 MB per-file limit, 50,000-char extracted text cap, and 4-concurrent-upload backpressure (`MAX_CONCURRENT_UPLOADS`).
- Production recommendation before scaling: stream uploads to a private quarantined object-storage bucket, scan with ClamAV (`clamdscan`) before text extraction, and keep objects encrypted at rest (SSE-KMS) with zero public bucket access.
