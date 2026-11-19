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

const PUBLIC_APP_ORIGIN = process.env.PUBLIC_APP_ORIGIN || 'http://localhost:5173';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || PUBLIC_APP_ORIGIN)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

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
  if (!process.env.PUBLIC_APP_ORIGIN) {
    errors.push('PUBLIC_APP_ORIGIN must be explicitly configured in production.');
  }
  if (!process.env.ALLOWED_ORIGINS || ALLOWED_ORIGINS.length === 0) {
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
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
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
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', env: IS_PROD ? 'production' : 'development', uptimeSec: Math.round(process.uptime()) });
});

app.get('/api/ready', (_req, res) => {
  try {
    db.prepare('SELECT 1 AS ok').get();
    return res.json({
      status: 'ready',
      db: 'ok',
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
    .replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED-PHONE]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED-EMAIL]')
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, '[REDACTED-PAN]');
}

function recordAuditLog({ actorId, actorName, actorRole, action, targetType, targetId, reason }) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId('aud'),
    actorId,
    actorName,
    actorRole,
    action,
    targetType,
    targetId,
    reason || null
  );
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

function hasActiveAdminGrant(adminId, targetType, targetId) {
  const now = Date.now();
  const grant = db
    .prepare(
      'SELECT id FROM admin_access_grants WHERE admin_id = ? AND target_type = ? AND target_id = ? AND expires_at > ?'
    )
    .get(adminId, targetType, targetId, now);
  return Boolean(grant);
}

// Helper to hydrate cases with privacy-safe PII scoping & role-based field allowlisting
function hydrateCases(caseRows, viewerUser = null) {
  const getQuotes = db.prepare(`
    SELECT q.*, u.kyc_status as user_kyc_status
    FROM quotations q
    LEFT JOIN users u ON q.counsel_id = u.id
    WHERE q.case_id = ?
    ORDER BY q.created_at DESC
  `);
  const getDocs = db.prepare('SELECT * FROM case_documents WHERE case_id = ? ORDER BY created_at DESC');
  const getEscrow = db.prepare('SELECT * FROM escrow_transactions WHERE case_id = ?');
  const getClient = db.prepare('SELECT full_name FROM users WHERE id = ?');

  return caseRows.map((c) => {
    const client = getClient.get(c.client_id);
    const quoteRows = getQuotes.all(c.id);
    const acceptedQuote = quoteRows.find((q) => q.id === c.accepted_quote_id);

    const isOwner = Boolean(viewerUser && c.client_id === viewerUser.id);
    const isAdmin = Boolean(viewerUser && viewerUser.role === 'ADMIN');
    const isAdminExceptional = isAdmin && hasActiveAdminGrant(viewerUser.id, 'CASE', c.id);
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
      isVerified: (q.user_kyc_status || 'PENDING') === 'VERIFIED',
      isDemo: Boolean(q.is_demo),
      createdAt: q.created_at,
    }));

    // Routine Admin does NOT receive private case documents or full narratives
    const docs =
      isAdmin && !isAdminExceptional
        ? []
        : getDocs
            .all(c.id)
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

    const escrow = getEscrow.get(c.id);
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
  });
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

function revokeUserSessions(userId, reason = 'REVOKED') {
  const now = Date.now();
  db.transaction(() => {
    db.prepare('UPDATE sessions SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND revoked_at IS NULL').run(
      now,
      reason,
      userId
    );
    db.prepare(
      'UPDATE refresh_tokens SET revoked_at = ? WHERE session_id IN (SELECT id FROM sessions WHERE user_id = ?) AND revoked_at IS NULL'
    ).run(now, userId);
  })();
}

function revokeSessionById(sessionId, reason = 'REVOKED') {
  if (!sessionId) return;
  const now = Date.now();
  db.transaction(() => {
    db.prepare('UPDATE sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL').run(
      now,
      reason,
      sessionId
    );
    db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL').run(
      now,
      sessionId
    );
  })();
}

