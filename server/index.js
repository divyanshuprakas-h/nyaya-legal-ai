import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import multer from 'multer';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import nodemailer from 'nodemailer';

import { put as blobPut, get as blobGet, del as blobDel } from '@vercel/blob';
import db, { generateId } from './db.js';
import { authenticate, requireRole, requireAdminReauth, ADMIN_REAUTH_WINDOW_MS, JWT_SECRET } from './middleware/auth.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STATUTES_CATALOG = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../src/data/statutes.json'), 'utf-8')
);

const app = express();
const PORT = process.env.PORT || 5001;
const IS_PROD = process.env.NODE_ENV === 'production';
const ENABLE_DEMO_PAYMENTS = process.env.ENABLE_DEMO_PAYMENTS === 'true' || !IS_PROD;
const ENABLE_LIVE_VIDEO = process.env.ENABLE_LIVE_VIDEO === 'true';

const VERCEL_DERIVED_ORIGIN = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : '';

const PUBLIC_APP_ORIGIN =
  process.env.PUBLIC_APP_ORIGIN ||
  VERCEL_DERIVED_ORIGIN ||
  'http://localhost:5173';

const ALLOWED_ORIGINS = Array.from(
  new Set(
    [
      ...(process.env.ALLOWED_ORIGINS || PUBLIC_APP_ORIGIN)
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
      ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
      ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
        : []),
    ]
  )
);

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI ||
  (IS_PROD ? '' : `http://localhost:${PORT}/api/auth/google/callback`);

function isGoogleConfigured() {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REDIRECT_URI);
}

function validateProductionConfig() {
  if (!IS_PROD) return;
  const errors = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) {
    errors.push('JWT_SECRET must be set and at least 24 characters in production.');
  }
  if (!process.env.PUBLIC_APP_ORIGIN && !VERCEL_DERIVED_ORIGIN) {
    errors.push('PUBLIC_APP_ORIGIN must be explicitly configured in production.');
  }
  if ((!process.env.ALLOWED_ORIGINS && !VERCEL_DERIVED_ORIGIN) || ALLOWED_ORIGINS.length === 0) {
    errors.push('ALLOWED_ORIGINS must be explicitly configured in production.');
  }
  if (GOOGLE_CLIENT_ID && (!GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI)) {
    errors.push('GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI are required when GOOGLE_CLIENT_ID is set.');
  }
  if (errors.length > 0) {
    console.error('Production configuration validation failed:\n- ' + errors.join('\n- '));
    process.exit(1);
  }
}

validateProductionConfig();

function redactMeta(meta = {}) {
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/key|secret|token|password|authorization|cookie/i.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string' && v.length > 300) {
      out[k] = `${v.slice(0, 300)}...`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

function logEvent(level, event, meta = {}) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...redactMeta(meta),
  };
  if (level === 'error') {
    console.error(JSON.stringify(payload));
  } else {
    console.log(JSON.stringify(payload));
  }
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https:; frame-ancestors 'none';"
  );
  if (IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
      return cb(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use('/api', async (_req, _res, next) => {
  try {
    await db.ensureDbReady();
    next();
  } catch (err) {
    next(err);
  }
});
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.get('/api/health', async (_req, res) => {
  res.json({ status: 'ok', env: IS_PROD ? 'production' : 'development', uptimeSec: Math.round(process.uptime()) });
});

function isResendConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

function isGmailSmtpConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

function isEmailConfigured() {
  return isResendConfigured() || isGmailSmtpConfigured();
}

async function sendTransactionalEmail({ to, subject, text }) {
  if (!isEmailConfigured()) return false;
  if (isResendConfigured()) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [to],
        subject,
        text,
      }),
    });
    return res.ok;
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `NYAYA Legal <${process.env.GMAIL_USER}>`,
      to,
      subject,
      text,
    });
    return true;
  } catch {
    return false;
  }
}

function isValidGeminiKey(key) {
  if (typeof key !== 'string') return false;
  const cleaned = key.trim().replace(/^["']|["']$/g, '');
  return cleaned.startsWith('AIzaSy') && cleaned.length >= 35 && !cleaned.includes('[SENSITIVE]');
}

function isValidOpenAIKey(key) {
  if (typeof key !== 'string') return false;
  const cleaned = key.trim().replace(/^["']|["']$/g, '');
  return cleaned.startsWith('sk-') && cleaned.length >= 20 && !cleaned.includes('[SENSITIVE]');
}

app.get('/api/ready', async (_req, res) => {
  try {
    await db.queryOne('SELECT 1 AS ok');
    const isEphemeralVercelSqlite = Boolean(process.env.VERCEL && !db.isPostgres);
    const storageConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
    const emailConfigured = isEmailConfigured();
    const aiConfigured = Boolean(
      isValidGeminiKey(dynamicConfig.geminiKey || process.env.GEMINI_API_KEY) ||
      isValidOpenAIKey(dynamicConfig.openaiKey || process.env.OPENAI_API_KEY)
    );

    const status = IS_PROD && (isEphemeralVercelSqlite || (process.env.VERCEL && !storageConfigured)) ? 'not_ready' : 'ready';
    return res.status(status === 'ready' ? 200 : 503).json({
      status,
      db: db.isPostgres
        ? 'postgres_ok'
        : isEphemeralVercelSqlite
          ? 'ephemeral_sqlite_blocked_for_prod'
          : 'sqlite_local_ok',
      storage: storageConfigured ? 'vercel_blob_private' : 'text_extraction_only',
      emailConfigured,
      aiConfigured,
      features: {
        demoPaymentsEnabled: ENABLE_DEMO_PAYMENTS,
        liveVideoEnabled: ENABLE_LIVE_VIDEO,
        googleOAuthConfigured: isGoogleConfigured(),
      },
    });
  } catch {
    return res.status(503).json({ status: 'not_ready', db: 'error' });
  }
});

let dynamicConfig = {
  geminiKey: process.env.GEMINI_API_KEY || '',
  openaiKey: process.env.OPENAI_API_KEY || '',
};

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'];
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'application/octet-stream',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 10 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext) && !ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new Error('Unsupported file format. Only PDF, DOCX, TXT, and MD files up to 25 MB are accepted.'));
    }
    cb(null, true);
  },
});

function maskPiiText(text = '') {
  return String(text)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED-PHONE]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED-EMAIL]')
    .replace(/\b[A-Za-z]{5}[0-9]{4}[A-Za-z]\b/g, '[REDACTED-PAN]');
}

async function recordAuditLog({ actorId, actorName, actorRole, action, targetType, targetId, reason }) {
  await db.execute(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [generateId('aud'),
    actorId,
    actorName,
    actorRole,
    action,
    targetType,
    targetId,
    reason || null]);
}

// Session policies (server-enforced; Admin is always stricter and never allows keepSignedIn)
const SESSION_POLICIES = {
  ADMIN: {
    accessTtlSec: 10 * 60, // 10 minutes
    inactivityMs: 30 * 60 * 1000, // 30 minutes
    maxLifetimeMs: 8 * 60 * 60 * 1000, // 8 hours
    keepSignedIn: false,
  },
  STANDARD_DEFAULT: {
    accessTtlSec: 15 * 60, // 15 minutes
    inactivityMs: 2 * 60 * 60 * 1000, // 2 hours
    maxLifetimeMs: 24 * 60 * 60 * 1000, // 24 hours
    keepSignedIn: false,
  },
  STANDARD_EXTENDED: {
    accessTtlSec: 15 * 60, // 15 minutes
    inactivityMs: 7 * 24 * 60 * 60 * 1000, // 7 days
    maxLifetimeMs: 30 * 24 * 60 * 60 * 1000, // 30 days
    keepSignedIn: true,
  },
};

function getSessionPolicy(role, keepSignedInRequested = false) {
  if (role === 'ADMIN') return SESSION_POLICIES.ADMIN;
  return keepSignedInRequested ? SESSION_POLICIES.STANDARD_EXTENDED : SESSION_POLICIES.STANDARD_DEFAULT;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function signAccessToken(user, sessionId, ttlSec) {
  return jwt.sign(
    { id: user.id, sid: sessionId, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: ttlSec }
  );
}

function formatEscrowRow(escrow) {
  if (!escrow) return null;
  const statusMap = {
    HELD_IN_ESCROW: 'DEMO_HELD',
    RELEASED: 'RELEASED',
    DISPUTED: 'DISPUTED',
    REFUNDED: 'REFUNDED',
  };
  return {
    id: escrow.id,
    caseId: escrow.case_id,
    quotationId: escrow.quotation_id,
    amount: escrow.amount,
    platformFee: escrow.platform_fee,
    counselPayout: escrow.counsel_payout,
    status: statusMap[escrow.status] || 'DEMO_HELD',
    rawStatus: escrow.status,
    isDemo: Boolean(escrow.is_demo ?? 1),
    note: escrow.note || 'Prototype demo ledger record (no live payment gateway integrated).',
    createdAt: escrow.created_at,
  };
}

async function hasActiveAdminGrant(adminId, targetType, targetId) {
  const now = Date.now();
  const grant = await db.queryOne(
    'SELECT id FROM admin_access_grants WHERE admin_id = ? AND target_type = ? AND target_id = ? AND expires_at > ?',
    [adminId, targetType, targetId, now]
  );
  return Boolean(grant);
}

// Helper to hydrate cases with privacy-safe PII scoping & role-based field allowlisting
async function hydrateCases(caseRows, viewerUser = null) {
  return Promise.all(caseRows.map(async (c) => {
    const client = await db.queryOne('SELECT full_name FROM users WHERE id = ?', [c.client_id]);
    const quoteRows = await db.queryAll(`
      SELECT q.*, u.kyc_status as user_kyc_status
      FROM quotations q
      LEFT JOIN users u ON q.counsel_id = u.id
      WHERE q.case_id = ?
      ORDER BY q.created_at DESC
    `, [c.id]);
    const acceptedQuote = quoteRows.find((q) => q.id === c.accepted_quote_id);

    const isOwner = Boolean(viewerUser && c.client_id === viewerUser.id);
    const isAdmin = Boolean(viewerUser && viewerUser.role === 'ADMIN');
    const isAdminExceptional = isAdmin && await hasActiveAdminGrant(viewerUser.id, 'CASE', c.id);
    const isAssignedCounsel = Boolean(viewerUser && acceptedQuote && acceptedQuote.counsel_id === viewerUser.id);
    const canSeeClientIdentity = Boolean(isOwner || isAssignedCounsel || isAdminExceptional);

    // Scope quotes strictly:
    // - Client owner sees all proposals for their own case
    // - Advocates & Students see ONLY their own submitted proposal (never competitors' bids)
    // - Routine Admin sees only aggregate count & non-private metadata
    const visibleQuoteRows = isOwner
      ? quoteRows
      : isAdmin && !isAdminExceptional
        ? []
        : viewerUser
          ? quoteRows.filter((q) => q.counsel_id === viewerUser.id)
          : [];

    const quotes = visibleQuoteRows.map((q) => ({
      id: q.id,
      caseId: q.case_id,
      counselId: q.counsel_id,
      counselName: q.counsel_name,
      counselType: q.counsel_type,
      barOrCollege: q.bar_or_college,
      experienceYears: q.experience_years,
      proposedFee: q.proposed_fee,
      turnaroundDays: q.turnaround_days,
      scopeOfWork: q.scope_of_work,
      exclusions:
        q.exclusions ||
        (q.counsel_type === 'STUDENT_INTERN'
          ? 'Supervised academic research memo only; no formal legal advice, filing, or representation.'
          : 'Court appearance fees and third-party filing charges excluded unless specified.'),
      coverNote: q.cover_note,
      status: q.status,
      isShortlisted: Boolean(q.is_shortlisted),
      isVerified: (q.user_kyc_status || 'PENDING') === 'VERIFIED',
      isDemo: Boolean(q.is_demo),
      createdAt: q.created_at,
    }));

    // Routine Admin does NOT receive private case documents or full narratives
    const docs =
      isAdmin && !isAdminExceptional
        ? []
        : (await db.queryAll('SELECT * FROM case_documents WHERE case_id = ? ORDER BY created_at DESC', [c.id]))
            .filter((d) => isOwner || Boolean(d.is_shared))
            .map((d) => {
              const safeText = canSeeClientIdentity || !c.pii_redacted ? d.extracted_text : maskPiiText(d.extracted_text);
              const safeSnippet = canSeeClientIdentity || !c.pii_redacted ? d.preview_snippet : maskPiiText(d.preview_snippet || '');
              return {
                id: d.id,
                name: d.name,
                size: d.size,
                type: d.mime_type,
                text: safeText,
                wordCount: d.word_count,
                characterCount: safeText.length,
                riskScore: d.risk_score,
                estimatedComplexity: d.estimated_complexity,
                limitationGuidance: d.limitation_guidance,
                statutoryCitations: JSON.parse(d.statutory_citations || '[]'),
                flags: JSON.parse(d.flags || '[]'),
                previewSnippet: safeSnippet,
                isShared: Boolean(d.is_shared),
              };
            });

    const escrow = await db.queryOne('SELECT * FROM escrow_transactions WHERE case_id = ?', [c.id]);
    const shouldMaskText = !canSeeClientIdentity && Boolean(c.pii_redacted);
    const isRoutineAdmin = isAdmin && !isAdminExceptional;

    return {
      id: c.id,
      clientId: canSeeClientIdentity ? c.client_id : undefined,
      clientName: canSeeClientIdentity
        ? client?.full_name || 'Citizen Client'
        : c.is_demo
          ? 'Confidential Citizen (Demo Case)'
          : 'Confidential Citizen',
      title: isRoutineAdmin
        ? `[${c.domain}] Case ${c.id.slice(0, 8)}`
        : shouldMaskText
          ? maskPiiText(c.title)
          : c.title,
      clientCity: c.client_city,
      domain: c.domain,
      summary: isRoutineAdmin
        ? 'Private legal summary hidden from routine Admin view.'
        : shouldMaskText
          ? maskPiiText(c.summary)
          : c.summary,
      fullNarrative: isRoutineAdmin
        ? ''
        : shouldMaskText
          ? maskPiiText(c.full_narrative)
          : c.full_narrative,
      statutoryCitations: JSON.parse(c.statutory_citations || '[]'),
      complexity: c.complexity,
      incidentDate: isRoutineAdmin ? undefined : c.incident_date || undefined,
      urgency: c.urgency || 'STANDARD',
      piiRedacted: Boolean(c.pii_redacted),
      visibility: c.visibility || 'ALL_ELIGIBLE',
      researchEligible: Boolean(c.research_eligible ?? 1),
      isModeratedHidden: Boolean(c.is_moderated_hidden),
      isDemo: Boolean(c.is_demo),
      status: c.status,
      acceptedQuoteId: c.accepted_quote_id,
      quoteCount: quoteRows.length,
      createdAt: c.created_at,
      quotes,
      documents: docs,
      escrow: formatEscrowRow(escrow),
    };
  }));
}

// ==========================================
// 1. AUTHENTICATION, COOKIES, CSRF & GOOGLE OAUTH (PKCE)
// ==========================================

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again later.' },
  },
});

function enforceHttpsInProd(req, res, next) {
  if (!IS_PROD) return next();
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (!isSecure) {
    return res.status(403).json({
      success: false,
      error: { code: 'HTTPS_REQUIRED', message: 'HTTPS is required for authentication in production.' },
    });
  }
  next();
}

function clearAuthCookies(res) {
  res.clearCookie('nyaya_session', { path: '/' });
  res.clearCookie('nyaya_refresh', { path: '/api/auth' });
  res.clearCookie('nyaya_csrf', { path: '/' });
}

function setAuthCookies(res, { accessToken, accessTtlSec, refreshToken, refreshRemainingMs }) {
  const csrfToken = crypto.randomBytes(24).toString('hex');

  res.cookie('nyaya_session', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/',
    maxAge: Math.min(accessTtlSec * 1000, refreshRemainingMs),
  });

  res.cookie('nyaya_refresh', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/api/auth',
    maxAge: refreshRemainingMs,
  });

  res.cookie('nyaya_csrf', csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/',
    maxAge: refreshRemainingMs,
  });
}

function formatSessionMeta(session) {
  if (!session) return null;
  const now = Date.now();
  return {
    expiresAt: session.expires_at,
    lastActivityAt: session.last_activity_at,
    inactivityTimeoutMs: session.inactivity_ms,
    keepSignedIn: Boolean(session.keep_signed_in),
    reauthRequired:
      session.role === 'ADMIN' ? !session.reauth_at || now - session.reauth_at > ADMIN_REAUTH_WINDOW_MS : false,
  };
}

async function revokeUserSessions(userId, reason = 'REVOKED') {
  const now = Date.now();
  await db.withTransaction(async () => {
    await db.execute('UPDATE sessions SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND revoked_at IS NULL', [
      now,
      reason,
      userId,
    ]);
    await db.execute(
      'UPDATE refresh_tokens SET revoked_at = ? WHERE session_id IN (SELECT id FROM sessions WHERE user_id = ?) AND revoked_at IS NULL'
    , [now, userId]);
  });
}

async function revokeSessionById(sessionId, reason = 'REVOKED') {
  if (!sessionId) return;
  const now = Date.now();
  await db.withTransaction(async () => {
    await db.execute('UPDATE sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL', [now,
      reason,
      sessionId]);
    await db.execute('UPDATE refresh_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL', [now,
      sessionId]);
  });
}

