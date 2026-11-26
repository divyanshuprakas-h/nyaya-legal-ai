import jwt from 'jsonwebtoken';
import db from '../db.js';

export const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
        throw new Error('JWT_SECRET environment variable must be set in production.');
      })()
    : 'nyaya_jwt_dev_secret_2026_strict');

export const ADMIN_REAUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes for sensitive admin actions

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Verifies HttpOnly session cookie (nyaya_session) or Bearer JWT, validates the
 * server-side session record (revocation, inactivity timeout, max lifetime),
 * and hydrates req.user + req.session from SQLite.
 */
export function authenticate(req, res, next) {
  try {
    let token = req.cookies?.nyaya_session || null;
    let usedCookie = Boolean(token);

    if (!token) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
        usedCookie = false;
      }
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' },
      });
    }

    // CSRF protection for cookie-authenticated state-changing requests
    if (usedCookie && !SAFE_METHODS.has(req.method)) {
      const csrfCookie = req.cookies?.nyaya_csrf;
      const csrfHeader = req.headers['x-csrf-token'];
      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
        return res.status(403).json({
          success: false,
          error: { code: 'CSRF_INVALID', message: 'Security check failed. Please refresh and try again.' },
        });
      }
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const now = Date.now();

    if (!decoded.sid) {
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Session is no longer valid. Please sign in again.' },
      });
    }

    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(decoded.sid);
    if (!session || session.user_id !== decoded.id) {
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Session is no longer valid. Please sign in again.' },
      });
    }

    if (session.revoked_at) {
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Your session was signed out or revoked. Please sign in again.' },
      });
    }

    if (now > session.expires_at) {
      db.prepare("UPDATE sessions SET revoked_at = ?, revoke_reason = 'MAX_LIFETIME_EXCEEDED' WHERE id = ? AND revoked_at IS NULL").run(
        now,
        session.id
      );
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session reached its maximum lifetime. Please sign in again.' },
      });
    }

    if (now - session.last_activity_at > session.inactivity_ms) {
      db.prepare("UPDATE sessions SET revoked_at = ?, revoke_reason = 'INACTIVITY_TIMEOUT' WHERE id = ? AND revoked_at IS NULL").run(
        now,
        session.id
      );
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Your session expired due to inactivity. Please sign in again.' },
      });
    }

    const user = db
      .prepare(
        'SELECT id, email, phone, full_name, role, credential_id, institution, experience_years, kyc_status, rejection_reason, auth_provider, email_verified, is_demo, is_disabled FROM users WHERE id = ?'
      )
      .get(decoded.id);

    if (!user || user.is_disabled) {
      db.prepare("UPDATE sessions SET revoked_at = ?, revoke_reason = 'ACCOUNT_DISABLED' WHERE id = ? AND revoked_at IS NULL").run(
        now,
        session.id
      );
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Account is disabled or unavailable. Please sign in again.' },
      });
    }

    if (user.auth_provider === 'password' && !user.email_verified) {
      return res.status(403).json({
        success: false,
        error: { code: 'EMAIL_NOT_VERIFIED', message: 'Please verify your email address before accessing your account.' },
      });
    }

    if (user.role !== session.role) {
      db.prepare("UPDATE sessions SET revoked_at = ?, revoke_reason = 'ROLE_CHANGED' WHERE id = ? AND revoked_at IS NULL").run(
        now,
        session.id
      );
      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Your account permissions changed. Please sign in again.' },
      });
    }

    // Update inactivity sliding window on active requests without ever extending expires_at
    if (now - session.last_activity_at > 15000) {
      db.prepare('UPDATE sessions SET last_activity_at = ? WHERE id = ?').run(now, session.id);
      session.last_activity_at = now;
    }

    req.user = user;
    req.session = session;
    next();
  } catch (err) {
    const isExpired = err && err.name === 'TokenExpiredError';
    return res.status(401).json({
      success: false,
      error: {
        code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
        message: 'Session expired or invalid.',
      },
    });
  }
}

/**
 * Role-Based Access Control (RBAC) enforcement middleware.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHENTICATED', message: 'Please sign in first.' },
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission for this action.',
        },
      });
    }

    next();
  };
}

/**
 * Requires recent password reauthentication for sensitive Admin actions.
 */
export function requireAdminReauth(req, res, next) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Administrator access required.' },
    });
  }

  const now = Date.now();
  const reauthAt = req.session?.reauth_at || 0;
  if (!reauthAt || now - reauthAt > ADMIN_REAUTH_WINDOW_MS) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'REAUTH_REQUIRED',
        message: 'Please re-enter your administrator password to confirm this sensitive action.',
      },
    });
  }

  next();
}
