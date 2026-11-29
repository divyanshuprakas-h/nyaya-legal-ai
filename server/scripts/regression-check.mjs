import crypto from 'crypto';
import fs from 'fs';
import { spawn } from 'child_process';

const PORT = 5066;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TMP_DB = `/tmp/nyaya_regression_${Date.now()}.db`;
const PASS = 'RegTest_' + crypto.randomBytes(8).toString('hex') + '!9';

class CookieClient {
  constructor() {
    this.cookies = new Map();
  }
  get cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  get csrf() {
    return this.cookies.get('nyaya_csrf') || '';
  }
  async req(path, opts = {}) {
    const headers = { 'X-Forwarded-Proto': 'https', ...(opts.headers || {}) };
    if (this.cookieHeader) headers['Cookie'] = this.cookieHeader;
    if (this.csrf && ['POST', 'PUT', 'PATCH', 'DELETE'].includes((opts.method || 'GET').toUpperCase())) {
      headers['X-CSRF-Token'] = this.csrf;
    }
    const res = await fetch(`${BASE_URL}${path}`, { ...opts, headers });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (v) this.cookies.set(k, v);
        else this.cookies.delete(k);
      }
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, ok: res.ok, json, text };
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Regression assertion failed: ${msg}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const srv = spawn('node', ['server/index.js'], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'development',
      DB_PATH: TMP_DB,
      DATABASE_URL: '',
      BLOB_READ_WRITE_TOKEN: '',
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${BASE_URL}/api/ready`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await sleep(250);
    }
    assert(ready, 'Regression server failed to start');

    const client = new CookieClient();
    const adv = new CookieClient();
    const admin = new CookieClient();

    // Register client & advocate
    const cReg = await client.req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Reg Client', email: 'reg.client@example.com', password: PASS, role: 'CLIENT' }),
    });
    assert(cReg.status === 201, `Client register status ${cReg.status}`);

    const aReg = await adv.req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Adv. Reg Counsel',
        email: 'reg.adv@example.com',
        password: PASS,
        role: 'ADVOCATE',
        credentialId: 'D/REG/2026',
        institution: 'Bar Council of Delhi',
        experienceYears: 5,
      }),
    });
    assert(aReg.status === 201, `Advocate register status ${aReg.status}`);

    // Verify accounts via SQLite directly for local test
    const { default: Database } = await import('better-sqlite3');
    const sqlite = new Database(TMP_DB);
    sqlite.prepare("UPDATE users SET email_verified = 1, kyc_status = 'VERIFIED', is_public_listed = 1").run();
    sqlite.close();

    // 1. Upload persistence (TXT + PDF fallback + invalid rejection + relogin)
    const cLogin = await client.req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reg.client@example.com', password: PASS }),
    });
    assert(cLogin.ok, 'Client login failed');

    const txtFd = new FormData();
    txtFd.append('files', new Blob(['Regression TXT notice ₹10000'], { type: 'text/plain' }), 'reg.txt');
    const upTxt = await client.req('/api/upload', { method: 'POST', body: txtFd });
    assert(upTxt.ok && upTxt.json?.documents?.[0]?.id, 'TXT upload failed');

    const minPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<<>>>>endobj xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF');
    const pdfFd = new FormData();
    pdfFd.append('files', new Blob([minPdf], { type: 'application/pdf' }), 'reg.pdf');
    const upPdf = await client.req('/api/upload', { method: 'POST', body: pdfFd });
    assert(upPdf.ok && upPdf.json?.documents?.[0]?.id, 'PDF upload fallback failed');

    const badFd = new FormData();
    badFd.append('files', new Blob(['not a pdf'], { type: 'application/pdf' }), 'bad.pdf');
    const upBad = await client.req('/api/upload', { method: 'POST', body: badFd });
    assert(upBad.status === 400 && upBad.json?.error?.code === 'INVALID_FILE_CONTENT', 'Bad PDF should be rejected');

    // Logout & fresh login -> verify docs persist
    await client.req('/api/auth/logout', { method: 'POST' });
    await client.req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reg.client@example.com', password: PASS }),
    });
    const docsRes = await client.req('/api/documents');
    assert(docsRes.json?.documents?.length === 2, `Expected 2 persisted docs, got ${docsRes.json?.documents?.length}`);

    // 2. Consultation cancel & reschedule persistence across logout/login
    const advLogin = await adv.req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reg.adv@example.com', password: PASS }),
    });
    assert(advLogin.ok, 'Advocate login failed');
    const advId = advLogin.json.user.id;

    const caseRes = await client.req('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Regression Persistence Case',
        domain: 'Civil',
        clientCity: 'Delhi',
        narrative: 'Testing consultation cancel and proposal shortlist persistence across re-login.',
        visibility: 'ALL_ELIGIBLE',
        consentAccepted: true,
      }),
    });
    assert(caseRes.status === 201, 'Create case failed');
    const caseId = caseRes.json.case.id;

    const conRes = await client.req('/api/consultations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caseId, advocateId: advId, dateIso: '2026-12-21', localTime: '11:00 IST', type: 'Video' }),
    });
    assert(conRes.status === 201, 'Create consultation failed');
    const conId = conRes.json.id;

    const cancelRes = await client.req(`/api/consultations/${conId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    assert(cancelRes.ok, 'Cancel consultation failed');

    // 3. Proposal shortlist & accept persistence across logout/login
    const quoteRes = await adv.req(`/api/cases/${caseId}/quotes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        proposedFee: 2000,
        turnaroundDays: 4,
        scopeOfWork: 'Review notice and draft legal reply for tenancy deposit',
        coverNote: 'Available to review and assist with the notice.',
      }),
    });
    assert(quoteRes.status === 201, `Advocate quote failed (${quoteRes.status}: ${quoteRes.json?.error?.message || ''})`);
    const quoteId = quoteRes.json.quote.id;

    const shortlistRes = await client.req(`/api/quotes/${quoteId}/shortlist`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shortlisted: true }),
    });
    assert(shortlistRes.ok && shortlistRes.json?.isShortlisted === true, 'Shortlist failed');

    await client.req('/api/auth/logout', { method: 'POST' });
    await client.req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reg.client@example.com', password: PASS }),
    });

    const consAfter = await client.req('/api/consultations');
    assert(consAfter.json?.consultations?.find((c) => c.id === conId)?.status === 'CANCELLED', 'Cancelled consultation did not persist');

    const casesAfter = await client.req('/api/cases');
    const qAfter = casesAfter.json?.cases?.find((c) => c.id === caseId)?.quotes?.find((q) => q.id === quoteId);
    assert(qAfter?.isShortlisted === true, 'Shortlist did not persist across logout/login');

    const acceptRes = await client.req(`/api/quotes/${quoteId}/accept`, { method: 'POST' });
    assert(acceptRes.ok && acceptRes.json?.case?.status === 'COUNSEL_ASSIGNED', 'Accept quote failed');

    console.log('REGRESSION CHECK PASSED: upload persistence, cancel persistence, shortlist persistence, quote accept');
  } finally {
    srv.kill('SIGKILL');
    fs.rmSync(TMP_DB, { force: true });
    fs.rmSync(TMP_DB + '-wal', { force: true });
    fs.rmSync(TMP_DB + '-shm', { force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