async function createAppSession(res, user, { keepSignedIn = false, reauthAt = null } = {}) {
  const policy = getSessionPolicy(user.role, keepSignedIn);
  const now = Date.now();
  const sessionId = generateId('ses');
  const familyId = generateId('fam');
  const expiresAt = now + policy.maxLifetimeMs;
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const refreshHash = hashToken(refreshToken);

  await db.withTransaction(async () => {
    await db.execute(`
      INSERT INTO sessions (id, user_id, family_id, role, keep_signed_in, inactivity_ms, last_activity_at, expires_at, reauth_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [sessionId,
      user.id,
      familyId,
      user.role,
      policy.keepSignedIn ? 1 : 0,
      policy.inactivityMs,
      now,
      expiresAt,
      reauthAt !== null ? reauthAt : user.role === 'ADMIN' ? now : null,
      now]);

    await db.execute(`
      INSERT INTO refresh_tokens (token_hash, session_id, family_id, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `, [refreshHash, sessionId, familyId, expiresAt, now]);
  });

  const accessToken = signAccessToken(user, sessionId, policy.accessTtlSec);
  setAuthCookies(res, {
    accessToken,
    accessTtlSec: policy.accessTtlSec,
    refreshToken,
    refreshRemainingMs: policy.maxLifetimeMs,
  });

  const session = await db.queryOne('SELECT * FROM sessions WHERE id = ?', [sessionId]);
  return { token: accessToken, session: formatSessionMeta(session) };
}

function sanitizeReturnTo(raw) {
  if (!raw || typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (trimmed === '/' || trimmed === '/admin') return trimmed;
  return '/';
}

function maskEmailAddress(email = '') {
  const [local, domain] = String(email).split('@');
  if (!local || !domain) return 'your email';
  const head = local.slice(0, 2);
  return `${head}***@${domain}`;
}

function createCodeChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().email('Valid email address required'),
  phone: z.string().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['CLIENT', 'ADVOCATE', 'STUDENT_INTERN']), // ADMIN cannot register publicly
  credentialId: z.string().optional(),
  institution: z.string().optional(),
  experienceYears: z.number().int().min(0).max(70).optional(),
  keepSignedIn: z.boolean().optional(),
});

app.post('/api/auth/register', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.errors[0]?.message || 'Invalid registration data.',
        },
      });
    }

    const { fullName, email, phone, password, role, credentialId, institution, experienceYears, keepSignedIn } = parsed.data;

    if ((role === 'ADVOCATE' || role === 'STUDENT_INTERN') && (!credentialId?.trim() || !institution?.trim())) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_CREDENTIALS',
          message:
            role === 'ADVOCATE'
              ? 'Bar Council Enrollment Number and State Bar Council are required for Advocate KYC review.'
              : 'University Enrollment / Roll Number and BCI-approved Law School name are required for Student KYC review.',
        },
      });
    }

    const existing = await db.queryOne('SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    if (existing) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'REGISTRATION_UNAVAILABLE',
          message: 'Unable to complete registration with that email. Try signing in instead.',
        },
      });
    }

    const userId = generateId('usr');
    const passwordHash = bcrypt.hashSync(password, 10);
    const kycStatus = role === 'CLIENT' ? 'VERIFIED' : 'PENDING';

    await db.execute(`
      INSERT INTO users (id, email, phone, password_hash, full_name, role, credential_id, institution, experience_years, kyc_status, auth_provider, email_verified, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'password', 0, 0)
    `, [userId,
      email.toLowerCase(),
      phone?.trim() || null,
      passwordHash,
      fullName.trim(),
      role,
      credentialId?.trim() || null,
      institution?.trim() || null,
      experienceYears || 0,
      kycStatus]);

    const newUser = (await db.queryOne('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?', [userId]));

    const rawVerifyToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawVerifyToken).digest('hex');
    const now = Date.now();
    await db.execute(`
      INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `, [generateId('evt'), userId, tokenHash, now + 24 * 60 * 60 * 1000, now]);

    if (IS_PROD && !isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        error: {
          code: 'EMAIL_DELIVERY_NOT_CONFIGURED',
          message: 'Email verification delivery is not configured on this server yet.',
        },
      });
    }

    if (isEmailConfigured()) {
      await sendTransactionalEmail({
        to: email.toLowerCase(),
        subject: 'Verify your NYAYA account email',
        text: `Your NYAYA verification token is:\n\n${rawVerifyToken}\n\nOr open: ${PUBLIC_APP_ORIGIN}/?verify_token=${rawVerifyToken}\n\nThis token expires in 24 hours.`,
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      requiresEmailVerification: true,
      message: 'Account created. Please verify your email address before signing in.',
      user: newUser,
      ...(IS_PROD ? {} : { devVerificationToken: rawVerifyToken }),
    });
  } catch (err) {
    logEvent('error', 'REGISTER_ERROR', { message: err?.message });
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Registration failed.' },
    });
  }
});

app.post('/api/auth/verify-email', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const keepSignedIn = Boolean(req.body?.keepSignedIn);
    if (!token) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Verification token is required.' },
      });
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const row = (await db.queryOne('SELECT * FROM email_verification_tokens WHERE token_hash = ? AND used_at IS NULL', [tokenHash]));

    if (!row || row.expires_at < now) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Verification link or token is invalid or expired.' },
      });
    }

    await db.withTransaction(async () => {
      await db.execute('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?', [now, row.id]);
      await db.execute('UPDATE users SET email_verified = 1 WHERE id = ?', [row.user_id]);
    });

    const user = (await db.queryOne('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?', [row.user_id]));

    if (!user || user.is_disabled) {
      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_DISABLED', message: 'This account is disabled.' },
      });
    }

    const { token: sessionToken, session } = await createAppSession(res, user, { keepSignedIn });
    return res.json({ success: true, token: sessionToken, user, session });
  } catch (err) {
    logEvent('error', 'VERIFY_EMAIL_ERROR', { message: err?.message });
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unable to verify email.' },
    });
  }
});

app.post('/api/auth/resend-verification', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email is required.' },
      });
    }
    const user = await db.queryOne('SELECT id, auth_provider, email_verified, is_disabled FROM users WHERE email = ?', [email]);
    if (!user || user.is_disabled || user.auth_provider !== 'password' || user.email_verified) {
      return res.json({
        success: true,
        message: 'If an unverified account exists for that email, a fresh verification token has been issued.',
      });
    }
    const rawVerifyToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawVerifyToken).digest('hex');
    const now = Date.now();
    await db.execute(`
      INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `, [generateId('evt'), user.id, tokenHash, now + 24 * 60 * 60 * 1000, now]);

    if (isEmailConfigured()) {
      await sendTransactionalEmail({
        to: email,
        subject: 'Verify your NYAYA account email',
        text: `Your NYAYA verification token is:\n\n${rawVerifyToken}\n\nThis token expires in 24 hours.`,
      }).catch(() => {});
    }

    return res.json({
      success: true,
      message: 'If an unverified account exists for that email, a fresh verification token has been issued.',
      ...(IS_PROD ? {} : { devVerificationToken: rawVerifyToken }),
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to resend verification.' } });
  }
});

app.post('/api/auth/forgot-password', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Email is required.' } });
    }
    const user = await db.queryOne('SELECT id, auth_provider, is_disabled FROM users WHERE email = ?', [email]);
    if (!user || user.is_disabled || user.auth_provider !== 'password') {
      return res.json({
        success: true,
        message: 'If a password account exists for that email, password reset instructions have been prepared.',
      });
    }
    const rawResetToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const now = Date.now();
    await db.execute(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `, [generateId('prt'), user.id, tokenHash, now + 60 * 60 * 1000, now]);

    if (isEmailConfigured()) {
      await sendTransactionalEmail({
        to: email,
        subject: 'Reset your NYAYA password',
        text: `Your NYAYA password reset token is:\n\n${rawResetToken}\n\nThis token expires in 1 hour.`,
      }).catch(() => {});
    }

    return res.json({
      success: true,
      message: 'If a password account exists for that email, password reset instructions have been prepared.',
      ...(IS_PROD ? {} : { devResetToken: rawResetToken }),
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to process password reset request.' } });
  }
});

app.post('/api/auth/reset-password', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid reset token and a new password (min 8 characters) are required.' },
      });
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const row = (await db.queryOne('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL', [tokenHash]));

    if (!row || row.expires_at < now) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Reset token is invalid or expired.' },
      });
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    await db.withTransaction(async () => {
      await db.execute('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [now, row.id]);
      await db.execute('UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?', [passwordHash, row.user_id]);
      await db.execute("UPDATE sessions SET revoked_at = ?, revoke_reason = 'PASSWORD_RESET' WHERE user_id = ? AND revoked_at IS NULL", [now,
        row.user_id]);
    });

    return res.json({ success: true, message: 'Password updated. Please sign in with your new password.' });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to reset password.' } });
  }
});

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  keepSignedIn: z.boolean().optional(),
});

app.post('/api/auth/login', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Valid email and password are required.' },
      });
    }

    const { email, password, keepSignedIn } = parsed.data;
    const userRow = await db.queryOne('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);

    if (!userRow || userRow.auth_provider === 'google' || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      });
    }

    if (userRow.is_disabled) {
      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_DISABLED', message: 'This account has been disabled. Please contact support.' },
      });
    }

    if (userRow.auth_provider === 'password' && !userRow.email_verified) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before signing in.',
        },
      });
    }

    const { password_hash, google_sub, ...safeUser } = userRow;
    const { token, session } = await createAppSession(res, safeUser, { keepSignedIn: Boolean(keepSignedIn) });

    return res.json({ success: true, token, user: safeUser, session });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Authentication failed.' },
    });
  }
});

app.post('/api/auth/refresh', enforceHttpsInProd, async (req, res) => {
  try {
    const rawRefresh = req.cookies?.nyaya_refresh;
    if (!rawRefresh) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session expired. Please sign in again.' },
      });
    }

    const tokenHash = hashToken(rawRefresh);
    const tokenRow = await db.queryOne('SELECT * FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);
    if (!tokenRow) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Your session is no longer valid. Please sign in again.' },
      });
    }

    const session = await db.queryOne('SELECT * FROM sessions WHERE id = ?', [tokenRow.session_id]);
    const now = Date.now();

    // Detect reuse of a rotated or revoked refresh token -> revoke entire token family!
    if (tokenRow.used_at || tokenRow.revoked_at || !session || session.revoked_at) {
      await db.withTransaction(async () => {
        await db.execute("UPDATE sessions SET revoked_at = ?, revoke_reason = 'REFRESH_TOKEN_REUSE' WHERE family_id = ? AND revoked_at IS NULL", [now,
          tokenRow.family_id]);
        await db.execute('UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL', [now,
          tokenRow.family_id]);
      });
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: {
          code: 'SESSION_REVOKED',
          message: 'Security notice: your session was revoked due to token reuse. Please sign in again.',
        },
      });
    }

    if (now > session.expires_at) {
      await revokeSessionById(session.id, 'MAX_LIFETIME_EXCEEDED');
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session reached its maximum lifetime. Please sign in again.' },
      });
    }

    if (now - session.last_activity_at > session.inactivity_ms) {
      await revokeSessionById(session.id, 'INACTIVITY_TIMEOUT');
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session expired due to inactivity. Please sign in again.' },
      });
    }

    const user = (await db.queryOne(
        'SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?'
      , [session.user_id]));

    if (!user || user.is_disabled || user.role !== session.role) {
      await revokeSessionById(session.id, user?.is_disabled ? 'ACCOUNT_DISABLED' : 'ROLE_CHANGED');
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Your session is no longer valid. Please sign in again.' },
      });
    }

    const policy = getSessionPolicy(user.role, Boolean(session.keep_signed_in));
    const newRefreshToken = crypto.randomBytes(48).toString('base64url');
    const newRefreshHash = hashToken(newRefreshToken);
    const remainingMs = Math.max(1000, session.expires_at - now);

    await db.withTransaction(async () => {
      await db.execute('UPDATE refresh_tokens SET used_at = ? WHERE token_hash = ?', [now, tokenHash]);
      await db.execute(`
        INSERT INTO refresh_tokens (token_hash, session_id, family_id, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `, [newRefreshHash, session.id, session.family_id, session.expires_at, now]);
      await db.execute('UPDATE sessions SET last_activity_at = ? WHERE id = ?', [now, session.id]);
    });

    const accessToken = signAccessToken(user, session.id, policy.accessTtlSec);
    setAuthCookies(res, {
      accessToken,
      accessTtlSec: policy.accessTtlSec,
      refreshToken: newRefreshToken,
      refreshRemainingMs: remainingMs,
    });

    const updatedSession = await db.queryOne('SELECT * FROM sessions WHERE id = ?', [session.id]);
    return res.json({ success: true, user, session: formatSessionMeta(updatedSession) });
  } catch (err) {
    console.error('Refresh error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Could not refresh session.' },
    });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const accessCookie = req.cookies?.nyaya_session;
    if (accessCookie) {
      const decoded = jwt.decode(accessCookie);
      if (decoded && typeof decoded === 'object' && decoded.sid) {
        await revokeSessionById(decoded.sid, 'LOGOUT');
      }
    }
    const rawRefresh = req.cookies?.nyaya_refresh;
    if (rawRefresh) {
      const row = await db.queryOne('SELECT session_id FROM refresh_tokens WHERE token_hash = ?', [hashToken(rawRefresh)]);
      if (row?.session_id) {
        await revokeSessionById(row.session_id, 'LOGOUT');
      }
    }
  } catch {}
  clearAuthCookies(res);
  return res.json({ success: true });
});

app.get('/api/auth/me', authenticate, async (req, res) => {
  return res.json({ success: true, user: req.user, session: formatSessionMeta(req.session) });
});

app.post('/api/auth/reauth', authLimiter, enforceHttpsInProd, authenticate, requireRole('ADMIN'), async (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Administrator password is required.' },
      });
    }

    const userRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect administrator password.' },
      });
    }

    // Regenerate session identifier after privilege confirmation
    await revokeSessionById(req.session.id, 'REAUTH_ROTATED');
    const { password_hash, google_sub, ...safeUser } = userRow;
    const { session } = await createAppSession(res, safeUser, { keepSignedIn: false, reauthAt: Date.now() });
    return res.json({ success: true, user: safeUser, session });
  } catch (err) {
    console.error('Reauth error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Reauthentication failed.' },
    });
  }
});

app.post('/api/auth/change-password', authLimiter, enforceHttpsInProd, authenticate, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Current password and a new password (min 8 characters) are required.' },
      });
    }

    const userRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!userRow || userRow.auth_provider === 'google' || !bcrypt.compareSync(currentPassword, userRow.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect.' },
      });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);
    await revokeUserSessions(req.user.id, 'PASSWORD_CHANGE');

    const { password_hash, google_sub, ...safeUser } = userRow;
    const { session } = await createAppSession(res, safeUser, {
      keepSignedIn: Boolean(req.session?.keep_signed_in),
      reauthAt: safeUser.role === 'ADMIN' ? Date.now() : null,
    });
    return res.json({ success: true, user: safeUser, session });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unable to update password.' },
    });
  }
});

app.get('/api/auth/google/status', async (_req, res) => {
  return res.json({
    configured: isGoogleConfigured(),
    scopes: ['openid', 'email', 'profile'],
  });
});