function createAppSession(res, user, { keepSignedIn = false, reauthAt = null } = {}) {
  const policy = getSessionPolicy(user.role, keepSignedIn);
  const now = Date.now();
  const sessionId = generateId('ses');
  const familyId = generateId('fam');
  const expiresAt = now + policy.maxLifetimeMs;
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const refreshHash = hashToken(refreshToken);

  db.transaction(() => {
    db.prepare(`
      INSERT INTO sessions (id, user_id, family_id, role, keep_signed_in, inactivity_ms, last_activity_at, expires_at, reauth_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessionId,
      user.id,
      familyId,
      user.role,
      policy.keepSignedIn ? 1 : 0,
      policy.inactivityMs,
      now,
      expiresAt,
      reauthAt !== null ? reauthAt : user.role === 'ADMIN' ? now : null,
      now
    );

    db.prepare(`
      INSERT INTO refresh_tokens (token_hash, session_id, family_id, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(refreshHash, sessionId, familyId, expiresAt, now);
  })();

  const accessToken = signAccessToken(user, sessionId, policy.accessTtlSec);
  setAuthCookies(res, {
    accessToken,
    accessTtlSec: policy.accessTtlSec,
    refreshToken,
    refreshRemainingMs: policy.maxLifetimeMs,
  });

  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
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

app.post('/api/auth/register', authLimiter, enforceHttpsInProd, (req, res) => {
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

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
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

    db.prepare(`
      INSERT INTO users (id, email, phone, password_hash, full_name, role, credential_id, institution, experience_years, kyc_status, auth_provider, email_verified, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'password', 0, 0)
    `).run(
      userId,
      email.toLowerCase(),
      phone?.trim() || null,
      passwordHash,
      fullName.trim(),
      role,
      credentialId?.trim() || null,
      institution?.trim() || null,
      experienceYears || 0,
      kycStatus
    );

    const newUser = db
      .prepare('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?')
      .get(userId);

    const rawVerifyToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawVerifyToken).digest('hex');
    const now = Date.now();
    db.prepare(`
      INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(generateId('evt'), userId, tokenHash, now + 24 * 60 * 60 * 1000, now);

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

app.post('/api/auth/verify-email', authLimiter, enforceHttpsInProd, (req, res) => {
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
    const row = db
      .prepare('SELECT * FROM email_verification_tokens WHERE token_hash = ? AND used_at IS NULL')
      .get(tokenHash);

    if (!row || row.expires_at < now) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Verification link or token is invalid or expired.' },
      });
    }

    db.transaction(() => {
      db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?').run(now, row.id);
      db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(row.user_id);
    })();

    const user = db
      .prepare('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?')
      .get(row.user_id);

    if (!user || user.is_disabled) {
      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_DISABLED', message: 'This account is disabled.' },
      });
    }

    const { token: sessionToken, session } = createAppSession(res, user, { keepSignedIn });
    return res.json({ success: true, token: sessionToken, user, session });
  } catch (err) {
    logEvent('error', 'VERIFY_EMAIL_ERROR', { message: err?.message });
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unable to verify email.' },
    });
  }
});

app.post('/api/auth/resend-verification', authLimiter, enforceHttpsInProd, (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email is required.' },
      });
    }
    const user = db.prepare('SELECT id, auth_provider, email_verified, is_disabled FROM users WHERE email = ?').get(email);
    if (!user || user.is_disabled || user.auth_provider !== 'password' || user.email_verified) {
      return res.json({
        success: true,
        message: 'If an unverified account exists for that email, a fresh verification token has been issued.',
      });
    }
    const rawVerifyToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawVerifyToken).digest('hex');
    const now = Date.now();
    db.prepare(`
      INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(generateId('evt'), user.id, tokenHash, now + 24 * 60 * 60 * 1000, now);

    return res.json({
      success: true,
      message: 'If an unverified account exists for that email, a fresh verification token has been issued.',
      ...(IS_PROD ? {} : { devVerificationToken: rawVerifyToken }),
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to resend verification.' } });
  }
});

app.post('/api/auth/forgot-password', authLimiter, enforceHttpsInProd, (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Email is required.' } });
    }
    const user = db.prepare('SELECT id, auth_provider, is_disabled FROM users WHERE email = ?').get(email);
    if (!user || user.is_disabled || user.auth_provider !== 'password') {
      return res.json({
        success: true,
        message: 'If a password account exists for that email, password reset instructions have been prepared.',
      });
    }
    const rawResetToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const now = Date.now();
    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(generateId('prt'), user.id, tokenHash, now + 60 * 60 * 1000, now);

    return res.json({
      success: true,
      message: 'If a password account exists for that email, password reset instructions have been prepared.',
      ...(IS_PROD ? {} : { devResetToken: rawResetToken }),
    });
  } catch {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to process password reset request.' } });
  }
});

app.post('/api/auth/reset-password', authLimiter, enforceHttpsInProd, (req, res) => {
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
    const row = db
      .prepare('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL')
      .get(tokenHash);

    if (!row || row.expires_at < now) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Reset token is invalid or expired.' },
      });
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    db.transaction(() => {
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(now, row.id);
      db.prepare('UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?').run(passwordHash, row.user_id);
      db.prepare("UPDATE sessions SET revoked_at = ?, revoke_reason = 'PASSWORD_RESET' WHERE user_id = ? AND revoked_at IS NULL").run(
        now,
        row.user_id
      );
    })();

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

app.post('/api/auth/login', authLimiter, enforceHttpsInProd, (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0]?.message || 'Valid email and password are required.' },
      });
    }

    const { email, password, keepSignedIn } = parsed.data;
    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());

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
    const { token, session } = createAppSession(res, safeUser, { keepSignedIn: Boolean(keepSignedIn) });

    return res.json({ success: true, token, user: safeUser, session });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Authentication failed.' },
    });
  }
});

