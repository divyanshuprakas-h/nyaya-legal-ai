# NYAYA Production Operations & Deployment Runbook

## 1. Live Vercel Architecture
- **Frontend:** Vite SPA (`npm run build` -> `dist/`)
- **Backend API:** Express serverless function (`api/index.js` -> `server/index.js`, `maxDuration: 30` in `vercel.json`)
- **Persistent Database:** Neon Serverless PostgreSQL (`DATABASE_URL` in Vercel Production & Preview)
- **Private Document Storage:** Vercel Blob Private Store (`BLOB_READ_WRITE_TOKEN` in Vercel Production & Preview), accessed only via authorized routes (`POST /api/documents/:id/signed-url` + `GET /api/documents/:id/download`) with 5-minute HMAC-signed URLs.

## 2. Required Production Environment Variables (Vercel Project Settings)
Configure all secrets in Vercel **Project Settings -> Environment Variables** (never commit `.env*` or put secrets in `VITE_*` variables):
- `JWT_SECRET` — 24+ char random secret (configured for Production & Preview)
- `PUBLIC_APP_ORIGIN` — e.g. `https://nyaya-legal-ai.vercel.app`
- `ALLOWED_ORIGINS` — comma-separated HTTPS origins
- `DATABASE_URL` — Neon PostgreSQL pooled connection string (automatically injected by Neon Vercel integration)
- `BLOB_READ_WRITE_TOKEN` — Private Vercel Blob token (automatically injected by Vercel Blob store)
- `RESEND_API_KEY` and `EMAIL_FROM` — Required for production email verification and password reset
- `GEMINI_API_KEY` and/or `OPENAI_API_KEY` (and optional `AI_PROVIDER=gemini|openai`) — Required for live AI responses and server transcription
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` — Optional; required only if Google Sign-In is enabled
- `ENABLE_DEMO_PAYMENTS=false` and `ENABLE_LIVE_VIDEO=false` — Keep disabled in production until real payment gateway & WebRTC providers are integrated

## 3. First-Admin Provisioning (No Demo Seeding in Production)
When `NODE_ENV=production`, `server/db.js` does **not** seed demo accounts or sample matters. Provision the initial administrator via CLI against `DATABASE_URL`:
```bash
vercel env pull .env.prod.local --environment=production
set -a; source .env.prod.local; set +a
NYAYA_ADMIN_EMAIL=admin@yourdomain.com \
NYAYA_ADMIN_PASSWORD='use-a-strong-12+-char-passphrase' \
NYAYA_ADMIN_NAME='Platform Admin' \
npm run provision:admin
rm -f .env.prod.local
```
Admins sign in exclusively at `/admin`.

## 4. Database Schema, Backups & Rollback
- Schema initialization (`ensureDbReady()` in `server/db.js`) runs idempotent `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements automatically on serverless cold start.
- **Neon Backup / Point-in-Time Restore:** Use Neon Branches or `pg_dump "$DATABASE_URL_UNPOOLED" -Fc -f nyaya-backup.dump` before any destructive schema change.
- **Deployment Rollback:** In Vercel Dashboard or CLI, promote the previous verified deployment (`vercel promote <previous-deployment-url>`), or revert the commit (`git revert <sha>`) and redeploy (`NODE_OPTIONS="--dns-result-order=ipv4first" vercel --prod`).