app.get('/api/auth/google/start', authLimiter, enforceHttpsInProd, async (req, res) => {
  const returnTo = sanitizeReturnTo(req.query.returnTo);
  if (!isGoogleConfigured()) {
    return res.redirect(`${PUBLIC_APP_ORIGIN}${returnTo}?auth_error=google_not_configured`);
  }

  const mode = req.query.mode === 'register' ? 'register' : 'login';
  const requestedRole = String(req.query.role || 'CLIENT');
  const safeRole = ['CLIENT', 'ADVOCATE', 'STUDENT_INTERN'].includes(requestedRole) ? requestedRole : 'CLIENT';
  const keepSignedIn = req.query.keepSignedIn === 'true' || req.query.keepSignedIn === '1' ? 1 : 0;

  // Clean expired OAuth states
  await db.execute('DELETE FROM oauth_states WHERE expires_at < ?', [Date.now()]);

  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = createCodeChallenge(codeVerifier);
  const expiresAt = Date.now() + 10 * 60 * 1000;

  await db.execute(`
    INSERT INTO oauth_states (state, code_verifier, mode, role, return_to, credential_id, institution, experience_years, keep_signed_in, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [state,
    codeVerifier,
    mode,
    safeRole,
    returnTo,
    typeof req.query.credentialId === 'string' ? req.query.credentialId.trim().slice(0, 100) : null,
    typeof req.query.institution === 'string' ? req.query.institution.trim().slice(0, 150) : null,
    Number.parseInt(String(req.query.experienceYears || '0'), 10) || 0,
    keepSignedIn,
    expiresAt]);

  res.cookie('nyaya_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    path: '/api/auth/google',
    maxAge: 10 * 60 * 1000,
  });

  const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
  const authUrl = oauthClient.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  return res.redirect(authUrl);
});

app.get('/api/auth/google/callback', authLimiter, enforceHttpsInProd, async (req, res) => {
  const redirectError = (returnTo, code) =>
    res.redirect(`${PUBLIC_APP_ORIGIN}${sanitizeReturnTo(returnTo)}?auth_error=${encodeURIComponent(code)}`);

  try {
    const { code, state, error: oauthErr } = req.query;
    const stateCookie = req.cookies?.nyaya_oauth_state;
    res.clearCookie('nyaya_oauth_state', { path: '/api/auth/google' });

    if (oauthErr === 'access_denied') {
      return redirectError('/', 'google_cancelled');
    }
    if (oauthErr || !code || !state || typeof state !== 'string') {
      return redirectError('/', 'google_failed');
    }

    const storedState = await db.queryOne('SELECT * FROM oauth_states WHERE state = ?', [state]);
    await db.execute('DELETE FROM oauth_states WHERE state = ?', [state]);

    if (!storedState || !stateCookie || stateCookie !== state || storedState.expires_at < Date.now()) {
      return redirectError('/', 'google_csrf_invalid');
    }

    if (!isGoogleConfigured()) {
      return redirectError(storedState.return_to, 'google_not_configured');
    }

    const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
    const { tokens } = await oauthClient.getToken({
      code: String(code),
      codeVerifier: storedState.code_verifier,
    });

    if (!tokens.id_token) {
      return redirectError(storedState.return_to, 'google_failed');
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();

    if (
      !payload ||
      !payload.sub ||
      !payload.email ||
      payload.email_verified !== true ||
      !['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss)
    ) {
      return redirectError(storedState.return_to, 'google_unverified');
    }

    const googleSub = payload.sub;
    const googleEmail = payload.email.toLowerCase();
    const googleName = (payload.name || googleEmail.split('@')[0] || 'NYAYA User').trim().slice(0, 120);

    // 1. Existing Google-linked user
    const existingBySub = await db.queryOne('SELECT * FROM users WHERE google_sub = ?', [googleSub]);
    if (existingBySub) {
      if (existingBySub.role === 'ADMIN') {
        return redirectError(storedState.return_to, 'admin_google_blocked');
      }
      if (existingBySub.is_disabled) {
        return redirectError(storedState.return_to, 'account_disabled');
      }
      const { password_hash, google_sub, ...safeUser } = existingBySub;
      await createAppSession(res, safeUser, { keepSignedIn: Boolean(storedState.keep_signed_in) });
      return res.redirect(`${PUBLIC_APP_ORIGIN}${sanitizeReturnTo(storedState.return_to)}`);
    }

    // 2. Existing email account without verified Google link -> require password confirmation first!
    const existingByEmail = await db.queryOne('SELECT * FROM users WHERE email = ?', [googleEmail]);
    if (existingByEmail) {
      if (existingByEmail.role === 'ADMIN') {
        return redirectError(storedState.return_to, 'admin_google_blocked');
      }
      if (existingByEmail.is_disabled) {
        return redirectError(storedState.return_to, 'account_disabled');
      }
      await db.execute('DELETE FROM pending_google_links WHERE expires_at < ?', [Date.now()]);
      const linkToken = crypto.randomBytes(24).toString('hex');
      await db.execute(`
        INSERT INTO pending_google_links (link_token, user_id, google_sub, google_email, expires_at)
        VALUES (?, ?, ?, ?, ?)
      `, [linkToken, existingByEmail.id, googleSub, googleEmail, Date.now() + 10 * 60 * 1000]);

      return res.redirect(
        `${PUBLIC_APP_ORIGIN}${sanitizeReturnTo(storedState.return_to)}?link_token=${encodeURIComponent(linkToken)}`
      );
    }

    // 3. First-time Google user creation (Server assigns role, never ADMIN)
    const serverRole = ['CLIENT', 'ADVOCATE', 'STUDENT_INTERN'].includes(storedState.role)
      ? storedState.role
      : 'CLIENT';
    const kycStatus = serverRole === 'CLIENT' ? 'VERIFIED' : 'PENDING';
    const userId = generateId('usr');
    const nonLoginHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);

    await db.execute(`
      INSERT INTO users (
        id, email, phone, password_hash, full_name, role, credential_id, institution,
        experience_years, kyc_status, google_sub, auth_provider, email_verified, is_demo
      )
      VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'google', 1, 0)
    `, [userId,
      googleEmail,
      nonLoginHash,
      googleName,
      serverRole,
      storedState.credential_id || null,
      storedState.institution || null,
      storedState.experience_years || 0,
      kycStatus,
      googleSub]);

    const newUser = (await db.queryOne('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?', [userId]));

    await createAppSession(res, newUser, { keepSignedIn: Boolean(storedState.keep_signed_in) });
    return res.redirect(`${PUBLIC_APP_ORIGIN}${sanitizeReturnTo(storedState.return_to)}`);
  } catch (err) {
    console.error('Google OAuth callback error:', err?.message || err);
    return redirectError('/', 'google_failed');
  }
});

app.get('/api/auth/google/pending-link/:linkToken', authLimiter, async (req, res) => {
  await db.execute('DELETE FROM pending_google_links WHERE expires_at < ?', [Date.now()]);
  const row = (await db.queryOne('SELECT google_email, expires_at FROM pending_google_links WHERE link_token = ?', [req.params.linkToken]));

  if (!row || row.expires_at < Date.now()) {
    return res.status(404).json({
      success: false,
      error: { code: 'LINK_EXPIRED', message: 'Account-linking session expired. Please try again.' },
    });
  }

  return res.json({ success: true, maskedEmail: maskEmailAddress(row.google_email) });
});

app.post('/api/auth/google/link', authLimiter, enforceHttpsInProd, async (req, res) => {
  try {
    const { linkToken, password, keepSignedIn } = req.body || {};
    if (!linkToken || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Password confirmation is required to link your Google account.' },
      });
    }

    await db.execute('DELETE FROM pending_google_links WHERE expires_at < ?', [Date.now()]);
    const pending = await db.queryOne('SELECT * FROM pending_google_links WHERE link_token = ?', [linkToken]);
    if (!pending || pending.expires_at < Date.now()) {
      return res.status(400).json({
        success: false,
        error: { code: 'LINK_EXPIRED', message: 'Linking request expired. Please start Google sign-in again.' },
      });
    }

    const existingUser = await db.queryOne('SELECT * FROM users WHERE id = ?', [pending.user_id]);
    if (!existingUser || existingUser.role === 'ADMIN' || existingUser.is_disabled || !bcrypt.compareSync(password, existingUser.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect password for the existing account.' },
      });
    }

    await db.withTransaction(async () => {
      await db.execute("UPDATE users SET google_sub = ?, auth_provider = 'linked', email_verified = 1 WHERE id = ?", [pending.google_sub,
        existingUser.id]);
      await db.execute('DELETE FROM pending_google_links WHERE link_token = ?', [linkToken]);
    });

    const updatedUser = (await db.queryOne('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?', [existingUser.id]));

    const { token, session } = await createAppSession(res, updatedUser, { keepSignedIn: Boolean(keepSignedIn) });
    return res.json({ success: true, token, user: updatedUser, session });
  } catch (err) {
    console.error('Google account link error:', err?.message || err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unable to link Google account.' },
    });
  }
});

// ==========================================
// 2. CASE MANAGEMENT, PROPOSALS & ESCROW
// ==========================================

app.get('/api/cases', authenticate, async (req, res) => {
  try {
    const { role, id: userId } = req.user;
    let rows = [];

    if (role === 'CLIENT') {
      rows = await db.queryAll('SELECT * FROM cases WHERE client_id = ? ORDER BY created_at DESC', [userId]);
    } else if (role === 'ADVOCATE') {
      const candidateRows = (await db.queryAll(`
          SELECT DISTINCT c.* FROM cases c
          LEFT JOIN quotations q ON c.id = q.case_id
          WHERE (c.status = 'OPEN_FOR_QUOTES' AND c.is_moderated_hidden = 0) OR q.counsel_id = ?
          ORDER BY c.created_at DESC
        `, [userId]));
      const myQuotedRows = await db.queryAll('SELECT case_id FROM quotations WHERE counsel_id = ?', [userId]);
      const myQuotedSet = new Set(myQuotedRows.map((r) => r.case_id));
      rows = candidateRows.filter((c) => {
        if (myQuotedSet.has(c.id)) return true;
        if (c.visibility !== 'SELECTED') return true;
        const targets = JSON.parse(c.target_advocate_ids || '[]');
        return Array.isArray(targets) && targets.includes(userId);
      });
    } else if (role === 'STUDENT_INTERN') {
      rows = (await db.queryAll(`
          SELECT DISTINCT c.* FROM cases c
          LEFT JOIN quotations q ON c.id = q.case_id
          WHERE (c.status = 'OPEN_FOR_QUOTES' AND c.is_moderated_hidden = 0 AND c.research_eligible = 1 AND c.visibility = 'ALL_ELIGIBLE')
             OR q.counsel_id = ?
          ORDER BY c.created_at DESC
        `, [userId]));
    } else if (role === 'ADMIN') {
      rows = await db.queryAll('SELECT * FROM cases ORDER BY created_at DESC');
    }

    return res.json({ success: true, cases: await hydrateCases(rows, req.user) });
  } catch (err) {
    console.error('Fetch cases error:', err?.message || err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to fetch cases.' } });
  }
});

const createCaseSchema = z.object({
  title: z.string().min(5, 'Case title must be at least 5 characters').max(250),
  clientCity: z.string().min(2, 'Jurisdiction / city is required').max(100),
  domain: z.string().min(2, 'Legal category is required'),
  narrative: z.string().min(20, 'Please describe the facts in at least 20 characters').optional(),
  fullNarrative: z.string().min(20).optional(),
  summary: z.string().min(20).optional(),
  incidentDate: z.string().optional(),
  urgency: z.enum(['STANDARD', 'TIME_SENSITIVE', 'URGENT']).optional(),
  piiRedacted: z.boolean().optional(),
  visibility: z.enum(['ALL_ELIGIBLE', 'SELECTED']).optional(),
  targetAdvocateIds: z.array(z.string()).optional(),
  researchEligible: z.boolean().optional(),
  consentAccepted: z.boolean().refine((val) => val === true, {
    message: 'You must acknowledge what case details become visible before publishing.',
  }),
  documentIds: z.array(z.string()).optional(),
});

app.post('/api/cases', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const parsed = createCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Invalid case data' },
      });
    }

    const {
      title,
      clientCity,
      domain,
      narrative,
      fullNarrative,
      summary: summaryInput,
      incidentDate,
      urgency = 'STANDARD',
      piiRedacted = true,
      visibility = 'ALL_ELIGIBLE',
      targetAdvocateIds = [],
      researchEligible = true,
      documentIds = [],
    } = parsed.data;

    const rawNarrative = (narrative || fullNarrative || summaryInput || '').trim();
    if (rawNarrative.length < 20) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Please describe the facts in at least 20 characters.' },
      });
    }

    const storedTitle = piiRedacted ? maskPiiText(title.trim()) : title.trim();
    const storedNarrative = piiRedacted ? maskPiiText(rawNarrative) : rawNarrative;
    const caseId = generateId('case');
    const summary = storedNarrative.slice(0, 240) + (storedNarrative.length > 240 ? '...' : '');

    const citations = domain.includes('Criminal')
      ? ['BNS Section 316 (IPC 406)', 'BNS Section 318 (IPC 420)', 'BNSS Section 35(3) (CrPC 41A)']
      : domain.includes('138') || domain.includes('Cheque')
      ? ['NI Act Sections 138 & 142', 'Limitation: 30d Notice / 15d Pay / 1m Filing']
      : domain.includes('RERA')
      ? ['RERA Section 18', 'Transfer of Property Act Section 106']
      : ['Indian Contract Act Sections 27, 74 & 124', 'Consumer Protection Act Section 69'];

    await db.withTransaction(async (tx) => {
      await tx.execute(`
        INSERT INTO cases (
          id, client_id, title, client_city, domain, summary, full_narrative,
          statutory_citations, complexity, incident_date, urgency, pii_redacted,
          consent_accepted, visibility, target_advocate_ids, research_eligible, is_demo, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0, 'OPEN_FOR_QUOTES')
      `, [caseId,
        req.user.id,
        storedTitle,
        clientCity.trim(),
        domain,
        summary,
        storedNarrative,
        JSON.stringify(citations),
        urgency === 'URGENT' ? 3 : 2,
        incidentDate || null,
        urgency,
        piiRedacted ? 1 : 0,
        visibility,
        JSON.stringify(visibility === 'SELECTED' ? targetAdvocateIds : []),
        researchEligible ? 1 : 0]);

      if (documentIds.length > 0) {
        for (const docId of documentIds) {
          await tx.execute('UPDATE case_documents SET case_id = ?, is_shared = 1 WHERE id = ? AND user_id = ?', [
            caseId,
            docId,
            req.user.id,
          ]);
        }
      }
    });

    const createdRow = await db.queryOne('SELECT * FROM cases WHERE id = ?', [caseId]);
    return res.status(201).json({ success: true, case: (await hydrateCases([createdRow], req.user))[0] });
  } catch (err) {
    console.error('Create case error:', err?.message || err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to publish case.' } });
  }
});

// Delete unassigned draft/open case (Owner or Admin)
app.delete('/api/cases/:id', authenticate, requireRole('CLIENT', 'ADMIN'), async (req, res) => {
  try {
    const targetCase = await db.queryOne('SELECT * FROM cases WHERE id = ?', [req.params.id]);
    if (!targetCase) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
    }
    if (req.user.role !== 'ADMIN' && targetCase.client_id !== req.user.id) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'You cannot delete another user’s case.' } });
    }
    if (targetCase.status !== 'OPEN_FOR_QUOTES') {
      return res.status(409).json({
        success: false,
        error: { code: 'CASE_LOCKED', message: 'Assigned or completed matters with escrow records cannot be deleted.' },
      });
    }

    await db.execute('DELETE FROM cases WHERE id = ?', [req.params.id]);
    if (req.user.role === 'ADMIN') {
      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: 'CASE_DELETED',
        targetType: 'CASE',
        targetId: req.params.id,
        reason: 'Deleted open case from workspace',
      });
    }

    return res.json({ success: true, deletedId: req.params.id });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Owner-only document listing
app.get('/api/documents', authenticate, async (req, res) => {
  try {
    const rows = (await db.queryAll(`
        SELECT d.id, d.case_id, d.name, d.size, d.mime_type, d.extracted_text, d.word_count,
               d.risk_score, d.preview_snippet, d.is_shared, d.created_at, c.title as case_title
        FROM case_documents d
        LEFT JOIN cases c ON d.case_id = c.id
        WHERE d.user_id = ?
        ORDER BY d.created_at DESC
      `, [req.user.id]));
    return res.json({
      success: true,
      documents: rows.map((d) => ({
        id: d.id,
        caseId: d.case_id,
        caseTitle: d.case_title || 'Private draft',
        name: d.name,
        size: d.size,
        type: d.mime_type,
        extractedText: d.extracted_text,
        wordCount: d.word_count,
        riskScore: d.risk_score,
        previewSnippet: d.preview_snippet,
        isShared: Boolean(d.is_shared),
        createdAt: d.created_at,
      })),
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to fetch documents.' } });
  }
});

// Owner-only document rename or case association
app.patch('/api/documents/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.queryOne('SELECT * FROM case_documents WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!doc) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }
    const { name, caseId } = req.body || {};
    let nextName = doc.name;
    let nextCaseId = doc.case_id;

    if (typeof name === 'string' && name.trim().length >= 1) {
      nextName = name.trim().slice(0, 180);
    }
    if (caseId !== undefined) {
      if (caseId === null || caseId === '') {
        nextCaseId = null;
      } else {
        const ownedCase = await db.queryOne('SELECT id FROM cases WHERE id = ? AND client_id = ?', [caseId, req.user.id]);
        if (!ownedCase) {
          return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
        }
        nextCaseId = ownedCase.id;
      }
    }

    await db.execute('UPDATE case_documents SET name = ?, case_id = ? WHERE id = ? AND user_id = ?', [nextName,
      nextCaseId,
      doc.id,
      req.user.id]);
    return res.json({ success: true, id: doc.id, name: nextName, caseId: nextCaseId });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to update document.' } });
  }
});

function signDocumentUrlToken(docId, userId, expiresAt) {
  return crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${docId}:${userId}:${expiresAt}`)
    .digest('hex');
}

async function isAuthorizedForDocument(doc, userId) {
  if (!doc || !userId) return false;
  if (doc.user_id === userId) return true;
  if (doc.case_id && doc.is_shared) {
    const parentCase = await db.queryOne('SELECT accepted_quote_id FROM cases WHERE id = ?', [doc.case_id]);
    if (parentCase?.accepted_quote_id) {
      const q = await db.queryOne('SELECT counsel_id FROM quotations WHERE id = ?', [parentCase.accepted_quote_id]);
      if (q?.counsel_id === userId) return true;
    }
  }
  return false;
}

// Issue short-lived (5-minute) signed download URL for an authorized user
app.post('/api/documents/:id/signed-url', authenticate, async (req, res) => {
  try {
    const doc = await db.queryOne('SELECT * FROM case_documents WHERE id = ?', [req.params.id]);
    if (!doc || !(await isAuthorizedForDocument(doc, req.user.id))) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }
    const expiresAt = Date.now() + 5 * 60 * 1000;
    const sig = signDocumentUrlToken(doc.id, req.user.id, expiresAt);
    return res.json({
      success: true,
      url: `/api/documents/${encodeURIComponent(doc.id)}/download?exp=${expiresAt}&uid=${encodeURIComponent(req.user.id)}&sig=${sig}`,
      expiresAt,
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to issue signed URL.' } });
  }
});

// Authorized document download (supports either authenticated session or short-lived HMAC-signed URL)
app.get('/api/documents/:id/download', async (req, res, next) => {
  const { exp, uid, sig } = req.query || {};
  if (exp && uid && sig) {
    const expNum = Number(exp);
    if (!Number.isFinite(expNum) || Date.now() > expNum) {
      return res.status(403).json({ success: false, error: { code: 'LINK_EXPIRED', message: 'Signed document link has expired.' } });
    }
    const expected = signDocumentUrlToken(req.params.id, String(uid), expNum);
    const sigBuf = Buffer.from(String(sig));
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(403).json({ success: false, error: { code: 'INVALID_SIGNATURE', message: 'Invalid document signature.' } });
    }
    req.signedActorId = String(uid);
    return next();
  }
  return authenticate(req, res, next);
}, async (req, res) => {
  try {
    const actorId = req.signedActorId || req.user?.id;
    const doc = await db.queryOne('SELECT * FROM case_documents WHERE id = ?', [req.params.id]);
    if (!doc || !(await isAuthorizedForDocument(doc, actorId))) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    if (doc.blob_url && process.env.BLOB_READ_WRITE_TOKEN) {
      const result = await blobGet(doc.blob_url, { access: 'private' });
      if (result && result.statusCode === 200 && result.stream) {
        res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.name)}"`);
        const reader = result.stream.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
        return res.end();
      }
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.name)}.txt"`);
    return res.send(doc.extracted_text || '');
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to download document.' } });
  }
});

// Delete owner-only document (Privacy control + private object storage cleanup)
app.delete('/api/documents/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.queryOne('SELECT * FROM case_documents WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!doc) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }
    if (doc.case_id) {
      const parentCase = await db.queryOne('SELECT status FROM cases WHERE id = ?', [doc.case_id]);
      if (parentCase && parentCase.status !== 'OPEN_FOR_QUOTES') {
        return res.status(409).json({
          success: false,
          error: { code: 'DOC_LOCKED', message: 'Cannot remove evidence attached to an active or completed consultation.' },
        });
      }
    }

    if (doc.blob_url && process.env.BLOB_READ_WRITE_TOKEN) {
      await blobDel(doc.blob_url).catch(() => {});
    }
    await db.execute('DELETE FROM case_documents WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    return res.json({ success: true, deletedId: req.params.id });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to remove document.' } });
  }
});

// Personal Profile (Self-only read & edit; allowlisted fields)
app.get('/api/profile/me', authenticate, async (req, res) => {
  const row = (await db.queryOne(
      `SELECT id, email, phone, full_name, role, credential_id, institution, experience_years,
              kyc_status, rejection_reason, city, jurisdiction, bio, practice_areas, languages,
              consultation_types, consultation_fee, availability, service_scope, exclusions, is_public_listed
       FROM users WHERE id = ?`
    , [req.user.id]));
  if (!row) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Profile not found.' } });
  }
  return res.json({
    success: true,
    profile: {
      ...row,
      practiceAreas: JSON.parse(row.practice_areas || '[]'),
      languages: JSON.parse(row.languages || '["English","Hindi"]'),
      consultationTypes: JSON.parse(row.consultation_types || '["Video","Phone"]'),
      serviceScope: JSON.parse(row.service_scope || '[]'),
      exclusions: JSON.parse(row.exclusions || '[]'),
      isPublicListed: Boolean(row.is_public_listed),
    },
  });
});