app.post('/api/auth/refresh', enforceHttpsInProd, (req, res) => {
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
    const tokenRow = db.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?').get(tokenHash);
    if (!tokenRow) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Your session is no longer valid. Please sign in again.' },
      });
    }

    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(tokenRow.session_id);
    const now = Date.now();

    // Detect reuse of a rotated or revoked refresh token -> revoke entire token family!
    if (tokenRow.used_at || tokenRow.revoked_at || !session || session.revoked_at) {
      db.transaction(() => {
        db.prepare("UPDATE sessions SET revoked_at = ?, revoke_reason = 'REFRESH_TOKEN_REUSE' WHERE family_id = ? AND revoked_at IS NULL").run(
          now,
          tokenRow.family_id
        );
        db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL').run(
          now,
          tokenRow.family_id
        );
      })();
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
      revokeSessionById(session.id, 'MAX_LIFETIME_EXCEEDED');
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session reached its maximum lifetime. Please sign in again.' },
      });
    }

    if (now - session.last_activity_at > session.inactivity_ms) {
      revokeSessionById(session.id, 'INACTIVITY_TIMEOUT');
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session expired due to inactivity. Please sign in again.' },
      });
    }

    const user = db
      .prepare(
        'SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?'
      )
      .get(session.user_id);

    if (!user || user.is_disabled || user.role !== session.role) {
      revokeSessionById(session.id, user?.is_disabled ? 'ACCOUNT_DISABLED' : 'ROLE_CHANGED');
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

    db.transaction(() => {
      db.prepare('UPDATE refresh_tokens SET used_at = ? WHERE token_hash = ?').run(now, tokenHash);
      db.prepare(`
        INSERT INTO refresh_tokens (token_hash, session_id, family_id, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(newRefreshHash, session.id, session.family_id, session.expires_at, now);
      db.prepare('UPDATE sessions SET last_activity_at = ? WHERE id = ?').run(now, session.id);
    })();

    const accessToken = signAccessToken(user, session.id, policy.accessTtlSec);
    setAuthCookies(res, {
      accessToken,
      accessTtlSec: policy.accessTtlSec,
      refreshToken: newRefreshToken,
      refreshRemainingMs: remainingMs,
    });

    const updatedSession = db.prepare('SELECT * FROM sessions WHERE id = ?').get(session.id);
    return res.json({ success: true, user, session: formatSessionMeta(updatedSession) });
  } catch (err) {
    console.error('Refresh error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Could not refresh session.' },
    });
  }
});

app.post('/api/auth/logout', (req, res) => {
  try {
    const accessCookie = req.cookies?.nyaya_session;
    if (accessCookie) {
      const decoded = jwt.decode(accessCookie);
      if (decoded && typeof decoded === 'object' && decoded.sid) {
        revokeSessionById(decoded.sid, 'LOGOUT');
      }
    }
    const rawRefresh = req.cookies?.nyaya_refresh;
    if (rawRefresh) {
      const row = db.prepare('SELECT session_id FROM refresh_tokens WHERE token_hash = ?').get(hashToken(rawRefresh));
      if (row?.session_id) {
        revokeSessionById(row.session_id, 'LOGOUT');
      }
    }
  } catch {}
  clearAuthCookies(res);
  return res.json({ success: true });
});

app.get('/api/auth/me', authenticate, (req, res) => {
  return res.json({ success: true, user: req.user, session: formatSessionMeta(req.session) });
});

app.post('/api/auth/reauth', authLimiter, enforceHttpsInProd, authenticate, requireRole('ADMIN'), (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Administrator password is required.' },
      });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect administrator password.' },
      });
    }

    // Regenerate session identifier after privilege confirmation
    revokeSessionById(req.session.id, 'REAUTH_ROTATED');
    const { password_hash, google_sub, ...safeUser } = userRow;
    const { session } = createAppSession(res, safeUser, { keepSignedIn: false, reauthAt: Date.now() });
    return res.json({ success: true, user: safeUser, session });
  } catch (err) {
    console.error('Reauth error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Reauthentication failed.' },
    });
  }
});

app.post('/api/auth/change-password', authLimiter, enforceHttpsInProd, authenticate, (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Current password and a new password (min 8 characters) are required.' },
      });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!userRow || userRow.auth_provider === 'google' || !bcrypt.compareSync(currentPassword, userRow.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect.' },
      });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user.id);
    revokeUserSessions(req.user.id, 'PASSWORD_CHANGE');

    const { password_hash, google_sub, ...safeUser } = userRow;
    const { session } = createAppSession(res, safeUser, {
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

app.get('/api/auth/google/status', (_req, res) => {
  return res.json({
    configured: isGoogleConfigured(),
    scopes: ['openid', 'email', 'profile'],
  });
});

app.get('/api/auth/google/start', authLimiter, enforceHttpsInProd, (req, res) => {
  const returnTo = sanitizeReturnTo(req.query.returnTo);
  if (!isGoogleConfigured()) {
    return res.redirect(`${PUBLIC_APP_ORIGIN}${returnTo}?auth_error=google_not_configured`);
  }

  const mode = req.query.mode === 'register' ? 'register' : 'login';
  const requestedRole = String(req.query.role || 'CLIENT');
  const safeRole = ['CLIENT', 'ADVOCATE', 'STUDENT_INTERN'].includes(requestedRole) ? requestedRole : 'CLIENT';
  const keepSignedIn = req.query.keepSignedIn === 'true' || req.query.keepSignedIn === '1' ? 1 : 0;

  // Clean expired OAuth states
  db.prepare('DELETE FROM oauth_states WHERE expires_at < ?').run(Date.now());

  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = createCodeChallenge(codeVerifier);
  const expiresAt = Date.now() + 10 * 60 * 1000;

  db.prepare(`
    INSERT INTO oauth_states (state, code_verifier, mode, role, return_to, credential_id, institution, experience_years, keep_signed_in, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    state,
    codeVerifier,
    mode,
    safeRole,
    returnTo,
    typeof req.query.credentialId === 'string' ? req.query.credentialId.trim().slice(0, 100) : null,
    typeof req.query.institution === 'string' ? req.query.institution.trim().slice(0, 150) : null,
    Number.parseInt(String(req.query.experienceYears || '0'), 10) || 0,
    keepSignedIn,
    expiresAt
  );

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

    const storedState = db.prepare('SELECT * FROM oauth_states WHERE state = ?').get(state);
    db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);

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
    const existingBySub = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(googleSub);
    if (existingBySub) {
      if (existingBySub.role === 'ADMIN') {
        return redirectError(storedState.return_to, 'admin_google_blocked');
      }
      if (existingBySub.is_disabled) {
        return redirectError(storedState.return_to, 'account_disabled');
      }
      const { password_hash, google_sub, ...safeUser } = existingBySub;
      createAppSession(res, safeUser, { keepSignedIn: Boolean(storedState.keep_signed_in) });
      return res.redirect(`${PUBLIC_APP_ORIGIN}${sanitizeReturnTo(storedState.return_to)}`);
    }

    // 2. Existing email account without verified Google link -> require password confirmation first!
    const existingByEmail = db.prepare('SELECT * FROM users WHERE email = ?').get(googleEmail);
    if (existingByEmail) {
      if (existingByEmail.role === 'ADMIN') {
        return redirectError(storedState.return_to, 'admin_google_blocked');
      }
      if (existingByEmail.is_disabled) {
        return redirectError(storedState.return_to, 'account_disabled');
      }
      db.prepare('DELETE FROM pending_google_links WHERE expires_at < ?').run(Date.now());
      const linkToken = crypto.randomBytes(24).toString('hex');
      db.prepare(`
        INSERT INTO pending_google_links (link_token, user_id, google_sub, google_email, expires_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(linkToken, existingByEmail.id, googleSub, googleEmail, Date.now() + 10 * 60 * 1000);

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

    db.prepare(`
      INSERT INTO users (
        id, email, phone, password_hash, full_name, role, credential_id, institution,
        experience_years, kyc_status, google_sub, auth_provider, email_verified, is_demo
      )
      VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'google', 1, 0)
    `).run(
      userId,
      googleEmail,
      nonLoginHash,
      googleName,
      serverRole,
      storedState.credential_id || null,
      storedState.institution || null,
      storedState.experience_years || 0,
      kycStatus,
      googleSub
    );

    const newUser = db
      .prepare('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?')
      .get(userId);

    createAppSession(res, newUser, { keepSignedIn: Boolean(storedState.keep_signed_in) });
    return res.redirect(`${PUBLIC_APP_ORIGIN}${sanitizeReturnTo(storedState.return_to)}`);
  } catch (err) {
    console.error('Google OAuth callback error:', err?.message || err);
    return redirectError('/', 'google_failed');
  }
});

app.get('/api/auth/google/pending-link/:linkToken', authLimiter, (req, res) => {
  db.prepare('DELETE FROM pending_google_links WHERE expires_at < ?').run(Date.now());
  const row = db
    .prepare('SELECT google_email, expires_at FROM pending_google_links WHERE link_token = ?')
    .get(req.params.linkToken);

  if (!row || row.expires_at < Date.now()) {
    return res.status(404).json({
      success: false,
      error: { code: 'LINK_EXPIRED', message: 'Account-linking session expired. Please try again.' },
    });
  }

  return res.json({ success: true, maskedEmail: maskEmailAddress(row.google_email) });
});

app.post('/api/auth/google/link', authLimiter, enforceHttpsInProd, (req, res) => {
  try {
    const { linkToken, password, keepSignedIn } = req.body || {};
    if (!linkToken || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Password confirmation is required to link your Google account.' },
      });
    }

    db.prepare('DELETE FROM pending_google_links WHERE expires_at < ?').run(Date.now());
    const pending = db.prepare('SELECT * FROM pending_google_links WHERE link_token = ?').get(linkToken);
    if (!pending || pending.expires_at < Date.now()) {
      return res.status(400).json({
        success: false,
        error: { code: 'LINK_EXPIRED', message: 'Linking request expired. Please start Google sign-in again.' },
      });
    }

    const existingUser = db.prepare('SELECT * FROM users WHERE id = ?').get(pending.user_id);
    if (!existingUser || existingUser.role === 'ADMIN' || existingUser.is_disabled || !bcrypt.compareSync(password, existingUser.password_hash)) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect password for the existing account.' },
      });
    }

    db.transaction(() => {
      db.prepare("UPDATE users SET google_sub = ?, auth_provider = 'linked', email_verified = 1 WHERE id = ?").run(
        pending.google_sub,
        existingUser.id
      );
      db.prepare('DELETE FROM pending_google_links WHERE link_token = ?').run(linkToken);
    })();

    const updatedUser = db
      .prepare('SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?')
      .get(existingUser.id);

    const { token, session } = createAppSession(res, updatedUser, { keepSignedIn: Boolean(keepSignedIn) });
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

app.get('/api/cases', authenticate, (req, res) => {
  try {
    const { role, id: userId } = req.user;
    let rows = [];

    if (role === 'CLIENT') {
      rows = db.prepare('SELECT * FROM cases WHERE client_id = ? ORDER BY created_at DESC').all(userId);
    } else if (role === 'ADVOCATE') {
      const candidateRows = db
        .prepare(`
          SELECT DISTINCT c.* FROM cases c
          LEFT JOIN quotations q ON c.id = q.case_id
          WHERE (c.status = 'OPEN_FOR_QUOTES' AND c.is_moderated_hidden = 0) OR q.counsel_id = ?
          ORDER BY c.created_at DESC
        `)
        .all(userId);
      rows = candidateRows.filter((c) => {
        const hasMyQuote = db
          .prepare('SELECT 1 FROM quotations WHERE case_id = ? AND counsel_id = ?')
          .get(c.id, userId);
        if (hasMyQuote) return true;
        if (c.visibility !== 'SELECTED') return true;
        const targets = JSON.parse(c.target_advocate_ids || '[]');
        return Array.isArray(targets) && targets.includes(userId);
      });
    } else if (role === 'STUDENT_INTERN') {
      rows = db
        .prepare(`
          SELECT DISTINCT c.* FROM cases c
          LEFT JOIN quotations q ON c.id = q.case_id
          WHERE (c.status = 'OPEN_FOR_QUOTES' AND c.is_moderated_hidden = 0 AND c.research_eligible = 1 AND c.visibility = 'ALL_ELIGIBLE')
             OR q.counsel_id = ?
          ORDER BY c.created_at DESC
        `)
        .all(userId);
    } else if (role === 'ADMIN') {
      rows = db.prepare('SELECT * FROM cases ORDER BY created_at DESC').all();
    }

    return res.json({ success: true, cases: hydrateCases(rows, req.user) });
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

app.post('/api/cases', authenticate, requireRole('CLIENT'), (req, res) => {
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

    const insertTx = db.transaction(() => {
      db.prepare(`
        INSERT INTO cases (
          id, client_id, title, client_city, domain, summary, full_narrative,
          statutory_citations, complexity, incident_date, urgency, pii_redacted,
          consent_accepted, visibility, target_advocate_ids, research_eligible, is_demo, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0, 'OPEN_FOR_QUOTES')
      `).run(
        caseId,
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
        researchEligible ? 1 : 0
      );

      if (documentIds.length > 0) {
        const attachStmt = db.prepare('UPDATE case_documents SET case_id = ?, is_shared = 1 WHERE id = ? AND user_id = ?');
        for (const docId of documentIds) {
          attachStmt.run(caseId, docId, req.user.id);
        }
      }
    });

    insertTx();

    const createdRow = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
    return res.status(201).json({ success: true, case: hydrateCases([createdRow], req.user)[0] });
  } catch (err) {
    console.error('Create case error:', err?.message || err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to publish case.' } });
  }
});

// Delete unassigned draft/open case (Owner or Admin)
app.delete('/api/cases/:id', authenticate, requireRole('CLIENT', 'ADMIN'), (req, res) => {
  try {
    const targetCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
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

    db.prepare('DELETE FROM cases WHERE id = ?').run(req.params.id);
    if (req.user.role === 'ADMIN') {
      recordAuditLog({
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
app.get('/api/documents', authenticate, (req, res) => {
  try {
    const rows = db
      .prepare(`
        SELECT d.id, d.case_id, d.name, d.size, d.mime_type, d.extracted_text, d.word_count,
               d.risk_score, d.preview_snippet, d.is_shared, d.created_at, c.title as case_title
        FROM case_documents d
        LEFT JOIN cases c ON d.case_id = c.id
        WHERE d.user_id = ?
        ORDER BY d.created_at DESC
      `)
      .all(req.user.id);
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
app.patch('/api/documents/:id', authenticate, (req, res) => {
  try {
    const doc = db.prepare('SELECT * FROM case_documents WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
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
        const ownedCase = db.prepare('SELECT id FROM cases WHERE id = ? AND client_id = ?').get(caseId, req.user.id);
        if (!ownedCase) {
          return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
        }
        nextCaseId = ownedCase.id;
      }
    }

    db.prepare('UPDATE case_documents SET name = ?, case_id = ? WHERE id = ? AND user_id = ?').run(
      nextName,
      nextCaseId,
      doc.id,
      req.user.id
    );
    return res.json({ success: true, id: doc.id, name: nextName, caseId: nextCaseId });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to update document.' } });
  }
});

// Authorized document text download (Owner OR assigned counsel on explicitly shared doc)
app.get('/api/documents/:id/download', authenticate, (req, res) => {
  try {
    const doc = db.prepare('SELECT * FROM case_documents WHERE id = ?').get(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }
    let authorized = doc.user_id === req.user.id;
    if (!authorized && doc.case_id && doc.is_shared) {
      const parentCase = db.prepare('SELECT accepted_quote_id FROM cases WHERE id = ?').get(doc.case_id);
      if (parentCase?.accepted_quote_id) {
        const q = db.prepare('SELECT counsel_id FROM quotations WHERE id = ?').get(parentCase.accepted_quote_id);
        if (q?.counsel_id === req.user.id) authorized = true;
      }
    }
    if (!authorized) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.name)}.txt"`);
    return res.send(doc.extracted_text || '');
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to download document.' } });
  }
});

