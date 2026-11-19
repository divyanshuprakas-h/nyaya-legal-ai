import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, 'nyaya.db');
const db = new Database(dbPath);

// Enable foreign keys and WAL mode for concurrency
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

// Initialize normalized tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('CLIENT', 'ADVOCATE', 'STUDENT_INTERN', 'ADMIN')),
    credential_id TEXT,
    institution TEXT,
    experience_years INTEGER DEFAULT 0,
    kyc_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(kyc_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    rejection_reason TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    title TEXT NOT NULL,
    client_city TEXT NOT NULL,
    domain TEXT NOT NULL,
    summary TEXT NOT NULL,
    full_narrative TEXT NOT NULL,
    statutory_citations TEXT NOT NULL DEFAULT '[]',
    complexity INTEGER NOT NULL DEFAULT 2,
    incident_date TEXT,
    urgency TEXT NOT NULL DEFAULT 'STANDARD' CHECK(urgency IN ('STANDARD', 'TIME_SENSITIVE', 'URGENT')),
    pii_redacted INTEGER NOT NULL DEFAULT 1,
    consent_accepted INTEGER NOT NULL DEFAULT 1,
    is_demo INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'OPEN_FOR_QUOTES' CHECK(status IN ('OPEN_FOR_QUOTES', 'COUNSEL_ASSIGNED', 'COMPLETED')),
    accepted_quote_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS case_documents (
    id TEXT PRIMARY KEY,
    case_id TEXT,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    extracted_text TEXT NOT NULL,
    word_count INTEGER NOT NULL,
    risk_score TEXT NOT NULL,
    estimated_complexity INTEGER DEFAULT 2,
    limitation_guidance TEXT,
    statutory_citations TEXT NOT NULL DEFAULT '[]',
    flags TEXT NOT NULL DEFAULT '[]',
    preview_snippet TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS quotations (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    counsel_id TEXT NOT NULL,
    counsel_name TEXT NOT NULL,
    counsel_type TEXT NOT NULL CHECK(counsel_type IN ('ADVOCATE', 'STUDENT_INTERN')),
    bar_or_college TEXT NOT NULL,
    experience_years INTEGER DEFAULT 0,
    proposed_fee INTEGER NOT NULL,
    turnaround_days INTEGER NOT NULL,
    scope_of_work TEXT NOT NULL,
    exclusions TEXT,
    cover_note TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
    rating REAL DEFAULT 4.9,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(case_id, counsel_id),
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE,
    FOREIGN KEY (counsel_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS escrow_transactions (
    id TEXT PRIMARY KEY,
    case_id TEXT UNIQUE NOT NULL,
    quotation_id TEXT UNIQUE NOT NULL,
    client_id TEXT NOT NULL,
    counsel_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    platform_fee INTEGER NOT NULL,
    counsel_payout INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'HELD_IN_ESCROW' CHECK(status IN ('HELD_IN_ESCROW', 'RELEASED', 'DISPUTED', 'REFUNDED')),
    is_demo INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE RESTRICT,
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE RESTRICT,
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE RESTRICT,
    FOREIGN KEY (counsel_id) REFERENCES users(id) ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS consultation_messages (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS support_requests (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    topic TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    mode TEXT NOT NULL,
    role TEXT NOT NULL,
    return_to TEXT NOT NULL,
    credential_id TEXT,
    institution TEXT,
    experience_years INTEGER DEFAULT 0,
    expires_at INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pending_google_links (
    link_token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    google_sub TEXT NOT NULL,
    google_email TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    family_id TEXT NOT NULL,
    role TEXT NOT NULL,
    keep_signed_in INTEGER NOT NULL DEFAULT 0,
    inactivity_ms INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    reauth_at INTEGER,
    revoked_at INTEGER,
    revoke_reason TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_hash TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    family_id TEXT NOT NULL,
    used_at INTEGER,
    revoked_at INTEGER,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS consultations (
    id TEXT PRIMARY KEY,
    case_id TEXT,
    case_title TEXT NOT NULL,
    client_id TEXT NOT NULL,
    advocate_id TEXT NOT NULL,
    advocate_name TEXT NOT NULL,
    date_iso TEXT NOT NULL,
    local_time TEXT NOT NULL,
    duration_min INTEGER NOT NULL DEFAULT 30,
    type TEXT NOT NULL DEFAULT 'Video',
    status TEXT NOT NULL DEFAULT 'SCHEDULED',
    shared_doc_ids TEXT NOT NULL DEFAULT '[]',
    agenda TEXT NOT NULL DEFAULT '[]',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (advocate_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS admin_access_grants (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS client_drafts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    jurisdiction TEXT NOT NULL,
    incident_date TEXT,
    urgency TEXT NOT NULL DEFAULT 'STANDARD',
    summary TEXT NOT NULL DEFAULT '',
    case_notes TEXT NOT NULL DEFAULT '',
    pii_redacted INTEGER NOT NULL DEFAULT 1,
    recipient_mode TEXT NOT NULL DEFAULT 'SELECTED',
    selected_advocate_ids TEXT NOT NULL DEFAULT '[]',
    transcript TEXT NOT NULL DEFAULT '[]',
    structured_summary TEXT NOT NULL DEFAULT '{}',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('users', 'rejection_reason', 'TEXT');
ensureColumn('client_drafts', 'structured_summary', "TEXT NOT NULL DEFAULT '{}'");
ensureColumn('users', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'is_disabled', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'google_sub', 'TEXT');
ensureColumn('users', 'auth_provider', "TEXT NOT NULL DEFAULT 'password'");
ensureColumn('users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'city', 'TEXT');
ensureColumn('users', 'jurisdiction', 'TEXT');
ensureColumn('users', 'bio', 'TEXT');
ensureColumn('users', 'practice_areas', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('users', 'languages', `TEXT NOT NULL DEFAULT '["English","Hindi"]'`);
ensureColumn('users', 'consultation_types', `TEXT NOT NULL DEFAULT '["Video","Phone"]'`);
ensureColumn('users', 'consultation_fee', 'INTEGER NOT NULL DEFAULT 1500');
ensureColumn('users', 'availability', "TEXT NOT NULL DEFAULT 'Available this week'");
ensureColumn('users', 'service_scope', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('users', 'exclusions', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('users', 'is_public_listed', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'admin_permissions', `TEXT NOT NULL DEFAULT '["ALL"]'`);
ensureColumn('oauth_states', 'keep_signed_in', 'INTEGER NOT NULL DEFAULT 0');
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);`);
ensureColumn('cases', 'incident_date', 'TEXT');
ensureColumn('cases', 'urgency', "TEXT NOT NULL DEFAULT 'STANDARD'");
ensureColumn('cases', 'pii_redacted', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('cases', 'consent_accepted', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('cases', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('cases', 'visibility', "TEXT NOT NULL DEFAULT 'ALL_ELIGIBLE'");
ensureColumn('cases', 'target_advocate_ids', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('cases', 'research_eligible', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('cases', 'is_moderated_hidden', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('cases', 'moderation_note', 'TEXT');
ensureColumn('case_documents', 'is_shared', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('quotations', 'exclusions', 'TEXT');
ensureColumn('quotations', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('escrow_transactions', 'is_demo', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('escrow_transactions', 'note', 'TEXT');

// Seed initial accounts & cases idempotently if DB is empty
function seedDatabase() {
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt;
  if (userCount > 0) return;