app.patch('/api/profile/me', authenticate, async (req, res) => {
  try {
    const body = req.body || {};
    const fullName = typeof body.fullName === 'string' && body.fullName.trim().length >= 2 ? body.fullName.trim().slice(0, 120) : req.user.full_name;
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 25) : req.user.phone;
    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : null;

    if (req.user.role === 'ADVOCATE') {
      const jurisdiction = typeof body.jurisdiction === 'string' ? body.jurisdiction.trim().slice(0, 150) : null;
      const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 800) : null;
      const practiceAreas = Array.isArray(body.practiceAreas) ? JSON.stringify(body.practiceAreas.slice(0, 8)) : undefined;
      const languages = Array.isArray(body.languages) ? JSON.stringify(body.languages.slice(0, 8)) : undefined;
      const consultationTypes = Array.isArray(body.consultationTypes) ? JSON.stringify(body.consultationTypes.slice(0, 4)) : undefined;
      const consultationFee = typeof body.consultationFee === 'number' && body.consultationFee >= 0 && body.consultationFee <= 100000 ? Math.round(body.consultationFee) : undefined;
      const availability = typeof body.availability === 'string' ? body.availability.trim().slice(0, 60) : undefined;
      const serviceScope = Array.isArray(body.serviceScope) ? JSON.stringify(body.serviceScope.slice(0, 8)) : undefined;
      const exclusions = Array.isArray(body.exclusions) ? JSON.stringify(body.exclusions.slice(0, 8)) : undefined;
      const isPublicListed = typeof body.isPublicListed === 'boolean' && req.user.kyc_status === 'VERIFIED' ? (body.isPublicListed ? 1 : 0) : undefined;

      await db.execute(`
        UPDATE users SET
          full_name = ?, phone = ?, city = COALESCE(?, city),
          jurisdiction = COALESCE(?, jurisdiction), bio = COALESCE(?, bio),
          practice_areas = COALESCE(?, practice_areas), languages = COALESCE(?, languages),
          consultation_types = COALESCE(?, consultation_types), consultation_fee = COALESCE(?, consultation_fee),
          availability = COALESCE(?, availability), service_scope = COALESCE(?, service_scope),
          exclusions = COALESCE(?, exclusions), is_public_listed = COALESCE(?, is_public_listed)
        WHERE id = ?
      `, [fullName, phone, city, jurisdiction, bio, practiceAreas, languages,
        consultationTypes, consultationFee, availability, serviceScope, exclusions, isPublicListed, req.user.id]);
    } else {
      // Clients, Students, and Admins cannot publicly list their profile
      await db.execute('UPDATE users SET full_name = ?, phone = ?, city = COALESCE(?, city), is_public_listed = 0 WHERE id = ?', [fullName, phone, city, req.user.id]);
    }

    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to update profile.' } });
  }
});

// Approved Public Advocate Directory (Strictly allowlisted public fields only; no email/phone/rating)
app.get('/api/advocates', authenticate, async (_req, res) => {
  try {
    const rows = (await db.queryAll(`
        SELECT id, full_name, credential_id, institution, experience_years, city, jurisdiction,
               bio, practice_areas, languages, consultation_types, consultation_fee, availability,
               service_scope, exclusions
        FROM users
        WHERE role = 'ADVOCATE' AND kyc_status = 'VERIFIED' AND is_disabled = 0 AND is_public_listed = 1
        ORDER BY experience_years DESC
      `));
    return res.json({
      success: true,
      advocates: rows.map((r) => ({
        id: r.id,
        name: r.full_name,
        enrollmentId: r.credential_id || 'Bar Enrolled',
        barCouncil: r.institution || 'State Bar Council',
        verified: true,
        practiceAreas: JSON.parse(r.practice_areas || '[]'),
        city: r.city || 'India',
        jurisdiction: r.jurisdiction || r.city || 'India',
        languages: JSON.parse(r.languages || '["English","Hindi"]'),
        experienceYears: r.experience_years || 0,
        bio: r.bio || '',
        consultationTypes: JSON.parse(r.consultation_types || '["Video","Phone"]'),
        consultationFeeInr: r.consultation_fee || 1500,
        consultationDurationMin: 30,
        responseTime: 'Usually responds within 1 business day',
        availability: r.availability || 'Available this week',
        serviceScope: JSON.parse(r.service_scope || '[]'),
        exclusions: JSON.parse(r.exclusions || '[]'),
      })),
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to load advocate directory.' } });
  }
});

// Scoped Consultations (Client owner or assigned Advocate only)
app.get('/api/consultations', authenticate, async (req, res) => {
  try {
    let rows = [];
    if (req.user.role === 'CLIENT') {
      rows = await db.queryAll('SELECT * FROM consultations WHERE client_id = ? ORDER BY created_at DESC', [req.user.id]);
    } else if (req.user.role === 'ADVOCATE') {
      rows = await db.queryAll('SELECT * FROM consultations WHERE advocate_id = ? ORDER BY created_at DESC', [req.user.id]);
    }
    return res.json({
      success: true,
      consultations: rows.map((r) => ({
        id: r.id,
        caseId: r.case_id,
        caseTitle: r.case_title,
        advocateId: r.advocate_id,
        advocateName: r.advocate_name,
        dateIso: r.date_iso,
        localTime: r.local_time,
        durationMin: r.duration_min,
        type: r.type,
        status: r.status,
        sharedDocIds: JSON.parse(r.shared_doc_ids || '[]'),
        agenda: JSON.parse(r.agenda || '[]'),
      })),
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to load consultations.' } });
  }
});

async function createNotification(userId, category, title, detail) {
  if (!userId) return;
  try {
    await db.execute(`
      INSERT INTO notifications (id, user_id, category, title, detail, read, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `, [generateId('ntf'), userId, category, String(title).slice(0, 160), String(detail).slice(0, 400), Date.now()]);
  } catch {
    // non-fatal
  }
}

const VALID_DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const CONSULTATION_TRANSITIONS = {
  SCHEDULED: new Set(['CONFIRMED', 'RESCHEDULED', 'CANCELLED']),
  RESCHEDULED: new Set(['CONFIRMED', 'RESCHEDULED', 'CANCELLED']),
  CONFIRMED: new Set(['COMPLETED', 'RESCHEDULED', 'CANCELLED']),
  COMPLETED: new Set([]),
  CANCELLED: new Set([]),
};

app.post('/api/consultations', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const { advocateId, caseId, caseTitle, dateIso, localTime, type } = req.body || {};
    const adv = (await db.queryOne("SELECT id, full_name FROM users WHERE id = ? AND role = 'ADVOCATE' AND kyc_status = 'VERIFIED' AND is_disabled = 0", [advocateId]));
    if (!adv) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Verified advocate not found.' } });
    }

    let verifiedCaseId = null;
    let resolvedCaseTitle =
      typeof caseTitle === 'string' && caseTitle.trim()
        ? caseTitle.trim().slice(0, 200)
        : 'Consultation request';

    if (caseId) {
      const ownedCase = await db.queryOne('SELECT id, client_id, title FROM cases WHERE id = ?', [String(caseId)]);
      if (!ownedCase || ownedCase.client_id !== req.user.id) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You can only attach your own case to a consultation.' },
        });
      }
      verifiedCaseId = ownedCase.id;
      resolvedCaseTitle = ownedCase.title || resolvedCaseTitle;
    }

    const chosenDate =
      typeof dateIso === 'string' && dateIso.trim()
        ? dateIso.trim()
        : new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    if (!VALID_DATE_ISO.test(chosenDate)) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Date must be in YYYY-MM-DD format.' },
      });
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (chosenDate < todayIso) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Consultation date cannot be in the past.' },
      });
    }

    const chosenTime =
      typeof localTime === 'string' && localTime.trim() ? localTime.trim().slice(0, 40) : '11:00 IST';
    const chosenType = type === 'Phone' ? 'Phone' : type === 'Video' ? 'Video' : null;
    if (type !== undefined && !chosenType) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Consultation type must be Video or Phone.' },
      });
    }

    const conflict = (await db.queryOne(
        "SELECT id FROM consultations WHERE advocate_id = ? AND date_iso = ? AND local_time = ? AND status IN ('SCHEDULED', 'CONFIRMED', 'RESCHEDULED')"
      , [adv.id, chosenDate, chosenTime]));
    if (conflict) {
      return res.status(409).json({
        success: false,
        error: { code: 'SLOT_CONFLICT', message: 'The advocate already has a consultation at that date and time.' },
      });
    }

    const id = generateId('con');
    await db.execute(`
      INSERT INTO consultations (id, case_id, case_title, client_id, advocate_id, advocate_name, date_iso, local_time, type, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')
    `, [id,
      verifiedCaseId,
      resolvedCaseTitle,
      req.user.id,
      adv.id,
      adv.full_name,
      chosenDate,
      chosenTime,
      chosenType || 'Video']);

    await createNotification(
      adv.id,
      'consultation',
      'New consultation request',
      `${req.user.full_name} requested a ${chosenType || 'Video'} consultation on ${chosenDate} (${chosenTime}).`
    );
    await createNotification(
      req.user.id,
      'consultation',
      `Consultation requested with ${adv.full_name}`,
      `Scheduled for ${chosenDate} (${chosenTime}) — awaiting advocate confirmation.`
    );

    return res.status(201).json({ success: true, id });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to schedule consultation.' } });
  }
});

app.patch('/api/consultations/:id', authenticate, async (req, res) => {
  try {
    const row = await db.queryOne('SELECT * FROM consultations WHERE id = ?', [req.params.id]);
    if (!row || (row.client_id !== req.user.id && row.advocate_id !== req.user.id)) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Consultation not found.' } });
    }
    const { status, dateIso, localTime } = req.body || {};
    const nextStatus = typeof status === 'string' ? status : row.status;

    if (nextStatus !== row.status) {
      const allowedNext = CONSULTATION_TRANSITIONS[row.status] || new Set();
      if (!allowedNext.has(nextStatus)) {
        return res.status(409).json({
          success: false,
          error: { code: 'INVALID_TRANSITION', message: `Cannot transition consultation from ${row.status} to ${nextStatus}.` },
        });
      }
      if (nextStatus === 'CONFIRMED' && req.user.id !== row.advocate_id) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Only the assigned advocate can confirm a consultation.' },
        });
      }
    }

    const nextDate = typeof dateIso === 'string' && dateIso.trim() ? dateIso.trim() : row.date_iso;
    const nextTime = typeof localTime === 'string' && localTime.trim() ? localTime.trim().slice(0, 40) : row.local_time;
    if (!VALID_DATE_ISO.test(nextDate)) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Date must be in YYYY-MM-DD format.' },
      });
    }
    if (nextStatus === 'RESCHEDULED') {
      const todayIso = new Date().toISOString().slice(0, 10);
      if (nextDate < todayIso) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Rescheduled date cannot be in the past.' },
        });
      }
      const conflict = (await db.queryOne(
          "SELECT id FROM consultations WHERE id != ? AND advocate_id = ? AND date_iso = ? AND local_time = ? AND status IN ('SCHEDULED', 'CONFIRMED', 'RESCHEDULED')"
        , [row.id, row.advocate_id, nextDate, nextTime]));
      if (conflict) {
        return res.status(409).json({
          success: false,
          error: { code: 'SLOT_CONFLICT', message: 'That date and time slot is already booked.' },
        });
      }
    }

    await db.execute('UPDATE consultations SET status = ?, date_iso = ?, local_time = ? WHERE id = ?', [nextStatus,
      nextDate,
      nextTime,
      row.id]);

    const otherPartyId = req.user.id === row.client_id ? row.advocate_id : row.client_id;
    if (nextStatus !== row.status) {
      await createNotification(
        otherPartyId,
        'consultation',
        `Consultation ${nextStatus.toLowerCase()}`,
        `${row.case_title}: ${req.user.full_name} updated status to ${nextStatus} (${nextDate} ${nextTime}).`
      );
    }

    return res.json({ success: true, status: nextStatus, dateIso: nextDate, localTime: nextTime });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to update consultation.' } });
  }
});

// Scoped Notifications (Self-only)
app.get('/api/notifications', authenticate, async (req, res) => {
  const rows = (await db.queryAll('SELECT id, category, title, detail, read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [req.user.id]));
  return res.json({
    success: true,
    notifications: rows.map((n) => ({ ...n, read: Boolean(n.read) })),
  });
});

app.patch('/api/notifications/:id/read', authenticate, async (req, res) => {
  await db.execute('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  return res.json({ success: true });
});

const STUDENT_DISALLOWED_TERMS = [
  'legal representation',
  'court appearance',
  'appear in court',
  'vakalatnama',
  'file petition',
  'draft notice reply',
  'legal notice reply drafting',
  'formal legal advice',
  'drafting plaint',
  'defend you in court',
  'quash fir',
];

const submitQuoteSchema = z.object({
  proposedFee: z.number().int().min(0).max(500000),
  turnaroundDays: z.number().int().min(1).max(90),
  scopeOfWork: z.string().min(10, 'Scope of work must be at least 10 characters').max(400),
  exclusions: z.string().max(400).optional(),
  coverNote: z.string().min(10, 'Cover note must be at least 10 characters').max(1500),
});

app.post('/api/cases/:id/quotes', authenticate, requireRole('ADVOCATE', 'STUDENT_INTERN'), async (req, res) => {
  try {
    if (req.user.kyc_status !== 'VERIFIED') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'KYC_PENDING',
          message:
            req.user.kyc_status === 'REJECTED'
              ? `KYC Rejected: ${req.user.rejection_reason || 'Please contact support.'}`
              : 'Your Bar Council / University KYC verification is still pending Admin approval.',
        },
      });
    }

    const parsed = submitQuoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Invalid proposal parameters' },
      });
    }

    const { proposedFee, turnaroundDays, scopeOfWork, exclusions, coverNote } = parsed.data;
    const caseId = req.params.id;

    if (req.user.role === 'STUDENT_INTERN') {
      if (proposedFee > 999) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'STUDENT_SCOPE_EXCEEDED',
            message: 'Student intern research memos are capped at INR 999.',
          },
        });
      }

      const combinedText = `${scopeOfWork} ${coverNote}`.toLowerCase();
      const matchedDisallowed = STUDENT_DISALLOWED_TERMS.find((term) => combinedText.includes(term));
      if (matchedDisallowed) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'STUDENT_ROLE_BOUNDARY',
            message: `Students may only submit supervised academic research memos (cannot offer "${matchedDisallowed}"). Only Bar Council Advocates may provide legal advice, formal drafting, or representation.`,
          },
        });
      }
    }

    const targetCase = await db.queryOne('SELECT * FROM cases WHERE id = ?', [caseId]);
    if (!targetCase) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
    }
    if (targetCase.is_moderated_hidden) {
      return res.status(403).json({
        success: false,
        error: { code: 'CASE_MODERATED', message: 'This case is currently hidden by moderation and cannot receive proposals.' },
      });
    }
    if (targetCase.status !== 'OPEN_FOR_QUOTES' || targetCase.accepted_quote_id || targetCase.assigned_advocate_id) {
      return res.status(409).json({
        success: false,
        error: { code: 'CASE_ALREADY_ASSIGNED', message: 'This case has already been assigned to counsel and is closed for new proposals.' },
      });
    }

    let targetAdvocateIds = [];
    try {
      targetAdvocateIds = JSON.parse(targetCase.target_advocate_ids || '[]');
    } catch {}

    if (targetCase.visibility === 'SELECTED') {
      if (req.user.role !== 'ADVOCATE' || !targetAdvocateIds.includes(req.user.id)) {
        return res.status(403).json({
          success: false,
          error: { code: 'NOT_TARGETED', message: 'This private case was shared only with client-selected advocates.' },
        });
      }
    }

    if (req.user.role === 'STUDENT_INTERN' && !targetCase.research_eligible) {
      return res.status(403).json({
        success: false,
        error: { code: 'RESEARCH_NOT_ELIGIBLE', message: 'The client has not enabled student research memos for this case.' },
      });
    }

    const existingQuote = (await db.queryOne('SELECT id FROM quotations WHERE case_id = ? AND counsel_id = ?', [caseId, req.user.id]));
    if (existingQuote) {
      return res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE_QUOTE', message: 'You have already submitted a proposal for this case.' },
      });
    }

    const quoteId = generateId('q');
    const barOrCollege = req.user.institution
      ? `${req.user.institution}${req.user.credential_id ? ` (${req.user.credential_id})` : ''}`
      : req.user.role === 'STUDENT_INTERN'
        ? 'Law Student Intern'
        : 'Enrolled Advocate';

    const defaultExclusions =
      req.user.role === 'STUDENT_INTERN'
        ? 'No formal legal advice, pleading/notice drafting for filing, or court representation. Supervised academic research memo only.'
        : 'Court vakalatnama/appearances, stamp duty, and statutory filing fees excluded unless agreed separately.';

    await db.execute(`
      INSERT INTO quotations (id, case_id, counsel_id, counsel_name, counsel_type, bar_or_college, experience_years, proposed_fee, turnaround_days, scope_of_work, exclusions, cover_note, status, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `, [quoteId,
      caseId,
      req.user.id,
      req.user.full_name,
      req.user.role,
      barOrCollege,
      req.user.experience_years || 0,
      proposedFee,
      turnaroundDays,
      scopeOfWork.trim(),
      (exclusions || defaultExclusions).trim(),
      coverNote.trim(),
      req.user.is_demo ? 1 : 0]);

    const createdQuote = await db.queryOne('SELECT * FROM quotations WHERE id = ?', [quoteId]);
    await createNotification(
      targetCase.client_id,
      'proposal',
      `New proposal on "${targetCase.title}"`,
      `${req.user.full_name} (${req.user.role === 'STUDENT_INTERN' ? 'Student Research Memo' : 'Advocate'}) submitted a proposal for INR ${proposedFee}.`
    );
    return res.status(201).json({ success: true, quote: createdQuote });
  } catch (err) {
    console.error('Submit quote error:', err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Client toggles shortlist state on a proposal
app.patch('/api/quotes/:id/shortlist', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const quote = await db.queryOne('SELECT id, case_id, is_shortlisted FROM quotations WHERE id = ?', [req.params.id]);
    if (!quote) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Proposal not found.' } });
    }
    const targetCase = await db.queryOne('SELECT id, client_id FROM cases WHERE id = ?', [quote.case_id]);
    if (!targetCase || targetCase.client_id !== req.user.id) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'You do not own this case.' } });
    }
    const nextVal = typeof req.body?.shortlisted === 'boolean'
      ? (req.body.shortlisted ? 1 : 0)
      : (quote.is_shortlisted ? 0 : 1);
    await db.execute('UPDATE quotations SET is_shortlisted = ? WHERE id = ?', [nextVal, quote.id]);
    return res.json({ success: true, isShortlisted: Boolean(nextVal) });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to update shortlist state.' } });
  }
});