// Delete owner-only document (Privacy control)
app.delete('/api/documents/:id', authenticate, (req, res) => {
  try {
    const doc = db.prepare('SELECT * FROM case_documents WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } });
    }
    if (doc.case_id) {
      const parentCase = db.prepare('SELECT status FROM cases WHERE id = ?').get(doc.case_id);
      if (parentCase && parentCase.status !== 'OPEN_FOR_QUOTES') {
        return res.status(409).json({
          success: false,
          error: { code: 'DOC_LOCKED', message: 'Cannot remove evidence attached to an active or completed consultation.' },
        });
      }
    }

    db.prepare('DELETE FROM case_documents WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    return res.json({ success: true, deletedId: req.params.id });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to remove document.' } });
  }
});

// Personal Profile (Self-only read & edit; allowlisted fields)
app.get('/api/profile/me', authenticate, (req, res) => {
  const row = db
    .prepare(
      `SELECT id, email, phone, full_name, role, credential_id, institution, experience_years,
              kyc_status, rejection_reason, city, jurisdiction, bio, practice_areas, languages,
              consultation_types, consultation_fee, availability, service_scope, exclusions, is_public_listed
       FROM users WHERE id = ?`
    )
    .get(req.user.id);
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

app.patch('/api/profile/me', authenticate, (req, res) => {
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

      db.prepare(`
        UPDATE users SET
          full_name = ?, phone = ?, city = COALESCE(?, city),
          jurisdiction = COALESCE(?, jurisdiction), bio = COALESCE(?, bio),
          practice_areas = COALESCE(?, practice_areas), languages = COALESCE(?, languages),
          consultation_types = COALESCE(?, consultation_types), consultation_fee = COALESCE(?, consultation_fee),
          availability = COALESCE(?, availability), service_scope = COALESCE(?, service_scope),
          exclusions = COALESCE(?, exclusions), is_public_listed = COALESCE(?, is_public_listed)
        WHERE id = ?
      `).run(
        fullName, phone, city, jurisdiction, bio, practiceAreas, languages,
        consultationTypes, consultationFee, availability, serviceScope, exclusions, isPublicListed, req.user.id
      );
    } else {
      // Clients, Students, and Admins cannot publicly list their profile
      db.prepare('UPDATE users SET full_name = ?, phone = ?, city = COALESCE(?, city), is_public_listed = 0 WHERE id = ?').run(
        fullName, phone, city, req.user.id
      );
    }

    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to update profile.' } });
  }
});