// Client sends a clarifying question on a proposal
app.post('/api/quotes/:id/question', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const question = String(req.body?.question || '').trim();
    if (!question || question.length > 500) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Question must be between 1 and 500 characters.' } });
    }
    const quote = await db.queryOne('SELECT id, case_id, counsel_id FROM quotations WHERE id = ?', [req.params.id]);
    if (!quote) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Proposal not found.' } });
    }
    const targetCase = await db.queryOne('SELECT id, client_id, title FROM cases WHERE id = ?', [quote.case_id]);
    if (!targetCase || targetCase.client_id !== req.user.id) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'You do not own this case.' } });
    }
    await createNotification(
      quote.counsel_id,
      'proposal',
      `Client question on "${targetCase.title}"`,
      question
    );
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to send clarifying question.' } });
  }
});

// Client accepts proposal -> Atomic Transaction Locks Case + Logs Demo Escrow + Unlocks Consultation Room
app.post('/api/quotes/:id/accept', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const quoteId = req.params.id;

    const result = await db.withTransaction(async (tx) => {
      const runner = tx || db;
      const quote = await runner.queryOne('SELECT * FROM quotations WHERE id = ?', [quoteId]);
      if (!quote) {
        throw { status: 404, code: 'NOT_FOUND', message: 'Proposal not found.' };
      }

      const targetCase = await runner.queryOne('SELECT * FROM cases WHERE id = ?', [quote.case_id]);
      if (!targetCase || targetCase.client_id !== req.user.id) {
        throw { status: 403, code: 'FORBIDDEN', message: 'You do not own this case.' };
      }

      if (targetCase.status !== 'OPEN_FOR_QUOTES') {
        throw { status: 409, code: 'CASE_ALREADY_ASSIGNED', message: 'Case already assigned.' };
      }

      await runner.execute("UPDATE quotations SET status = 'ACCEPTED' WHERE id = ?", [quoteId]);
      await runner.execute("UPDATE quotations SET status = 'REJECTED' WHERE case_id = ? AND id != ?", [targetCase.id, quoteId]);
      await runner.execute("UPDATE cases SET status = 'COUNSEL_ASSIGNED', accepted_quote_id = ? WHERE id = ?", [quoteId, targetCase.id]);

      const counselPayout = quote.proposed_fee;
      const platformFee = quote.proposed_fee === 0 ? 0 : 99; // Flat platform technology & escrow facilitation fee (BCI Rule 36 compliant; waived for pro-bono)
      const totalAmount = counselPayout + platformFee;
      let escrowId = null;

      if (ENABLE_DEMO_PAYMENTS) {
        escrowId = generateId('esc');
        await runner.execute(`
          INSERT INTO escrow_transactions (id, case_id, quotation_id, client_id, counsel_id, amount, platform_fee, counsel_payout, status, is_demo, note)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'HELD_IN_ESCROW', 1, 'Demo Escrow Simulation — flat platform tech fee under BCI Rule 36 compliance; 100% professional fee allocated to counsel')
        `, [escrowId, targetCase.id, quoteId, req.user.id, quote.counsel_id, totalAmount, platformFee, counselPayout]);
      }

      await createNotification(
        quote.counsel_id,
        'proposal',
        `Proposal accepted on "${targetCase.title}"`,
        `${req.user.full_name} selected your proposal. Private consultation workspace is now open.`
      );
      await createNotification(
        req.user.id,
        'case',
        `Selected ${quote.counsel_name} for "${targetCase.title}"`,
        ENABLE_DEMO_PAYMENTS
          ? 'Proposal selected (demo ledger recorded; no live payment processed).'
          : 'Proposal selected. Payments are currently disabled; arrange fee terms directly with your counsel.'
      );

      return { escrowId, caseId: targetCase.id };
    });

    const updatedCase = await db.queryOne('SELECT * FROM cases WHERE id = ?', [result.caseId]);
    const hydratedCases = await hydrateCases([updatedCase], req.user);

    return res.json({
      success: true,
      message: ENABLE_DEMO_PAYMENTS
        ? 'Proposal selected and demo escrow recorded. Consultation room unlocked.'
        : 'Proposal selected. Consultation room unlocked (online payments disabled in this environment).',
      escrowId: result.escrowId,
      paymentsEnabled: ENABLE_DEMO_PAYMENTS,
      case: hydratedCases[0],
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, error: { code: err.code, message: err.message } });
    }
    console.error('Accept quote error:', err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// ==========================================
// 3. CONSULTATION ROOM (STRICTLY AUTHORIZED PROTOTYPE)
// ==========================================

async function authorizeConsultationRoom(user, caseId) {
  const targetCase = await db.queryOne('SELECT * FROM cases WHERE id = ?', [caseId]);
  if (!targetCase) {
    return { allowed: false, status: 404, code: 'NOT_FOUND', message: 'Case not found.' };
  }

  if (targetCase.status === 'OPEN_FOR_QUOTES' || !targetCase.accepted_quote_id) {
    return {
      allowed: false,
      status: 403,
      code: 'ROOM_LOCKED',
      message: 'Consultation room unlocks only after the client selects a proposal.',
    };
  }

  const acceptedQuote = await db.queryOne('SELECT * FROM quotations WHERE id = ?', [targetCase.accepted_quote_id]);
  const hasExceptionalGrant = user.role === 'ADMIN' && await hasActiveAdminGrant(user.id, 'CASE', caseId);
  const isParticipant =
    targetCase.client_id === user.id ||
    (acceptedQuote && acceptedQuote.counsel_id === user.id) ||
    hasExceptionalGrant;

  if (!isParticipant) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message:
        user.role === 'ADMIN'
          ? 'Private consultation rooms are hidden from routine Admin access. Exceptional support access requires reauthentication and an audited reason.'
          : 'Only the case client or assigned provider can enter this consultation room.',
    };
  }

  return { allowed: true, targetCase, acceptedQuote };
}

app.get('/api/cases/:id/room', authenticate, async (req, res) => {
  const authCheck = await authorizeConsultationRoom(req.user, req.params.id);
  if (!authCheck.allowed) {
    return res.status(authCheck.status).json({
      success: false,
      error: { code: authCheck.code, message: authCheck.message },
    });
  }

  const msgs = (await db.queryAll('SELECT * FROM consultation_messages WHERE case_id = ? ORDER BY created_at ASC', [req.params.id]));

  return res.json({
    success: true,
    case: (await hydrateCases([authCheck.targetCase], req.user))[0],
    messages: msgs,
  });
});

app.post('/api/cases/:id/room/messages', authenticate, async (req, res) => {
  const authCheck = await authorizeConsultationRoom(req.user, req.params.id);
  if (!authCheck.allowed) {
    return res.status(authCheck.status).json({
      success: false,
      error: { code: authCheck.code, message: authCheck.message },
    });
  }

  const content = (req.body.content || '').trim();
  if (!content) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Message cannot be empty.' } });
  }

  const msgId = generateId('msg');
  await db.execute(`
    INSERT INTO consultation_messages (id, case_id, sender_id, sender_name, sender_role, content)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [msgId, req.params.id, req.user.id, req.user.full_name, req.user.role, content]);

  const saved = await db.queryOne('SELECT * FROM consultation_messages WHERE id = ?', [msgId]);
  return res.status(201).json({ success: true, message: saved });
});

app.post('/api/cases/:id/complete', authenticate, requireRole('CLIENT', 'ADMIN'), async (req, res) => {
  try {
    const caseId = req.params.id;
    const targetCase = await db.queryOne('SELECT * FROM cases WHERE id = ?', [caseId]);
    if (!targetCase) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
    }
    if (req.user.role !== 'ADMIN' && targetCase.client_id !== req.user.id) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Unauthorized.' } });
    }
    if (targetCase.status !== 'COUNSEL_ASSIGNED') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'INVALID_CASE_STATE',
          message: `Only an assigned case (COUNSEL_ASSIGNED) can be marked completed (current status: ${targetCase.status}).`,
        },
      });
    }

    await db.withTransaction(async () => {
      await db.execute("UPDATE cases SET status = 'COMPLETED' WHERE id = ?", [caseId]);
      if (ENABLE_DEMO_PAYMENTS) {
        await db.execute("UPDATE escrow_transactions SET status = 'RELEASED', note = 'Marked complete; demo ledger updated' WHERE case_id = ?", [caseId]);
      }
      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: ENABLE_DEMO_PAYMENTS ? 'CASE_COMPLETED_DEMO_ESCROW_RELEASED' : 'CASE_COMPLETED',
        targetType: 'CASE',
        targetId: caseId,
        reason: 'Case marked completed after consultation/research delivery.',
      });
    });

    return res.json({
      success: true,
      message: ENABLE_DEMO_PAYMENTS
        ? 'Matter marked completed and demo escrow ledger updated.'
        : 'Matter marked completed.',
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// ==========================================
// 4. ADMIN PORTAL ROUTES (STRICT ADMIN RBAC + AUDIT LOGS)
// ==========================================

app.get('/api/admin/overview', authenticate, requireRole('ADMIN'), async (req, res) => {
  try {
    // Routine Admin overview uses privacy-safe operational metadata only (hydrateCases strips narratives/docs)
    const allCases = await hydrateCases(await db.queryAll('SELECT * FROM cases ORDER BY created_at DESC'), req.user);
    const users = await db.queryAll(
      'SELECT id, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, is_disabled, is_demo, created_at FROM users ORDER BY created_at DESC'
    );
    const escrows = (await db.queryAll('SELECT * FROM escrow_transactions ORDER BY created_at DESC')).map(formatEscrowRow);
    const rawAuditLogs = await db.queryAll('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100');
    const auditLogs = rawAuditLogs.map((log) => ({
      id: log.id,
      actorId: log.actor_id || log.actorid || log.actorId,
      actorName: log.actor_name || log.actorname || log.actorName || 'System',
      actorRole: log.actor_role || log.actorrole || log.actorRole || 'ADMIN',
      action: log.action,
      targetType: log.target_type || log.targettype || log.targetType,
      targetId: log.target_id || log.targetid || log.targetId,
      reason: log.reason,
      createdAt: log.created_at || log.createdat || log.createdAt,
    }));

    return res.json({
      success: true,
      cases: allCases,
      users,
      escrows,
      auditLogs,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to load admin overview.' } });
  }
});

// Case Moderation (Operational metadata only; requires reauth + written reason)
app.patch('/api/admin/cases/:caseId/moderate', authenticate, requireRole('ADMIN'), requireAdminReauth, async (req, res) => {
  try {
    const { hidden, reason } = req.body || {};
    if (typeof hidden !== 'boolean' || !reason || String(reason).trim().length < 5) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Moderation state and a written reason (min 5 characters) are required.' },
      });
    }
    const target = await db.queryOne('SELECT id FROM cases WHERE id = ?', [req.params.caseId]);
    if (!target) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
    }
    await db.withTransaction(async () => {
      await db.execute('UPDATE cases SET is_moderated_hidden = ?, moderation_note = ? WHERE id = ?', [hidden ? 1 : 0,
        String(reason).trim(),
        target.id]);
      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: hidden ? 'CASE_MODERATION_HIDDEN' : 'CASE_MODERATION_RESTORED',
        targetType: 'CASE',
        targetId: target.id,
        reason: String(reason).trim(),
      });
    });
    return res.json({ success: true, caseId: target.id, isModeratedHidden: hidden });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Moderation update failed.' } });
  }
});

// Exceptional Support Access (15-minute time-limited, reason-coded, reauthenticated, audited)
app.post('/api/admin/exceptional-access', authenticate, requireRole('ADMIN'), requireAdminReauth, async (req, res) => {
  try {
    const { targetType = 'CASE', targetId, reason } = req.body || {};
    if (targetType !== 'CASE' || !targetId || !reason || String(reason).trim().length < 10) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'REASON_REQUIRED',
          message: 'A specific support reason (min 10 characters) and target case ID are required for exceptional access.',
        },
      });
    }
    const targetCase = await db.queryOne('SELECT id FROM cases WHERE id = ?', [targetId]);
    if (!targetCase) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Target case not found.' } });
    }
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000; // 15 minutes max
    const grantId = generateId('grant');

    await db.withTransaction(async () => {
      await db.execute(`
        INSERT INTO admin_access_grants (id, admin_id, target_type, target_id, reason, expires_at, created_at)
        VALUES (?, ?, 'CASE', ?, ?, ?, ?)
      `, [grantId, req.user.id, targetCase.id, String(reason).trim(), expiresAt, now]);

      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: 'EXCEPTIONAL_SUPPORT_ACCESS_GRANTED',
        targetType: 'CASE',
        targetId: targetCase.id,
        reason: `${String(reason).trim()} (15m window)`,
      });
    });

    return res.status(201).json({ success: true, grantId, expiresAt });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to grant exceptional access.' } });
  }
});

app.patch('/api/admin/kyc/:userId/verify', authenticate, requireRole('ADMIN'), requireAdminReauth, async (req, res) => {
  try {
    const { status, reason } = req.body;
    if (!['VERIFIED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid KYC status.' } });
    }
    if (status === 'REJECTED' && (!reason || reason.trim().length < 5)) {
      return res.status(400).json({
        success: false,
        error: { code: 'REASON_REQUIRED', message: 'A written reason (min 5 characters) is mandatory when rejecting KYC.' },
      });
    }

    const user = await db.queryOne('SELECT id, full_name, role FROM users WHERE id = ?', [req.params.userId]);
    if (!user) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } });
    }

    const finalReason = status === 'REJECTED' ? reason.trim() : reason?.trim() || 'Credentials reviewed and verified by Admin.';

    await db.withTransaction(async () => {
      await db.execute('UPDATE users SET kyc_status = ?, rejection_reason = ? WHERE id = ?', [status,
        status === 'REJECTED' ? finalReason : null,
        req.params.userId]);
      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: `KYC_${status}`,
        targetType: 'USER',
        targetId: req.params.userId,
        reason: finalReason,
      });
    });

    return res.json({ success: true, userId: req.params.userId, kyc_status: status, rejection_reason: status === 'REJECTED' ? finalReason : null });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

app.post('/api/admin/escrow/:caseId/action', authenticate, requireRole('ADMIN'), requireAdminReauth, async (req, res) => {
  try {
    const { action, reason } = req.body;
    if (!['RELEASE', 'DISPUTE', 'REFUND'].includes(action)) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid escrow action.' } });
    }
    if (!reason || reason.trim().length < 5) {
      return res.status(400).json({
        success: false,
        error: { code: 'REASON_REQUIRED', message: 'An audit reason (min 5 characters) is mandatory for escrow overrides.' },
      });
    }

    const escrow = await db.queryOne('SELECT * FROM escrow_transactions WHERE case_id = ?', [req.params.caseId]);
    if (!escrow) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Escrow record not found.' } });
    }

    const newStatus = action === 'RELEASE' ? 'RELEASED' : action === 'DISPUTE' ? 'DISPUTED' : 'REFUNDED';
    await db.withTransaction(async () => {
      await db.execute('UPDATE escrow_transactions SET status = ?, note = ? WHERE case_id = ?', [newStatus,
        reason.trim(),
        req.params.caseId]);
      if (newStatus === 'RELEASED') {
        await db.execute("UPDATE cases SET status = 'COMPLETED' WHERE id = ?", [req.params.caseId]);
      }
      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: `DEMO_ESCROW_${newStatus}`,
        targetType: 'ESCROW',
        targetId: escrow.id,
        reason: reason.trim(),
      });
    });

    return res.json({ success: true, status: newStatus });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

app.patch('/api/admin/users/:userId/status', authenticate, requireRole('ADMIN'), requireAdminReauth, async (req, res) => {
  try {
    const { isDisabled, role, reason } = req.body || {};
    const targetUser = await db.queryOne('SELECT id, role, is_disabled FROM users WHERE id = ?', [req.params.userId]);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } });
    }
    if (targetUser.role === 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Administrator accounts cannot be modified through this endpoint.' },
      });
    }

    const nextDisabled = typeof isDisabled === 'boolean' ? (isDisabled ? 1 : 0) : targetUser.is_disabled;
    let nextRole = targetUser.role;
    if (role !== undefined) {
      if (!['CLIENT', 'ADVOCATE', 'STUDENT_INTERN'].includes(role)) {
        return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid role.' } });
      }
      nextRole = role;
    }

    await db.withTransaction(async () => {
      await db.execute('UPDATE users SET is_disabled = ?, role = ? WHERE id = ?', [nextDisabled, nextRole, targetUser.id]);
      await recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: nextDisabled ? 'ACCOUNT_DISABLED' : nextRole !== targetUser.role ? 'ROLE_CHANGED' : 'ACCOUNT_ENABLED',
        targetType: 'USER',
        targetId: targetUser.id,
        reason: typeof reason === 'string' && reason.trim() ? reason.trim() : 'Admin security status update.',
      });
    });

    if (nextDisabled === 1 || nextRole !== targetUser.role) {
      await revokeUserSessions(targetUser.id, nextDisabled === 1 ? 'ACCOUNT_DISABLED' : 'ROLE_CHANGED');
    }

    return res.json({ success: true, userId: targetUser.id, isDisabled: Boolean(nextDisabled), role: nextRole });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Support / Grievance submission endpoint for working footer workflow
const supportSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  topic: z.string().min(2).max(60),
  message: z.string().min(10).max(2000),
});

app.post('/api/support', async (req, res) => {
  const parsed = supportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Invalid support submission.' },
    });
  }
  const ticketId = generateId('sup');
  await db.execute(`
    INSERT INTO support_requests (id, name, email, topic, message)
    VALUES (?, ?, ?, ?, ?)
  `, [ticketId, parsed.data.name.trim(), parsed.data.email.trim(), parsed.data.topic.trim(), parsed.data.message.trim()]);
  return res.status(201).json({ success: true, ticketId, message: 'Recorded in prototype support log.' });
});

// ==========================================
// 5. DOCUMENT PARSING, STATUTES & AI COPILOT
// ==========================================

app.get('/api/statutes', async (_req, res) => {
  return res.json({ success: true, statutes: STATUTES_CATALOG });
});

function analyzeDocumentLegalSignals(filename, text) {
  const lower = text.toLowerCase();
  const flags = [];
  const statutoryCitations = [];

  // Corrected BNS 2023 mappings: Sec 316 = Criminal Breach of Trust (IPC 405-409); Sec 318 = Cheating (IPC 415-420)
  if (lower.includes('breach of trust') || lower.includes('misappropriation') || lower.includes('406') || lower.includes('316')) {
    statutoryCitations.push('BNS Sec 316 (IPC 405–409: Criminal Breach of Trust)');
    flags.push({
      type: 'danger',
      label: 'BNS Sec 316 / IPC 406 Detected',
      desc: 'Relates to dishonest misappropriation of entrusted property (distinct from initial deception under BNS 318).',
    });
  }
  if (lower.includes('fir') || lower.includes('cheating') || lower.includes('fraud') || lower.includes('420') || lower.includes('318') || lower.includes('dishonestly inducing')) {
    statutoryCitations.push('BNS Sec 318 (IPC 415–420: Cheating)');
    flags.push({
      type: 'danger',
      label: 'BNS Sec 318 / IPC 420 Detected',
      desc: 'Allegation of fraudulent deception or dishonest inducement of property from inception.',
    });
  }
  if (lower.includes('intimidat') || lower.includes('threat') || lower.includes('506') || lower.includes('351')) {
    statutoryCitations.push('BNS Sec 351 (IPC 503/506: Criminal Intimidation)');
    flags.push({
      type: 'warning',
      label: 'BNS Sec 351 / IPC 506 Reference',
      desc: 'Preserve messages/call records alongside a BSA Section 63 electronic certificate.',
    });
  }
  if (lower.includes('notice') && (lower.includes('police') || lower.includes('investigation') || lower.includes('41a') || lower.includes('35'))) {
    statutoryCitations.push('BNSS Sec 35 (CrPC 41/41A: Arrest Limits & Notice of Appearance)');
    flags.push({
      type: 'info',
      label: 'BNSS Sec 35 / CrPC 41A Notice',
      desc: 'For offences up to 7 years, police generally issue a Sec. 35(3) Notice of Appearance unless arrest criteria are recorded in writing.',
    });
  }
  if (lower.includes('cheque') || lower.includes('dishonour') || lower.includes('insufficient funds') || lower.includes('138') || lower.includes('negotiable instruments')) {
    statutoryCitations.push('NI Act Sections 138 & 142 (Cheque Dishonour)');
    flags.push({
      type: 'danger',
      label: 'NI Act Sec 138 (Cheque Dishonour)',
      desc: 'Mandatory timeline: 30 days for written demand notice, 15 days from receipt to cure/pay, 1 month to file complaint.',
    });
  }
  if (lower.includes('non-compete') || lower.includes('restraint of trade') || lower.includes('solicit')) {
    statutoryCitations.push('Indian Contract Act Sec 27 (Restraint of Trade Void)');
    flags.push({
      type: 'danger',
      label: 'Non-Compete Clause (Sec 27 Contract Act)',
      desc: 'Post-employment non-compete covenants are generally void in India beyond narrow goodwill exceptions.',
    });
  }
  if (lower.includes('indemnif') || lower.includes('hold harmless')) {
    statutoryCitations.push('Indian Contract Act Sec 124 (Indemnity)');
    flags.push({
      type: 'warning',
      label: 'Indemnity Clause Flagged',
      desc: 'Review reciprocity, liability caps, and notice requirements with a qualified advocate.',
    });
  }
  if (lower.includes('rera') || lower.includes('builder') || lower.includes('allotment') || lower.includes('possession delay')) {
    statutoryCitations.push('RERA 2016 Sec 18 (Refund with Interest or Delay Interest)');
    flags.push({
      type: 'warning',
      label: 'RERA Sec 18 Possession Delay',
      desc: 'Allottees may seek refund with interest/compensation or monthly delay interest under RERA.',
    });
  }
  if (lower.includes('lease') || lower.includes('tenant') || lower.includes('eviction') || lower.includes('landlord')) {
    statutoryCitations.push('Transfer of Property Act Sec 106 (Lease Termination Notice)');
    flags.push({
      type: 'info',
      label: 'Lease Termination Notice Rules',
      desc: 'Default statutory notice is 15 days for residential/monthly leases (6 months for agricultural/manufacturing) unless written terms specify otherwise.',
    });
  }

  const riskScore =
    flags.filter((f) => f.type === 'danger').length > 0
      ? 'High Attention'
      : flags.filter((f) => f.type === 'warning').length > 0
        ? 'Moderate Review'
        : 'Standard Terms';

  const estimatedComplexity = flags.filter((f) => f.type === 'danger').length >= 2 ? 4 : flags.length >= 2 ? 2 : 1;

  let limitationGuidance = 'General civil contract limitation is commonly 3 years from breach/cause of action (Limitation Act 1963), subject to case facts.';
  if (lower.includes('cheque') || lower.includes('138')) {
    limitationGuidance = 'Strict NI Act Sec 138/142 timeline: 30 days notice from dishonour memo -> 15 days drawer payment window -> 1 month to file complaint.';
  } else if (lower.includes('consumer') || lower.includes('deficiency')) {
    limitationGuidance = 'Consumer Protection Act Sec 69: 2 years from cause of action to file complaint before Consumer Commission.';
  }

  return {
    filename,
    wordCount: text.split(/\s+/).filter(Boolean).length,
    characterCount: text.length,
    riskScore,
    estimatedComplexity,
    limitationGuidance,
    statutoryCitations: statutoryCitations.length > 0 ? statutoryCitations : ['Indian Contract Act 1872', 'Limitation Act 1963'],
    flags:
      flags.length > 0
        ? flags
        : [{ type: 'info', label: 'No High-Risk Keywords Triggered', desc: 'Keyword scanner found no automatic statutory flags; still review terms carefully with counsel.' }],
    previewSnippet: maskPiiText(text.slice(0, 500) + (text.length > 500 ? '...' : '')),
  };
}

function hasValidMagicBytes(file) {
  const name = (file.originalname || '').toLowerCase();
  const buf = file.buffer;
  if (!buf || buf.length === 0) return false;
  if (name.endsWith('.pdf') || file.mimetype === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (
    name.endsWith('.docx') ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return buf[0] === 0x50 && buf[1] === 0x4b; // PK zip signature
  }
  return true;
}

let activeUploadCount = 0;
const MAX_CONCURRENT_UPLOADS = 4;
const MAX_EXTRACTED_TEXT_CHARS = 50000;

app.post('/api/upload', authenticate, async (req, res) => {
  if (activeUploadCount >= MAX_CONCURRENT_UPLOADS) {
    return res.status(429).json({
      success: false,
      error: { code: 'UPLOAD_BUSY', message: 'Too many concurrent uploads. Please retry in a moment.' },
    });
  }
  activeUploadCount += 1;
  upload.fields([
    { name: 'documents', maxCount: 10 },
    { name: 'files', maxCount: 10 },
  ])(req, res, async (uploadErr) => {
    try {
      if (uploadErr) {
        return res.status(400).json({
          success: false,
          error: { code: 'UPLOAD_REJECTED', message: uploadErr.message || 'Upload validation failed.' },
        });
      }
      const files = [...(req.files?.documents || []), ...(req.files?.files || [])];
      if (!files || files.length === 0) {
        return res.status(400).json({ success: false, error: { code: 'NO_FILES', message: 'No files provided.' } });
      }

      const userId = req.user.id;
      const processedDocs = [];

      for (const file of files) {
        if (!hasValidMagicBytes(file)) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_FILE_CONTENT',
              message: `File "${file.originalname}" does not match the expected format signature.`,
            },
          });
        }

        let extractedText = '';
        const originalName = file.originalname;
        const mime = file.mimetype;

        try {
          if (mime === 'application/pdf' || originalName.toLowerCase().endsWith('.pdf')) {
            const parsed = await pdfParse(file.buffer);
            extractedText = parsed.text || '';
          } else if (
            mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
            originalName.toLowerCase().endsWith('.docx')
          ) {
            const result = await mammoth.extractRawText({ buffer: file.buffer });
            extractedText = result.value || '';
          } else {
            extractedText = file.buffer.toString('utf-8');
          }
        } catch (extractErr) {
          logEvent('warn', 'UPLOAD_TEXT_EXTRACTION_FALLBACK', {
            stage: 'extract',
            mime,
            message: extractErr?.message,
          });
          extractedText = `[Uploaded file "${originalName}" could not have text extracted automatically. You can still download the file or enter key dates and facts manually.]`;
        }

        if (!extractedText.trim()) {
          extractedText = `[Uploaded file "${originalName}" contained no extractable text (for scanned PDFs, enter key dates and facts manually).]`;
        } else if (extractedText.length > MAX_EXTRACTED_TEXT_CHARS) {
          extractedText = extractedText.slice(0, MAX_EXTRACTED_TEXT_CHARS);
        }

        const analysis = analyzeDocumentLegalSignals(originalName, extractedText);
        const docId = generateId('doc');
        let blobUrl = null;

        if (process.env.BLOB_READ_WRITE_TOKEN) {
          try {
            const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
            const uploaded = await blobPut(`nyaya-docs/${userId}/${docId}-${safeName}`, file.buffer, {
              access: 'private',
              contentType: mime || 'application/octet-stream',
              addRandomSuffix: true,
            });
            blobUrl = uploaded.url;
          } catch (storageErr) {
            logEvent('error', 'UPLOAD_STORAGE_ERROR', { stage: 'storage', message: storageErr?.message });
            return res.status(502).json({
              success: false,
              error: {
                code: 'STORAGE_ERROR',
                message: 'Failed to store document in private storage. Please select the file again and retry.',
              },
            });
          }
        }

        try {
          await db.execute(`
            INSERT INTO case_documents (id, case_id, user_id, name, size, mime_type, extracted_text, word_count, risk_score, estimated_complexity, limitation_guidance, statutory_citations, flags, preview_snippet, is_shared, blob_url)
            VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
          `, [docId,
            userId,
            originalName,
            file.size,
            mime,
            extractedText,
            analysis.wordCount,
            analysis.riskScore,
            analysis.estimatedComplexity,
            analysis.limitationGuidance,
            JSON.stringify(analysis.statutoryCitations),
            JSON.stringify(analysis.flags),
            analysis.previewSnippet,
            blobUrl]);
        } catch (dbErr) {
          if (blobUrl) {
            await blobDel(blobUrl).catch(() => {});
          }
          logEvent('error', 'UPLOAD_DB_ERROR', { stage: 'database', message: dbErr?.message });
          return res.status(500).json({
            success: false,
            error: {
              code: 'DATABASE_ERROR',
              message: 'Failed to save document record. Please retry.',
            },
          });
        }

        processedDocs.push({
          id: docId,
          name: originalName,
          size: file.size,
          type: mime,
          text: extractedText,
          extractedText,
          isShared: false,
          ...analysis,
        });
      }

      await createNotification(
        userId,
        'document',
        `Saved ${processedDocs.length} private document${processedDocs.length > 1 ? 's' : ''}`,
        `${processedDocs.map((d) => d.name).join(', ')} — stored privately in My documents (not shared).`
      );
      return res.json({ success: true, documents: processedDocs });
    } catch (error) {
      logEvent('error', 'UPLOAD_PARSE_ERROR', { message: error?.message });
      return res.status(500).json({ success: false, error: { code: 'PARSE_ERROR', message: 'Failed to process document.' } });
    } finally {
      activeUploadCount = Math.max(0, activeUploadCount - 1);
    }
  });
});

function hasExplicitDocumentIntent(message = '', documents = []) {
  const q = String(message || '').trim().toLowerCase();
  if (!q) return documents.length > 0;

  if (documents.some((d) => d?.name && q.includes(String(d.name).toLowerCase()))) {
    return true;
  }

  return /\b(attached|uploaded|this document|this file|the document|the file|summarize|summarise|summary|review the|analyze the|analyse the|read the|extract from|what does it say)\b/i.test(
    q
  );
}

function selectReferencedDocuments(message = '', documents = [], useDocuments) {
  if (!Array.isArray(documents) || documents.length === 0) return [];
  if (useDocuments === true) return documents;
  if (useDocuments === false) {
    return !String(message || '').trim() ? documents : [];
  }
  return hasExplicitDocumentIntent(message, documents) ? documents : [];
}

function buildDocumentContext(activeDocuments = []) {
  if (!Array.isArray(activeDocuments) || activeDocuments.length === 0) return '';
  return (
    `\n\n=== SELECTED ATTACHED DOCUMENTS (USER-APPROVED FOR THIS QUESTION) ===\n` +
    activeDocuments
      .map(
        (d, i) =>
          `[Document ${i + 1}: ${d.name} | Risk: ${d.riskScore || 'Not detected'} | Citations: ${
            Array.isArray(d.statutoryCitations) && d.statutoryCitations.length > 0
              ? d.statutoryCitations.join(', ')
              : 'Not detected'
          }]\n${(d.extractedText || d.text || '').slice(0, 6000)}`
      )
      .join('\n\n') +
    `\n====================================================================\n`
  );
}

function dedupePriorHistory(history = [], currentMessage = '') {
  if (!Array.isArray(history)) return [];
  const trimmedCurrent = String(currentMessage || '').trim();
  const filtered = history.filter(
    (h) =>
      h &&
      typeof h.content === 'string' &&
      h.content.trim().length > 0 &&
      !(h.role === 'assistant' && h.content.includes('Your draft stays private until you choose to share it.'))
  );
  // Prevent the current message from being sent both in history and as the active prompt
  if (
    filtered.length > 0 &&
    trimmedCurrent &&
    filtered[filtered.length - 1].role === 'user' &&
    filtered[filtered.length - 1].content.trim() === trimmedCurrent
  ) {
    return filtered.slice(0, -1);
  }
  return filtered;
}

function buildNyayaSystemPrompt({ caseSummary, attachedDocNames = [] } = {}) {
  const summaryLines = [];
  if (caseSummary && typeof caseSummary === 'object') {
    if (caseSummary.whatHappened) summaryLines.push(`- What happened: ${caseSummary.whatHappened}`);
    if (caseSummary.datesAndLocation) summaryLines.push(`- Dates & location: ${caseSummary.datesAndLocation}`);
    if (caseSummary.peopleOrOrgs) summaryLines.push(`- People/organizations: ${caseSummary.peopleOrOrgs}`);
    if (caseSummary.noticesAmountsRefs) summaryLines.push(`- Notices/amounts/refs: ${caseSummary.noticesAmountsRefs}`);
    if (caseSummary.stepsTaken) summaryLines.push(`- Steps already taken: ${caseSummary.stepsTaken}`);
    if (caseSummary.clientGoal) summaryLines.push(`- Client goal: ${caseSummary.clientGoal}`);
  }
  const summaryBlock =
    summaryLines.length > 0
      ? `\n\nConfirmed Case Summary (do not ask again for facts already listed here):\n${summaryLines.join('\n')}`
      : '';

  const docsAwareness =
    Array.isArray(attachedDocNames) && attachedDocNames.length > 0
      ? `\n\nCurrently attached private files (not included for analysis unless the user asks about them): ${attachedDocNames.join(', ')}. If relevant at the end of a substantive answer, offer to check one of these uploaded files instead of asking the user to upload another.`
      : `\n\nIf you give a substantive answer, end with one short, natural reminder that the user can upload a relevant document (such as a notice, challan, receipt, or agreement) if they want help checking its details.`;

  return `You are "NYAYA AI Assistant", a calm, attentive educational legal-information assistant for Indian law.
Conversation & Accuracy Rules:
- If the user sends a greeting (such as "hello" or "hi"), reply briefly and warmly (e.g., asking what happened or how you can help). Do not send a legal checklist or assume a case has started.
- Always use the full relevant conversation history and confirmed case summary. Answer follow-ups (e.g. "What should I do?") in the context of the situation already shared—never repeat the full previous answer or ask again for facts already given.
- If the user repeats a question, acknowledge it and add new, practical detail or ask one focused clarifying question rather than repeating the same reply.
- Answer the user's latest question first in plain, conversational language. Avoid robotic phrases like "I noted your situation" or repetitive intake checklists.
- Preserve exact names, dates, places, amounts, notices, and actions already taken. Never invent missing facts, statutes, fine amounts, offences, or appeal deadlines.
- Ask at most ONE concise follow-up question when a key detail is genuinely missing.
- Do NOT append a general legal-information disclaimer to every message (the app shows the reminder at session open and explicit finish). Include urgent safety guidance (such as Police 112 or immediate advocate help) only when the user describes an immediate arrest threat, emergency, or imminent deadline.
- Never pretend to be a human, lawyer, or Bar Council advocate, and never promise case outcomes.
- When citing Indian criminal law effective 1 July 2024, distinguish BNS 2023 Sec. 316 (Criminal Breach of Trust, formerly IPC 405–409) from Sec. 318 (Cheating, formerly IPC 415–420), and cite BNSS 2023 (Secs. 35, 173, 482) and BSA 2023 (Sec. 63) accurately.
- Clearly distinguish Bar Council Enrolled Advocates (advice, drafting, representation) from Law Student Interns (capped at INR 999 for supervised preliminary academic research memos only).${summaryBlock}${docsAwareness}`;
}

app.post('/api/chat', authenticate, async (req, res) => {
  try {
    const {
      message = '',
      history = [],
      documents = [],
      useDocuments,
      caseSummary,
      attachedDocNames = [],
      provider = 'gemini',
    } = req.body || {};

    if (!String(message || '').trim() && (!documents || documents.length === 0)) {
      return res.status(400).json({ error: 'Please provide a message or upload documents.' });
    }

    // Never accept or trust API keys from the browser; use server configuration only
    const rawGeminiKey = dynamicConfig.geminiKey || process.env.GEMINI_API_KEY;
    const rawOpenAIKey = dynamicConfig.openaiKey || process.env.OPENAI_API_KEY;
    const activeGeminiKey = isValidGeminiKey(rawGeminiKey) ? rawGeminiKey.trim().replace(/^["']|["']$/g, '') : '';
    const activeOpenAIKey = isValidOpenAIKey(rawOpenAIKey) ? rawOpenAIKey.trim().replace(/^["']|["']$/g, '') : '';

    const priorHistory = dedupePriorHistory(history, message);
    const activeDocuments = selectReferencedDocuments(message, documents, useDocuments);
    const docContext = buildDocumentContext(activeDocuments);
    const resolvedDocNames =
      Array.isArray(attachedDocNames) && attachedDocNames.length > 0
        ? attachedDocNames
        : documents.map((d) => d?.name).filter(Boolean);
    let externalProviderFailed = false;

    const systemPrompt = buildNyayaSystemPrompt({
      caseSummary,
      attachedDocNames: resolvedDocNames,
    });

    const preferredProvider =
      provider ||
      (process.env.AI_PROVIDER === 'openai' || process.env.AI_PROVIDER === 'gemini'
        ? process.env.AI_PROVIDER
        : 'gemini');

    const tryGeminiFirst =
      (preferredProvider === 'gemini' && activeGeminiKey) ||
      (!activeOpenAIKey && activeGeminiKey);
    const tryOpenAIFirst =
      (preferredProvider === 'openai' && activeOpenAIKey) ||
      (!activeGeminiKey && activeOpenAIKey);

    if (tryGeminiFirst && activeGeminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(activeGeminiKey);
        const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-flash-latest', systemInstruction: systemPrompt });
        const chat = model.startChat({
          history: priorHistory.slice(-16).map((h) => ({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: h.content }] })),
        });
        const result = await chat.sendMessage(`${docContext ? docContext + '\n' : ''}${message}`);
        return res.json({ reply: result.response.text(), provider: 'gemini', status: 'success', isAiGenerated: true });
      } catch (err) {
        externalProviderFailed = true;
        console.warn('Gemini fallback:', err.message);
      }
    }

    if ((tryOpenAIFirst || (preferredProvider === 'gemini' && externalProviderFailed)) && activeOpenAIKey) {
      try {
        const openai = new OpenAI({ apiKey: activeOpenAIKey });
        const completion = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            ...priorHistory.slice(-16).map((h) => ({ role: h.role, content: h.content })),
            { role: 'user', content: `${docContext ? docContext + '\n' : ''}${message}` },
          ],
        });
        return res.json({ reply: completion.choices[0].message.content, provider: 'openai', status: 'success', isAiGenerated: true });
      } catch (err) {
        externalProviderFailed = true;
        console.warn('OpenAI fallback:', err.message);
      }
    }

    return res.json({
      reply: generateNyayaLegalResponse(message, activeDocuments, {
        externalProviderUnavailable: externalProviderFailed,
        hasUnselectedDocs: documents.length > 0 && activeDocuments.length === 0,
        history: priorHistory,
        caseSummary,
        attachedDocNames: resolvedDocNames,
      }),
      provider: 'nyaya-local-guide',
      isFallback: true,
      status: 'success',
      isAiGenerated: true,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to process legal inquiry.' });
  }
});

const chatStreamSchema = z.object({
  message: z.string().max(6000, 'Message is too long (max 6000 characters).').optional().default(''),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .max(24)
    .optional()
    .default([]),
  documents: z
    .array(
      z.object({
        name: z.string().max(200),
        extractedText: z.string().max(12000).optional(),
        text: z.string().max(12000).optional(),
        riskScore: z.string().max(60).optional(),
        statutoryCitations: z.array(z.string().max(160)).max(20).optional(),
      })
    )
    .max(5)
    .optional()
    .default([]),
  provider: z.enum(['gemini', 'openai']).optional().default('gemini'),
  allowLocalFallback: z.boolean().optional().default(true),
  useDocuments: z.boolean().optional(),
  caseSummary: z.record(z.string().max(4000)).optional(),
  attachedDocNames: z.array(z.string().max(200)).max(10).optional().default([]),
});

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many AI requests. Please pause briefly and try again.' } },
});

app.post('/api/chat/stream', authenticate, chatLimiter, async (req, res) => {
  const parsed = chatStreamSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Invalid chat request.' },
    });
  }

  const { message, history, documents, provider, allowLocalFallback, useDocuments, caseSummary, attachedDocNames } = parsed.data;
  if (!message.trim() && documents.length === 0) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Please enter a message or attach a document.' },
    });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
    abortController.abort();
  });

  const sendEvent = (event, data) => {
    if (clientClosed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const rawGeminiKey = dynamicConfig.geminiKey || process.env.GEMINI_API_KEY;
  const rawOpenAIKey = dynamicConfig.openaiKey || process.env.OPENAI_API_KEY;
  const activeGeminiKey = isValidGeminiKey(rawGeminiKey) ? rawGeminiKey : '';
  const activeOpenAIKey = isValidOpenAIKey(rawOpenAIKey) ? rawOpenAIKey : '';

  const priorHistory = dedupePriorHistory(history, message);
  const activeDocuments = selectReferencedDocuments(message, documents, useDocuments);
  const docContext = buildDocumentContext(activeDocuments);
  const resolvedDocNames =
    attachedDocNames.length > 0 ? attachedDocNames : documents.map((d) => d?.name).filter(Boolean);

  const systemPrompt = buildNyayaSystemPrompt({
    caseSummary,
    attachedDocNames: resolvedDocNames,
  });

  const preferredProvider =
    provider ||
    (process.env.AI_PROVIDER === 'openai' || process.env.AI_PROVIDER === 'gemini'
      ? process.env.AI_PROVIDER
      : 'gemini');

  const tryGemini =
    (preferredProvider === 'gemini' && activeGeminiKey) ||
    (!activeOpenAIKey && activeGeminiKey);
  const tryOpenAI =
    (preferredProvider === 'openai' && activeOpenAIKey) ||
    (!activeGeminiKey && activeOpenAIKey);

  let providerFailed = false;

  try {
    if (tryGemini && activeGeminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(activeGeminiKey);
        const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-flash-latest', systemInstruction: systemPrompt });
        const chat = model.startChat({
          history: priorHistory.slice(-16).map((h) => ({
            role: h.role === 'user' ? 'user' : 'model',
            parts: [{ text: h.content }],
          })),
        });
        const streamRes = await chat.sendMessageStream(`${docContext ? docContext + '\n' : ''}${message}`);
        let metaSent = false;
        for await (const chunk of streamRes.stream) {
          if (clientClosed) break;
          if (!metaSent) {
            sendEvent('meta', { provider: 'gemini', isFallback: false, externalProviderUsed: true });
            metaSent = true;
          }
          const text = chunk.text();
          if (text) sendEvent('chunk', { text });
        }
        if (metaSent) {
          sendEvent('done', { provider: 'gemini', isFallback: false });
          return res.end();
        }
      } catch (err) {
        providerFailed = true;
        if (clientClosed) return res.end();
        if (!allowLocalFallback && !activeOpenAIKey) {
          sendEvent('error', { code: 'PROVIDER_UNAVAILABLE', message: 'Configured Gemini service failed or is unavailable. Please check your server API key configuration.' });
          return res.end();
        }
      }
    }

    if ((tryOpenAI || (providerFailed && activeOpenAIKey)) && activeOpenAIKey) {
      try {
        const openai = new OpenAI({ apiKey: activeOpenAIKey });
        const stream = await openai.chat.completions.create(
          {
            model: 'gpt-4o-mini',
            stream: true,
            messages: [
              { role: 'system', content: systemPrompt },
              ...priorHistory.slice(-16).map((h) => ({ role: h.role, content: h.content })),
              { role: 'user', content: `${docContext ? docContext + '\n' : ''}${message}` },
            ],
          },
          { signal: abortController.signal }
        );
        let metaSent = false;
        for await (const part of stream) {
          if (clientClosed) break;
          if (!metaSent) {
            sendEvent('meta', { provider: 'openai', isFallback: false, externalProviderUsed: true });
            metaSent = true;
          }
          const text = part.choices?.[0]?.delta?.content || '';
          if (text) sendEvent('chunk', { text });
        }
        if (metaSent) {
          sendEvent('done', { provider: 'openai', isFallback: false });
          return res.end();
        }
      } catch (err) {
        providerFailed = true;
        if (clientClosed) return res.end();
        if (!allowLocalFallback) {
          sendEvent('error', { code: 'PROVIDER_UNAVAILABLE', message: 'Configured OpenAI service failed or is unavailable. Please check your server API key configuration.' });
          return res.end();
        }
      }
    }

    // Stream NYAYA local educational guide when no external provider key is configured or fallback is permitted
    const configuredExternally = Boolean(activeGeminiKey || activeOpenAIKey);
    if (!allowLocalFallback && !configuredExternally) {
      sendEvent('error', {
        code: 'PROVIDER_NOT_CONFIGURED',
        message: 'No external AI provider key is configured on the server.',
      });
      return res.end();
    }
    sendEvent('meta', {
      provider: 'nyaya-local-guide',
      isFallback: true,
      fallbackReason: providerFailed ? 'provider_error' : 'no_provider_configured',
      externalProviderUsed: false,
    });

    const fullReply = generateNyayaLegalResponse(message, activeDocuments, {
      externalProviderUnavailable: providerFailed || !configuredExternally,
      hasUnselectedDocs: documents.length > 0 && activeDocuments.length === 0,
      history: priorHistory,
      caseSummary,
      attachedDocNames: resolvedDocNames,
    });
    const words = fullReply.split(/(\s+)/);
    const batchSize = 10;
    for (let i = 0; i < words.length; i += batchSize) {
      if (clientClosed) break;
      const chunkText = words.slice(i, i + batchSize).join('');
      sendEvent('chunk', { text: chunkText });
      await new Promise((r) => setTimeout(r, 4));
    }
    sendEvent('done', { provider: 'nyaya-local-guide', isFallback: configuredExternally });
    return res.end();
  } catch {
    if (!clientClosed) {
      sendEvent('error', { code: 'STREAM_ERROR', message: 'Unable to complete response stream.' });
    }
    return res.end();
  }
});

// Private Client Drafts & Transcripts Persistence (CLIENT-only, strict user_id ownership)
const clientDraftSchema = z.object({
  title: z.string().max(250),
  category: z.string().max(100),
  jurisdiction: z.string().max(120),
  incidentDate: z.string().max(40).optional().default(''),
  urgency: z.enum(['STANDARD', 'TIME_SENSITIVE']).optional().default('STANDARD'),
  summary: z.string().max(20000).optional().default(''),
  caseNotes: z.string().max(20000).optional().default(''),
  piiRedacted: z.boolean().optional().default(true),
  recipientMode: z.enum(['SELECTED', 'ALL_ELIGIBLE']).optional().default('SELECTED'),
  selectedAdvocateIds: z.array(z.string().max(100)).max(50).optional().default([]),
  transcript: z
    .array(
      z.object({
        id: z.string().max(100),
        speaker: z.enum(['Client', 'NYAYA Assistant']),
        text: z.string().max(10000),
        timestamp: z.string().max(40),
        mode: z.enum(['voice', 'write-listen', 'text']),
        edited: z.boolean().optional(),
      })
    )
    .max(200)
    .optional()
    .default([]),
  structuredSummary: z.record(z.string().max(4000)).optional().default({}),
});

app.get('/api/client/drafts', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const rows = (await db.queryAll('SELECT * FROM client_drafts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20', [req.user.id]));
    return res.json({
      success: true,
      drafts: rows.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        jurisdiction: r.jurisdiction,
        incidentDate: r.incident_date || '',
        urgency: r.urgency === 'TIME_SENSITIVE' ? 'TIME_SENSITIVE' : 'STANDARD',
        summary: r.summary,
        caseNotes: r.case_notes,
        piiRedacted: Boolean(r.pii_redacted),
        recipientMode: r.recipient_mode === 'ALL_ELIGIBLE' ? 'ALL_ELIGIBLE' : 'SELECTED',
        selectedAdvocateIds: JSON.parse(r.selected_advocate_ids || '[]'),
        transcript: JSON.parse(r.transcript || '[]'),
        structuredSummary: JSON.parse(r.structured_summary || '{}'),
        updatedAt: r.updated_at,
      })),
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to load private drafts.' } });
  }
});

app.put('/api/client/drafts/:id', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const draftId = String(req.params.id || '').trim();
    if (!draftId || draftId.length > 100) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid draft ID.' } });
    }
    const parsed = clientDraftSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Invalid draft data.' },
      });
    }

    const existing = await db.queryOne('SELECT user_id FROM client_drafts WHERE id = ?', [draftId]);
    if (existing && existing.user_id !== req.user.id) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Draft not found.' } });
    }

    const d = parsed.data;
    const nowIso = new Date().toISOString();
    await db.execute(`
      INSERT INTO client_drafts (
        id, user_id, title, category, jurisdiction, incident_date, urgency,
        summary, case_notes, pii_redacted, recipient_mode, selected_advocate_ids, transcript, structured_summary, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        jurisdiction = excluded.jurisdiction,
        incident_date = excluded.incident_date,
        urgency = excluded.urgency,
        summary = excluded.summary,
        case_notes = excluded.case_notes,
        pii_redacted = excluded.pii_redacted,
        recipient_mode = excluded.recipient_mode,
        selected_advocate_ids = excluded.selected_advocate_ids,
        transcript = excluded.transcript,
        structured_summary = excluded.structured_summary,
        updated_at = excluded.updated_at
    `, [draftId,
      req.user.id,
      d.title,
      d.category,
      d.jurisdiction,
      d.incidentDate || '',
      d.urgency,
      d.summary,
      d.caseNotes,
      d.piiRedacted ? 1 : 0,
      d.recipientMode,
      JSON.stringify(d.selectedAdvocateIds),
      JSON.stringify(d.transcript),
      JSON.stringify(d.structuredSummary || {}),
      nowIso]);

    return res.json({ success: true, id: draftId, updatedAt: nowIso });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to save draft.' } });
  }
});

app.delete('/api/client/drafts/:id', authenticate, requireRole('CLIENT'), async (req, res) => {
  try {
    const existing = await db.queryOne('SELECT user_id FROM client_drafts WHERE id = ?', [req.params.id]);
    if (!existing || existing.user_id !== req.user.id) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Draft not found.' } });
    }
    await db.execute('DELETE FROM client_drafts WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to delete draft.' } });
  }
});

app.post('/api/config', authenticate, requireRole('ADMIN'), requireAdminReauth, async (req, res) => {
  const { geminiKey, openaiKey } = req.body;
  if (geminiKey !== undefined) dynamicConfig.geminiKey = geminiKey;
  if (openaiKey !== undefined) dynamicConfig.openaiKey = openaiKey;
  return res.json({ success: true, hasGemini: !!dynamicConfig.geminiKey, hasOpenAI: !!dynamicConfig.openaiKey });
});

app.get('/api/config', async (_req, res) => {
  return res.json({
    hasGemini: isValidGeminiKey(dynamicConfig.geminiKey || process.env.GEMINI_API_KEY),
    hasOpenAI: isValidOpenAIKey(dynamicConfig.openaiKey || process.env.OPENAI_API_KEY),
  });
});

const audioTranscribeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /^(audio\/(webm|ogg|wav|mpeg|mp4|x-m4a|aac)|application\/octet-stream)$/i;
    if (allowed.test(file.mimetype || '')) return cb(null, true);
    return cb(new Error('Unsupported audio format.'));
  },
});

app.post('/api/transcribe', authenticate, chatLimiter, async (req, res) => {
  audioTranscribeUpload.single('audio')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_AUDIO', message: uploadErr.message || 'Audio upload rejected.' },
      });
    }
    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_AUDIO', message: 'No audio recording was received.' },
      });
    }

    const lang = req.body?.lang === 'hi-IN' ? 'hi-IN' : 'en-IN';
    const rawGeminiKey = dynamicConfig.geminiKey || process.env.GEMINI_API_KEY;
    const rawOpenAIKey = dynamicConfig.openaiKey || process.env.OPENAI_API_KEY;
    const activeGeminiKey = isValidGeminiKey(rawGeminiKey) ? rawGeminiKey.trim().replace(/^["']|["']$/g, '') : '';
    const activeOpenAIKey = isValidOpenAIKey(rawOpenAIKey) ? rawOpenAIKey.trim().replace(/^["']|["']$/g, '') : '';

    if (activeOpenAIKey) {
      try {
        const openai = new OpenAI({ apiKey: activeOpenAIKey });
        const ext = (req.file.mimetype || '').includes('mp4') ? 'm4a' : 'webm';
        const fileObj = new File([req.file.buffer], `speech.${ext}`, {
          type: req.file.mimetype || 'audio/webm',
        });
        const result = await openai.audio.transcriptions.create({
          file: fileObj,
          model: 'whisper-1',
          language: lang.startsWith('hi') ? 'hi' : 'en',
        });
        return res.json({
          success: true,
          transcript: String(result.text || '').trim(),
          provider: 'openai',
        });
      } catch (err) {
        console.warn('OpenAI transcription fallback:', err.message);
      }
    }

    if (activeGeminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(activeGeminiKey);
        const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-flash-latest' });
        const result = await model.generateContent([
          {
            inlineData: {
              mimeType: req.file.mimetype || 'audio/webm',
              data: req.file.buffer.toString('base64'),
            },
          },
          {
            text: `Transcribe this ${lang === 'hi-IN' ? 'Hindi (India)' : 'English (India)'} speech verbatim. Preserve all names, dates, numbers, amounts, and legal terms exactly as spoken without paraphrasing. Return only the transcript text.`,
          },
        ]);
        return res.json({
          success: true,
          transcript: String(result.response.text() || '').trim(),
          provider: 'gemini',
        });
      } catch (err) {
        console.warn('Gemini transcription fallback:', err.message);
      }
    }

    return res.status(503).json({
      success: false,
      error: {
        code: 'TRANSCRIPTION_UNAVAILABLE',
        message: 'Server-side speech transcription is not configured. Please use browser speech recognition or type your message.',
      },
    });
  });
});

function formatDocumentSummary(doc) {
  const rawText = String(doc?.extractedText || doc?.text || '').trim();
  const computedWords = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
  const wordCount = typeof doc?.wordCount === 'number' && Number.isFinite(doc.wordCount)
    ? doc.wordCount
    : computedWords;
  const citations =
    Array.isArray(doc?.statutoryCitations) && doc.statutoryCitations.length > 0
      ? doc.statutoryCitations.join(', ')
      : 'Not detected';
  const attentionLevel = doc?.riskScore ? String(doc.riskScore) : 'Not detected';

  const lines = [
    `Document Summary for "${doc?.name || 'Attached document'}" (${wordCount} extracted words):`,
    '',
    `1. Detected Statutes / Provisions: ${citations}`,
    `2. Attention Level: ${attentionLevel}`,
  ];

  if (typeof doc?.estimatedComplexity === 'number' && Number.isFinite(doc.estimatedComplexity)) {
    lines.push(`3. Estimated Complexity: ${doc.estimatedComplexity}/4`);
  }
  if (doc?.limitationGuidance) {
    lines.push(`4. Statutory Timeline Note: ${doc.limitationGuidance}`);
  }
  if (rawText) {
    const excerpt = rawText.length > 420 ? `${rawText.slice(0, 420).trim()}...` : rawText;
    lines.push('', `Extracted text preview:`, `"${excerpt}"`);
  } else {
    lines.push('', 'No readable text was extracted from this file.');
  }

  return lines.join('\n');
}

function isGreetingMessage(msg = '') {
  return /^(hi+|hello+|hey+|namaste|good\s*(morning|afternoon|evening)|hlo)[!.,?\s]*$/i.test(
    String(msg || '').trim()
  );
}

function normalizeQuestionText(msg = '') {
  return String(msg || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDocumentReminder(attachedDocNames = []) {
  if (Array.isArray(attachedDocNames) && attachedDocNames.length > 0) {
    return `I can also look at ${attachedDocNames[0]} that you uploaded if you want me to check its details.`;
  }
  return `If you have a relevant notice, challan, or receipt, you can upload it anytime and I can help check its dates and details.`;
}

function generateNyayaLegalResponse(userMessage = '', documents = [], options = {}) {
  const trimmedMessage = String(userMessage || '').trim();
  const query = trimmedMessage.toLowerCase();
  const hasDocs = Array.isArray(documents) && documents.length > 0;
  const history = Array.isArray(options.history) ? options.history : [];
  const attachedDocNames = Array.isArray(options.attachedDocNames) ? options.attachedDocNames : [];
  const summary = options.caseSummary && typeof options.caseSummary === 'object' ? options.caseSummary : {};

  const priorUserMsgs = history
    .filter((h) => h && h.role === 'user' && typeof h.content === 'string')
    .map((h) => h.content.trim())
    .filter(Boolean);
  const priorAssistantMsgs = history
    .filter((h) => h && h.role === 'assistant' && typeof h.content === 'string')
    .map((h) => h.content.trim())
    .filter(Boolean);

  const priorUserText = priorUserMsgs.join(' ').trim();
  const summaryContext = [
    summary.whatHappened,
    summary.datesAndLocation,
    summary.noticesAmountsRefs,
    summary.stepsTaken,
    summary.clientGoal,
  ]
    .filter(Boolean)
    .join(' ');
  const combinedContext = `${priorUserText} ${summaryContext} ${trimmedMessage}`.toLowerCase();

  // 0. Greetings: respond briefly and warmly without a legal intake checklist
  if (trimmedMessage && isGreetingMessage(trimmedMessage) && !hasDocs) {
    if (attachedDocNames.length > 0) {
      return `Hi! I'm here. Tell me what happened, or ask me about ${attachedDocNames[0]} whenever you're ready.`;
    }
    return `Hi! I'm here. Tell me what happened, or ask me about your case. You can upload a relevant document whenever you're ready.`;
  }

  // Track details already shared so we don't ask for them again
  const hasLocation = /\b(delhi|new delhi|mumbai|bengaluru|bangalore|chennai|hyderabad|kolkata|pune|jaipur|lucknow|chandigarh|noida|gurgaon|gurugram|india|state|city|highway|expressway)\b/i.test(
    combinedContext
  );
  const hasDate = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|yesterday|today|last week|last month|\d+\s+days?\s+ago)\b/i.test(
    combinedContext
  );
  const hasNoticeOrRef = /\b(challan|notice|fir|receipt|order|memo|reference|number|no\.|id)\b/i.test(
    combinedContext
  );

  const normalizedCurrent = normalizeQuestionText(trimmedMessage);
  const isRepeatedQuestion =
    normalizedCurrent.length > 0 &&
    priorUserMsgs.some((m) => normalizeQuestionText(m) === normalizedCurrent);

  const isFollowUp =
    /\b(what should i do|what next|what can i do|how do i|how to|now what|next step|next steps|contest|challenge|appeal|pay|ignore|more detail|explain more)\b/i.test(
      query
    ) &&
    (priorUserText.length > 0 || summaryContext.length > 0);

  const effectiveQuery = isFollowUp || isRepeatedQuestion ? combinedContext : query;
  const docReminder = buildDocumentReminder(attachedDocNames);

  // 1. Document summary ONLY when explicitly requested or message is empty with selected docs
  if (hasDocs && (!trimmedMessage || hasExplicitDocumentIntent(trimmedMessage, documents))) {
    const summaries = documents.map((doc) => formatDocumentSummary(doc)).join('\n\n---\n\n');
    const anyEmpty = documents.every((d) => !String(d?.extractedText || d?.text || '').trim());
    if (anyEmpty) {
      return `I could not read any extracted text from the selected file(s), so I cannot summarize their contents. You can share the key details from the document in your own words, or re-upload a clearer text/PDF/DOCX copy.`;
    }
    return `${summaries}

If you would like to ask a specific question about this document, go ahead — or open "Review & share case" when you are ready to consult an advocate.`;
  }

  // 2. Traffic fine / e-challan
  if (
    effectiveQuery.includes('traffic') ||
    effectiveQuery.includes('challan') ||
    effectiveQuery.includes('fined') ||
    effectiveQuery.includes('violation') ||
    effectiveQuery.includes('speeding') ||
    effectiveQuery.includes('helmet') ||
    effectiveQuery.includes('red light')
  ) {
    const alreadyGaveChallanSteps = priorAssistantMsgs.some((a) =>
      a.toLowerCase().includes('parivahan e-challan')
    );

    if (alreadyGaveChallanSteps && (isRepeatedQuestion || isFollowUp)) {
      const focusedQ = !hasNoticeOrRef
        ? 'Could you share whether you have a challan number or SMS/photo notice yet?'
        : !hasDate || !hasLocation
          ? 'Which city or state issued the challan, and what date is listed on it?'
          : 'Have you already checked the challan photo online, or has it moved to a Virtual Court notice?';

      return `To narrow down the exact next step for your disputed traffic fine: first check whether the challan is still at the regular e-Challan grievance stage or has already been forwarded to a Virtual Court. If it is at the e-Challan stage, submitting a photo/GPS/toll-receipt mismatch on your state traffic portal is usually the quickest route; if a Virtual Court summons is listed, you can contest it there rather than paying online.

${focusedQ}

${docReminder}`;
    }

    const followUp = !hasNoticeOrRef
      ? 'Do you have the challan number or an SMS/photo of the notice, and does it show the date and place of the alleged violation?'
      : !hasDate || !hasLocation
        ? 'Which city or state issued it, and what date is shown on the challan?'
        : 'Are you looking to dispute it on the portal, or has a Virtual Court notice already been generated?';

    return `If you were fined for a traffic violation you believe you did not commit, do not ignore the challan — an unpaid challan can be forwarded to a Virtual Court or Magistrate court over time.

Here are practical steps you can take:
1. Check the challan details (vehicle number, date, time, location, and any camera photo) on your state traffic police or Parivahan e-Challan portal.
2. Save proof showing you were elsewhere or did not commit the violation (dashcam clips, GPS timeline, FASTag/toll receipts, or photos).
3. Raise a grievance on the state e-Challan portal if there is a clear mismatch, or contest it before the designated Traffic/Virtual Court if listed. Because fine amounts and portals vary by state, check the exact section on your challan or speak with a local advocate before any listed court date.

${followUp}

${docReminder}`;
  }

  // 3. Police notice / FIR / arrest
  if (
    effectiveQuery.includes('fir') ||
    effectiveQuery.includes('police') ||
    effectiveQuery.includes('arrest') ||
    effectiveQuery.includes('41a') ||
    effectiveQuery.includes('summon')
  ) {
    const alreadyGavePoliceSteps = priorAssistantMsgs.some((a) =>
      a.toLowerCase().includes('bnss 2023')
    );
    const urgentLine =
      /\b(arrest|detain|today|tomorrow|urgent|raid|custody|tonight)\b/i.test(effectiveQuery)
        ? '\n\nIf you face immediate detention or an urgent police summons, contact a qualified criminal advocate directly right away (or dial 112 in an emergency).'
        : '';

    if (alreadyGavePoliceSteps && (isRepeatedQuestion || isFollowUp)) {
      return `Building on what you shared: the most helpful immediate step is to keep a copy of any written notice, note the police station and investigating officer's name, and avoid missing any appearance date without consulting a criminal advocate first.${urgentLine}

Has a formal notice or FIR copy been shared with you yet, or is this still an informal call?

${docReminder}`;
    }

    const followUp = !hasNoticeOrRef
      ? 'Have you received a written notice (such as a Sec. 35(3) BNSS notice) or a copy of the FIR, and what date is mentioned on it?'
      : 'What stage is the matter at right now — inquiry, notice to appear, or already listed before a court?';

    return `For police notices or FIR-related matters under BNSS 2023:
- For offences punishable up to 7 years, police generally issue a Section 35(3) BNSS Notice of Appearance (formerly CrPC 41A) instead of routine arrest, and must record written reasons if arrest is necessary.
- You are entitled to a free copy of a recorded FIR (Section 173 BNSS).
- Where arrest is apprehended in a non-bailable offence, an advocate can apply for anticipatory bail before the Sessions Court or High Court under Section 482 BNSS.${urgentLine}

${followUp}

${docReminder}`;
  }

  // 4. Criminal breach of trust / cheating (BNS 316 / 318)
  if (
    effectiveQuery.includes('316') ||
    effectiveQuery.includes('318') ||
    effectiveQuery.includes('420') ||
    effectiveQuery.includes('406') ||
    effectiveQuery.includes('cheat') ||
    effectiveQuery.includes('trust') ||
    effectiveQuery.includes('fraud') ||
    effectiveQuery.includes('scam')
  ) {
    const followUp = !hasDate
      ? 'When did this transaction happen, and do you have written messages or bank transfer proofs?'
      : 'Have you already reported this to the bank, cyber portal (1930), or police?';

    return `Under the Bharatiya Nyaya Sanhita (BNS) 2023, financial deception or misappropriation is commonly examined under two distinct provisions:
- BNS Section 316 (Criminal Breach of Trust, replacing IPC 405–409): when property or money was entrusted for a specific purpose and later dishonestly misappropriated.
- BNS Section 318 (Cheating, replacing IPC 415–420): when dishonest deception existed from the start to induce someone to hand over money or property.

Keep payment proofs, chats, and any written agreement in chronological order so an advocate can assess whether civil recovery or a police complaint fits your facts.

${followUp}

${docReminder}`;
  }

  // 5. Cheque dishonour (NI Act 138)
  if (effectiveQuery.includes('cheque') || effectiveQuery.includes('138') || effectiveQuery.includes('bounce')) {
    const followUp = !hasDate
      ? 'What date was the bank dishonour memo issued, and have you sent a written demand notice yet?'
      : 'Has the 15-day payment window after your written demand notice expired?';

    return `For a dishonoured cheque under Sections 138 and 142 of the Negotiable Instruments Act:
1. A written demand notice must be sent to the drawer within 30 days of receiving the bank return memo.
2. After receiving that notice, the drawer has 15 days to pay.
3. If unpaid after those 15 days, a Magistrate complaint is generally due within 1 month under Section 142(1)(b).

Because these statutory deadlines are strict, verify the exact dates on your return memo and postal receipt with an advocate quickly.

${followUp}

${docReminder}`;
  }

  // 6. Rent / landlord / tenant / RERA / salary
  if (
    effectiveQuery.includes('rent') ||
    effectiveQuery.includes('landlord') ||
    effectiveQuery.includes('tenant') ||
    effectiveQuery.includes('deposit') ||
    effectiveQuery.includes('eviction') ||
    effectiveQuery.includes('rera')
  ) {
    const followUp = !hasLocation
      ? 'Which city or state is the property in, and do you have a written rent agreement or deposit receipt?'
      : 'Have you sent a written message or notice asking for the deposit or resolution yet?';

    return `For tenancy, security deposit, or property possession issues:
- Your written lease/rent agreement (or Agreement for Sale for builder delays under RERA Section 18) is the starting point for notice periods, deductions, and refund timelines.
- Put your request in writing (email/message or formal notice) listing the handover date, meter readings, and the exact amount owed, and keep move-out condition photos.

${followUp}

${docReminder}`;
  }

  if (
    effectiveQuery.includes('salary') ||
    effectiveQuery.includes('employer') ||
    effectiveQuery.includes('wages') ||
    effectiveQuery.includes('termination') ||
    effectiveQuery.includes('fired')
  ) {
    const followUp = !hasNoticeOrRef
      ? 'Do you have your appointment letter, salary slips, or written messages showing the unpaid months?'
      : 'Have you sent a written demand to HR/management yet, and are you still employed there?';

    return `For unpaid salary or employment disputes, start by preserving your appointment letter, pay slips, bank statements, attendance/work records, and any written communication with HR or management. Sending a clear written demand with the exact unpaid months and amount creates the paper trail needed before approaching a Labour Commissioner or an advocate.

${followUp}

${docReminder}`;
  }

  // 7. Honest conversational response for any other real question
  if (trimmedMessage) {
    const providerNote = options.externalProviderUnavailable
      ? '(Note: NYAYA’s configured external AI provider is currently unavailable, so the local guide is responding without guessing specific statutes or deadlines.)\n\n'
      : '';

    const oneQuestion = !hasDate || !hasLocation
      ? 'When and in which city/state did this happen?'
      : !hasNoticeOrRef
        ? 'Do you have any written notice, receipt, or reference number related to this?'
        : 'What specific outcome or next step are you hoping to clarify?';

    if (isRepeatedQuestion && priorAssistantMsgs.length > 0) {
      return `${providerNote}I see you're asking again for clearer direction on this. Without guessing statutes or deadlines that might not fit your exact facts, the single most useful detail to clarify next is: ${oneQuestion}

${docReminder}`;
    }

    const contextLead = isFollowUp && priorUserText
      ? `Continuing from what you shared earlier: `
      : '';

    return `${providerNote}${contextLead}To give you relevant practical steps without guessing laws, penalties, or deadlines that might not fit your situation, I need one quick detail first. For case-specific legal decisions or urgent deadlines, a qualified Bar Council advocate should review your facts directly.

${oneQuestion}

${docReminder}`;
  }

  return `Hello! Tell me what happened in your own words. You can upload a notice, challan, receipt, or agreement whenever you’re ready. Your draft stays private until you choose to share it.`;
}

// Client / Account Self-Service Data Export & Account Deletion
app.get('/api/account/export', authenticate, async (req, res) => {
  try {
    const profile = (await db.queryOne('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, auth_provider, email_verified, created_at FROM users WHERE id = ?', [req.user.id]));
    const drafts = await db.queryAll('SELECT * FROM client_drafts WHERE user_id = ?', [req.user.id]);
    const cases = await db.queryAll('SELECT * FROM cases WHERE client_id = ?', [req.user.id]);
    const documents = await db.queryAll('SELECT id, case_id, name, size, mime_type, extracted_text, is_shared, created_at FROM case_documents WHERE user_id = ?', [req.user.id]);
    const consultations = await db.queryAll('SELECT * FROM consultations WHERE client_id = ? OR advocate_id = ?', [req.user.id, req.user.id]);
    const notifications = await db.queryAll('SELECT * FROM notifications WHERE user_id = ?', [req.user.id]);

    res.setHeader('Content-Disposition', `attachment; filename="nyaya-export-${req.user.id}.json"`);
    return res.json({
      exportedAt: new Date().toISOString(),
      profile,
      drafts,
      cases,
      documents,
      consultations,
      notifications,
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to export account data.' } });
  }
});

app.delete('/api/account', authenticate, async (req, res) => {
  try {
    if (req.user.role === 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Admin accounts cannot self-delete via this endpoint.' },
      });
    }
    const activeCases = (await db.queryAll("SELECT id FROM cases WHERE client_id = ? AND status = 'COUNSEL_ASSIGNED'", [req.user.id]));
    if (activeCases.length > 0) {
      return res.status(409).json({
        success: false,
        error: { code: 'ACTIVE_MATTERS_EXIST', message: 'Complete or resolve active assigned cases before deleting your account.' },
      });
    }

    await db.withTransaction(async () => {
      await db.execute('DELETE FROM consultations WHERE client_id = ? OR advocate_id = ?', [req.user.id, req.user.id]);
      await db.execute('DELETE FROM case_documents WHERE user_id = ?', [req.user.id]);
      await db.execute('DELETE FROM quotations WHERE counsel_id = ?', [req.user.id]);
      await db.execute('DELETE FROM cases WHERE client_id = ?', [req.user.id]);
      await db.execute('DELETE FROM client_drafts WHERE user_id = ?', [req.user.id]);
      await db.execute('DELETE FROM notifications WHERE user_id = ?', [req.user.id]);
      await db.execute('DELETE FROM email_verification_tokens WHERE user_id = ?', [req.user.id]);
      await db.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [req.user.id]);
      await db.execute('DELETE FROM sessions WHERE user_id = ?', [req.user.id]);
      await db.execute('DELETE FROM users WHERE id = ?', [req.user.id]);
    });

    clearAuthCookies(res);
    return res.json({ success: true, message: 'Account and private drafts permanently deleted.' });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to delete account.' } });
  }
});

// Serve built frontend in production (non-Vercel standalone Node)
if (IS_PROD && !process.env.VERCEL) {
  const distDir = path.join(__dirname, '../dist');
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    logEvent('info', 'SERVER_STARTED', { port: PORT, env: IS_PROD ? 'production' : 'development' });
  });
}

export default app;