// Approved Public Advocate Directory (Strictly allowlisted public fields only; no email/phone/rating)
app.get('/api/advocates', authenticate, (_req, res) => {
  try {
    const rows = db
      .prepare(`
        SELECT id, full_name, credential_id, institution, experience_years, city, jurisdiction,
               bio, practice_areas, languages, consultation_types, consultation_fee, availability,
               service_scope, exclusions
        FROM users
        WHERE role = 'ADVOCATE' AND kyc_status = 'VERIFIED' AND is_disabled = 0 AND is_public_listed = 1
        ORDER BY experience_years DESC
      `)
      .all();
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
app.get('/api/consultations', authenticate, (req, res) => {
  try {
    let rows = [];
    if (req.user.role === 'CLIENT') {
      rows = db.prepare('SELECT * FROM consultations WHERE client_id = ? ORDER BY created_at DESC').all(req.user.id);
    } else if (req.user.role === 'ADVOCATE') {
      rows = db.prepare('SELECT * FROM consultations WHERE advocate_id = ? ORDER BY created_at DESC').all(req.user.id);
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

function createNotification(userId, category, title, detail) {
  if (!userId) return;
  try {
    db.prepare(`
      INSERT INTO notifications (id, user_id, category, title, detail, read, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(generateId('ntf'), userId, category, String(title).slice(0, 160), String(detail).slice(0, 400), Date.now());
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

app.post('/api/consultations', authenticate, requireRole('CLIENT'), (req, res) => {
  try {
    const { advocateId, caseId, caseTitle, dateIso, localTime, type } = req.body || {};
    const adv = db
      .prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'ADVOCATE' AND kyc_status = 'VERIFIED' AND is_disabled = 0")
      .get(advocateId);
    if (!adv) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Verified advocate not found.' } });
    }

    let verifiedCaseId = null;
    let resolvedCaseTitle =
      typeof caseTitle === 'string' && caseTitle.trim()
        ? caseTitle.trim().slice(0, 200)
        : 'Consultation request';

    if (caseId) {
      const ownedCase = db.prepare('SELECT id, client_id, title FROM cases WHERE id = ?').get(String(caseId));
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

    const conflict = db
      .prepare(
        "SELECT id FROM consultations WHERE advocate_id = ? AND date_iso = ? AND local_time = ? AND status IN ('SCHEDULED', 'CONFIRMED', 'RESCHEDULED')"
      )
      .get(adv.id, chosenDate, chosenTime);
    if (conflict) {
      return res.status(409).json({
        success: false,
        error: { code: 'SLOT_CONFLICT', message: 'The advocate already has a consultation at that date and time.' },
      });
    }

    const id = generateId('con');
    db.prepare(`
      INSERT INTO consultations (id, case_id, case_title, client_id, advocate_id, advocate_name, date_iso, local_time, type, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')
    `).run(
      id,
      verifiedCaseId,
      resolvedCaseTitle,
      req.user.id,
      adv.id,
      adv.full_name,
      chosenDate,
      chosenTime,
      chosenType || 'Video'
    );

    createNotification(
      adv.id,
      'consultation',
      'New consultation request',
      `${req.user.full_name} requested a ${chosenType || 'Video'} consultation on ${chosenDate} (${chosenTime}).`
    );
    createNotification(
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

app.patch('/api/consultations/:id', authenticate, (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM consultations WHERE id = ?').get(req.params.id);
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
      const conflict = db
        .prepare(
          "SELECT id FROM consultations WHERE id != ? AND advocate_id = ? AND date_iso = ? AND local_time = ? AND status IN ('SCHEDULED', 'CONFIRMED', 'RESCHEDULED')"
        )
        .get(row.id, row.advocate_id, nextDate, nextTime);
      if (conflict) {
        return res.status(409).json({
          success: false,
          error: { code: 'SLOT_CONFLICT', message: 'That date and time slot is already booked.' },
        });
      }
    }

    db.prepare('UPDATE consultations SET status = ?, date_iso = ?, local_time = ? WHERE id = ?').run(
      nextStatus,
      nextDate,
      nextTime,
      row.id
    );

    const otherPartyId = req.user.id === row.client_id ? row.advocate_id : row.client_id;
    if (nextStatus !== row.status) {
      createNotification(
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
app.get('/api/notifications', authenticate, (req, res) => {
  const rows = db
    .prepare('SELECT id, category, title, detail, read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.user.id);
  return res.json({
    success: true,
    notifications: rows.map((n) => ({ ...n, read: Boolean(n.read) })),
  });
});

app.patch('/api/notifications/:id/read', authenticate, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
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

app.post('/api/cases/:id/quotes', authenticate, requireRole('ADVOCATE', 'STUDENT_INTERN'), (req, res) => {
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

    const targetCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
    if (!targetCase) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
    }
    if (targetCase.is_moderated_hidden) {
      return res.status(403).json({
        success: false,
        error: { code: 'CASE_MODERATED', message: 'This case is currently hidden by moderation and cannot receive proposals.' },
      });
    }
    if (targetCase.status !== 'OPEN_FOR_QUOTES') {
      return res.status(409).json({
        success: false,
        error: { code: 'CASE_CLOSED', message: 'This case is no longer open for proposals.' },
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

    const existingQuote = db
      .prepare('SELECT id FROM quotations WHERE case_id = ? AND counsel_id = ?')
      .get(caseId, req.user.id);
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

    db.prepare(`
      INSERT INTO quotations (id, case_id, counsel_id, counsel_name, counsel_type, bar_or_college, experience_years, proposed_fee, turnaround_days, scope_of_work, exclusions, cover_note, status, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `).run(
      quoteId,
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
      req.user.is_demo ? 1 : 0
    );

    const createdQuote = db.prepare('SELECT * FROM quotations WHERE id = ?').get(quoteId);
    createNotification(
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

// Client accepts proposal -> Atomic Transaction Locks Case + Logs Demo Escrow + Unlocks Consultation Room
app.post('/api/quotes/:id/accept', authenticate, requireRole('CLIENT'), (req, res) => {
  try {
    const quoteId = req.params.id;

    const acceptTx = db.transaction(() => {
      const quote = db.prepare('SELECT * FROM quotations WHERE id = ?').get(quoteId);
      if (!quote) {
        throw { status: 404, code: 'NOT_FOUND', message: 'Proposal not found.' };
      }

      const targetCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(quote.case_id);
      if (!targetCase || targetCase.client_id !== req.user.id) {
        throw { status: 403, code: 'FORBIDDEN', message: 'You do not own this case.' };
      }

      if (targetCase.status !== 'OPEN_FOR_QUOTES') {
        throw { status: 409, code: 'CASE_ALREADY_ASSIGNED', message: 'Case already assigned.' };
      }

      db.prepare("UPDATE quotations SET status = 'ACCEPTED' WHERE id = ?").run(quoteId);
      db.prepare("UPDATE quotations SET status = 'REJECTED' WHERE case_id = ? AND id != ?").run(targetCase.id, quoteId);
      db.prepare("UPDATE cases SET status = 'COUNSEL_ASSIGNED', accepted_quote_id = ? WHERE id = ?").run(quoteId, targetCase.id);

      const platformFee = Math.round(quote.proposed_fee * 0.1);
      const counselPayout = quote.proposed_fee - platformFee;
      let escrowId = null;

      if (ENABLE_DEMO_PAYMENTS) {
        escrowId = generateId('esc');
        db.prepare(`
          INSERT INTO escrow_transactions (id, case_id, quotation_id, client_id, counsel_id, amount, platform_fee, counsel_payout, status, is_demo, note)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'HELD_IN_ESCROW', 1, 'Demo Escrow Simulation — no real payment card/UPI processed')
        `).run(escrowId, targetCase.id, quoteId, req.user.id, quote.counsel_id, quote.proposed_fee, platformFee, counselPayout);
      }

      createNotification(
        quote.counsel_id,
        'proposal',
        `Proposal accepted on "${targetCase.title}"`,
        `${req.user.full_name} selected your proposal. Private consultation workspace is now open.`
      );
      createNotification(
        req.user.id,
        'case',
        `Selected ${quote.counsel_name} for "${targetCase.title}"`,
        ENABLE_DEMO_PAYMENTS
          ? 'Proposal selected (demo ledger recorded; no live payment processed).'
          : 'Proposal selected. Payments are currently disabled; arrange fee terms directly with your counsel.'
      );

      return { escrowId, caseId: targetCase.id };
    });

    const result = acceptTx();
    const updatedCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(result.caseId);

    return res.json({
      success: true,
      message: ENABLE_DEMO_PAYMENTS
        ? 'Proposal selected and demo escrow recorded. Consultation room unlocked.'
        : 'Proposal selected. Consultation room unlocked (online payments disabled in this environment).',
      escrowId: result.escrowId,
      paymentsEnabled: ENABLE_DEMO_PAYMENTS,
      case: hydrateCases([updatedCase], req.user)[0],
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

function authorizeConsultationRoom(user, caseId) {
  const targetCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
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

  const acceptedQuote = db.prepare('SELECT * FROM quotations WHERE id = ?').get(targetCase.accepted_quote_id);
  const hasExceptionalGrant = user.role === 'ADMIN' && hasActiveAdminGrant(user.id, 'CASE', caseId);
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

app.get('/api/cases/:id/room', authenticate, (req, res) => {
  const authCheck = authorizeConsultationRoom(req.user, req.params.id);
  if (!authCheck.allowed) {
    return res.status(authCheck.status).json({
      success: false,
      error: { code: authCheck.code, message: authCheck.message },
    });
  }

  const msgs = db
    .prepare('SELECT * FROM consultation_messages WHERE case_id = ? ORDER BY created_at ASC')
    .all(req.params.id);

  return res.json({
    success: true,
    case: hydrateCases([authCheck.targetCase], req.user)[0],
    messages: msgs,
  });
});

app.post('/api/cases/:id/room/messages', authenticate, (req, res) => {
  const authCheck = authorizeConsultationRoom(req.user, req.params.id);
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
  db.prepare(`
    INSERT INTO consultation_messages (id, case_id, sender_id, sender_name, sender_role, content)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(msgId, req.params.id, req.user.id, req.user.full_name, req.user.role, content);

  const saved = db.prepare('SELECT * FROM consultation_messages WHERE id = ?').get(msgId);
  return res.status(201).json({ success: true, message: saved });
});

app.post('/api/cases/:id/complete', authenticate, requireRole('CLIENT', 'ADMIN'), (req, res) => {
  try {
    const caseId = req.params.id;
    const targetCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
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

    db.transaction(() => {
      db.prepare("UPDATE cases SET status = 'COMPLETED' WHERE id = ?").run(caseId);
      if (ENABLE_DEMO_PAYMENTS) {
        db.prepare("UPDATE escrow_transactions SET status = 'RELEASED', note = 'Marked complete; demo ledger updated' WHERE case_id = ?").run(caseId);
      }
      recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: ENABLE_DEMO_PAYMENTS ? 'CASE_COMPLETED_DEMO_ESCROW_RELEASED' : 'CASE_COMPLETED',
        targetType: 'CASE',
        targetId: caseId,
        reason: 'Case marked completed after consultation/research delivery.',
      });
    })();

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

app.get('/api/admin/overview', authenticate, requireRole('ADMIN'), (req, res) => {
  try {
    // Routine Admin overview uses privacy-safe operational metadata only (hydrateCases strips narratives/docs)
    const allCases = hydrateCases(db.prepare('SELECT * FROM cases ORDER BY created_at DESC').all(), req.user);
    const users = db
      .prepare('SELECT id, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, is_disabled, is_demo, created_at FROM users ORDER BY created_at DESC')
      .all();
    const escrows = db.prepare('SELECT * FROM escrow_transactions ORDER BY created_at DESC').all().map(formatEscrowRow);
    const auditLogs = db
      .prepare('SELECT id, actor_id as actorId, actor_name as actorName, actor_role as actorRole, action, target_type as targetType, target_id as targetId, reason, created_at as createdAt FROM audit_logs ORDER BY created_at DESC LIMIT 100')
      .all();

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
app.patch('/api/admin/cases/:caseId/moderate', authenticate, requireRole('ADMIN'), requireAdminReauth, (req, res) => {
  try {
    const { hidden, reason } = req.body || {};
    if (typeof hidden !== 'boolean' || !reason || String(reason).trim().length < 5) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Moderation state and a written reason (min 5 characters) are required.' },
      });
    }
    const target = db.prepare('SELECT id FROM cases WHERE id = ?').get(req.params.caseId);
    if (!target) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Case not found.' } });
    }
    db.transaction(() => {
      db.prepare('UPDATE cases SET is_moderated_hidden = ?, moderation_note = ? WHERE id = ?').run(
        hidden ? 1 : 0,
        String(reason).trim(),
        target.id
      );
      recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: hidden ? 'CASE_MODERATION_HIDDEN' : 'CASE_MODERATION_RESTORED',
        targetType: 'CASE',
        targetId: target.id,
        reason: String(reason).trim(),
      });
    })();
    return res.json({ success: true, caseId: target.id, isModeratedHidden: hidden });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Moderation update failed.' } });
  }
});

// Exceptional Support Access (15-minute time-limited, reason-coded, reauthenticated, audited)
app.post('/api/admin/exceptional-access', authenticate, requireRole('ADMIN'), requireAdminReauth, (req, res) => {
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
    const targetCase = db.prepare('SELECT id FROM cases WHERE id = ?').get(targetId);
    if (!targetCase) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Target case not found.' } });
    }
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000; // 15 minutes max
    const grantId = generateId('grant');

    db.transaction(() => {
      db.prepare(`
        INSERT INTO admin_access_grants (id, admin_id, target_type, target_id, reason, expires_at, created_at)
        VALUES (?, ?, 'CASE', ?, ?, ?, ?)
      `).run(grantId, req.user.id, targetCase.id, String(reason).trim(), expiresAt, now);

      recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: 'EXCEPTIONAL_SUPPORT_ACCESS_GRANTED',
        targetType: 'CASE',
        targetId: targetCase.id,
        reason: `${String(reason).trim()} (15m window)`,
      });
    })();

    return res.status(201).json({ success: true, grantId, expiresAt });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to grant exceptional access.' } });
  }
});

app.patch('/api/admin/kyc/:userId/verify', authenticate, requireRole('ADMIN'), requireAdminReauth, (req, res) => {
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

    const user = db.prepare('SELECT id, full_name, role FROM users WHERE id = ?').get(req.params.userId);
    if (!user) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } });
    }

    const finalReason = status === 'REJECTED' ? reason.trim() : reason?.trim() || 'Credentials reviewed and verified by Admin.';

    db.transaction(() => {
      db.prepare('UPDATE users SET kyc_status = ?, rejection_reason = ? WHERE id = ?').run(
        status,
        status === 'REJECTED' ? finalReason : null,
        req.params.userId
      );
      recordAuditLog({
        actorId: req.user.id,
        actorName: req.user.full_name,
        actorRole: req.user.role,
        action: `KYC_${status}`,
        targetType: 'USER',
        targetId: req.params.userId,
        reason: finalReason,
      });
    })();

    return res.json({ success: true, userId: req.params.userId, kyc_status: status, rejection_reason: status === 'REJECTED' ? finalReason : null });
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

app.post('/api/admin/escrow/:caseId/action', authenticate, requireRole('ADMIN'), requireAdminReauth, (req, res) => {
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

    const escrow = db.prepare('SELECT * FROM escrow_transactions WHERE case_id = ?').get(req.params.caseId);
    if (!escrow) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Escrow record not found.' } });
    }

    const newStatus = action === 'RELEASE' ? 'RELEASED' : action === 'DISPUTE' ? 'DISPUTED' : 'REFUNDED';
    db.transaction(() => {
      db.prepare('UPDATE escrow_transactions SET status = ?, note = ? WHERE case_id = ?').run(
        newStatus,
        reason.trim(),
