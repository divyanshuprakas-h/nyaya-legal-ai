import pg from 'pg';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATABASE_URL = process.env.DATABASE_URL || '';
export const isPostgres = Boolean(DATABASE_URL);

function convertPlaceholders(sql) {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

let pgPool = null;
let sqliteDb = null;

async function getBackend() {
  if (isPostgres) {
    if (!pgPool) {
      const { Pool } = pg;
      pgPool = new Pool({
        connectionString: DATABASE_URL,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        ssl:
          DATABASE_URL.includes('localhost') || DATABASE_URL.includes('127.0.0.1')
            ? false
            : { rejectUnauthorized: false },
      });
    }
    return { type: 'pg', pool: pgPool };
  }

  if (!sqliteDb) {
    const { default: Database } = await import('better-sqlite3');
    const dbPath = process.env.DB_PATH
      ? path.resolve(process.env.DB_PATH)
      : process.env.VERCEL
        ? path.join('/tmp', 'nyaya.db')
        : path.join(__dirname, 'nyaya.db');
    sqliteDb = new Database(dbPath);
    sqliteDb.pragma('foreign_keys = ON');
    sqliteDb.pragma('journal_mode = WAL');
  }
  return { type: 'sqlite', sqlite: sqliteDb };
}

function makeRunner(pgClient = null) {
  return {
    async queryOne(sql, params = []) {
      const backend = await getBackend();
      if (backend.type === 'pg') {
        const target = pgClient || backend.pool;
        const res = await target.query(convertPlaceholders(sql), params);
        return res.rows[0] || null;
      }
      return backend.sqlite.prepare(sql).get(...params) || null;
    },

    async queryAll(sql, params = []) {
      const backend = await getBackend();
      if (backend.type === 'pg') {
        const target = pgClient || backend.pool;
        const res = await target.query(convertPlaceholders(sql), params);
        return res.rows;
      }
      return backend.sqlite.prepare(sql).all(...params);
    },

    async execute(sql, params = []) {
      const backend = await getBackend();
      if (backend.type === 'pg') {
        const target = pgClient || backend.pool;
        const res = await target.query(convertPlaceholders(sql), params);
        return { changes: res.rowCount || 0 };
      }
      const info = backend.sqlite.prepare(sql).run(...params);
      return { changes: info.changes || 0 };
    },
  };
}

const baseRunner = makeRunner();

async function withTransaction(fn) {
  const backend = await getBackend();
  if (backend.type === 'pg') {
    const client = await backend.pool.connect();
    try {
      await client.query('BEGIN');
      const txRunner = makeRunner(client);
      const result = await fn(txRunner);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  // SQLite async wrapper inside IMMEDIATE transaction
  backend.sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(baseRunner);
    backend.sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      backend.sqlite.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

const PG_SCHEMA_SQL = `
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
    is_disabled INTEGER NOT NULL DEFAULT 0,
    google_sub TEXT,
    auth_provider TEXT NOT NULL DEFAULT 'password',
    email_verified INTEGER NOT NULL DEFAULT 0,
    city TEXT,
    jurisdiction TEXT,
    bio TEXT,
    practice_areas TEXT NOT NULL DEFAULT '[]',
    languages TEXT NOT NULL DEFAULT '["English","Hindi"]',
    consultation_types TEXT NOT NULL DEFAULT '["Video","Phone"]',
    consultation_fee INTEGER NOT NULL DEFAULT 1500,
    availability TEXT NOT NULL DEFAULT 'Available this week',
    service_scope TEXT NOT NULL DEFAULT '[]',
    exclusions TEXT NOT NULL DEFAULT '[]',
    is_public_listed INTEGER NOT NULL DEFAULT 0,
    admin_permissions TEXT NOT NULL DEFAULT '["ALL"]',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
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
    visibility TEXT NOT NULL DEFAULT 'ALL_ELIGIBLE',
    target_advocate_ids TEXT NOT NULL DEFAULT '[]',
    research_eligible INTEGER NOT NULL DEFAULT 1,
    is_moderated_hidden INTEGER NOT NULL DEFAULT 0,
    moderation_note TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN_FOR_QUOTES' CHECK(status IN ('OPEN_FOR_QUOTES', 'COUNSEL_ASSIGNED', 'COMPLETED')),
    accepted_quote_id TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS case_documents (
    id TEXT PRIMARY KEY,
    case_id TEXT REFERENCES cases(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
    is_shared INTEGER NOT NULL DEFAULT 0,
    blob_url TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS quotations (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    counsel_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(case_id, counsel_id)
  );

  CREATE TABLE IF NOT EXISTS escrow_transactions (
    id TEXT PRIMARY KEY,
    case_id TEXT UNIQUE NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
    quotation_id TEXT UNIQUE NOT NULL REFERENCES quotations(id) ON DELETE RESTRICT,
    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    counsel_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    amount INTEGER NOT NULL,
    platform_fee INTEGER NOT NULL,
    counsel_payout INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'HELD_IN_ESCROW' CHECK(status IN ('HELD_IN_ESCROW', 'RELEASED', 'DISPUTED', 'REFUNDED')),
    is_demo INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS consultation_messages (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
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
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS support_requests (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    topic TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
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
    keep_signed_in INTEGER NOT NULL DEFAULT 0,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pending_google_links (
    link_token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    google_sub TEXT NOT NULL,
    google_email TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    family_id TEXT NOT NULL,
    role TEXT NOT NULL,
    keep_signed_in INTEGER NOT NULL DEFAULT 0,
    inactivity_ms BIGINT NOT NULL,
    last_activity_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    reauth_at BIGINT,
    revoked_at BIGINT,
    revoke_reason TEXT,
    created_at BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_hash TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    family_id TEXT NOT NULL,
    used_at BIGINT,
    revoked_at BIGINT,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS consultations (
    id TEXT PRIMARY KEY,
    case_id TEXT,
    case_title TEXT NOT NULL,
    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    advocate_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    advocate_name TEXT NOT NULL,
    date_iso TEXT NOT NULL,
    local_time TEXT NOT NULL,
    duration_min INTEGER NOT NULL DEFAULT 30,
    type TEXT NOT NULL DEFAULT 'Video',
    status TEXT NOT NULL DEFAULT 'SCHEDULED',
    shared_doc_ids TEXT NOT NULL DEFAULT '[]',
    agenda TEXT NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS admin_access_grants (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    used_at BIGINT,
    created_at BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    used_at BIGINT,
    created_at BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS client_drafts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);
  ALTER TABLE case_documents ADD COLUMN IF NOT EXISTS blob_url TEXT;
  ALTER TABLE quotations ADD COLUMN IF NOT EXISTS is_shortlisted INTEGER NOT NULL DEFAULT 0;
`;

async function initSqliteSchema(sqlite) {
  sqlite.exec(`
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
      blob_url TEXT,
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

  const ensureColumn = (table, column, definition) => {
    const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === column)) {
      sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };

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
  ensureColumn('quotations', 'is_shortlisted', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'admin_permissions', `TEXT NOT NULL DEFAULT '["ALL"]'`);
  ensureColumn('oauth_states', 'keep_signed_in', 'INTEGER NOT NULL DEFAULT 0');
  sqlite.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);`);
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
  ensureColumn('case_documents', 'blob_url', 'TEXT');
  ensureColumn('quotations', 'exclusions', 'TEXT');
  ensureColumn('quotations', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('escrow_transactions', 'is_demo', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('escrow_transactions', 'note', 'TEXT');
}

async function seedDatabase() {
  const row = await baseRunner.queryOne('SELECT COUNT(*) as cnt FROM users');
  if (Number(row?.cnt || 0) > 0) return;

  console.log('Seeding Nyaya database with labelled demo roles & sample cases (dev only)...');

  const insertUserSql = `
    INSERT INTO users (id, email, phone, password_hash, full_name, role, credential_id, institution, experience_years, kyc_status, email_verified, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
  `;

  const adminId = 'usr_admin_01';
  const clientId = 'usr_client_01';
  const adv1Id = 'usr_adv_01';
  const adv2Id = 'usr_adv_02';
  const student1Id = 'usr_stu_01';
  const student2Id = 'usr_stu_02';

  await baseRunner.execute(insertUserSql, [adminId, 'admin@nyaya.legal', '9999900001', bcrypt.hashSync('Admin@123', 10), 'Justice Admin Console', 'ADMIN', 'ADMIN-ROOT', 'NyayaFlow Governance', 15, 'VERIFIED']);
  await baseRunner.execute(insertUserSql, [clientId, 'client@nyaya.legal', '9811100002', bcrypt.hashSync('Client@123', 10), 'Vikram Singh', 'CLIENT', null, null, 0, 'VERIFIED']);
  await baseRunner.execute(insertUserSql, [adv1Id, 'advocate@nyaya.legal', '9822200003', bcrypt.hashSync('Lawyer@123', 10), 'Adv. Rajeshwar Sharma', 'ADVOCATE', 'D/1420/2014', 'Bar Council of Delhi', 10, 'VERIFIED']);
  await baseRunner.execute(
    `UPDATE users SET
      city = 'New Delhi',
      jurisdiction = 'Delhi High Court & District Courts',
      bio = 'Civil and commercial litigator handling security deposit disputes, statutory demand notices under Section 138 NI Act, and residential tenancy agreements in Delhi NCR.',
      practice_areas = ?,
      languages = ?,
      consultation_types = ?,
      consultation_fee = 1500,
      availability = 'Available this week',
      service_scope = ?,
      exclusions = ?,
      is_public_listed = 1
    WHERE id = ?`,
    [
      JSON.stringify(['Property & Tenancy', 'NI Act 138', 'Civil Recovery']),
      JSON.stringify(['English', 'Hindi']),
      JSON.stringify(['Video', 'Phone']),
      JSON.stringify([
        '30-minute review of notice, lease, or payment trail',
        'Written checklist of procedural options under Indian law',
        'Fee estimate if formal reply or filing is requested',
      ]),
      JSON.stringify([
        'Court appearances or drafting of formal pleadings not included in initial consultation',
        'Does not guarantee any litigation or settlement outcome',
      ]),
      adv1Id,
    ]
  );
  await baseRunner.execute(insertUserSql, [adv2Id, 'siddharth@nyaya.legal', '9833300004', bcrypt.hashSync('Lawyer@123', 10), 'Adv. Siddharth Kulkarni', 'ADVOCATE', 'MAH/2910/2017', 'Bar Council of Maharashtra & Goa', 7, 'PENDING']);
  await baseRunner.execute(insertUserSql, [student1Id, 'student@nyaya.legal', '9844400005', bcrypt.hashSync('Student@123', 10), 'Aarav Mehta', 'STUDENT_INTERN', 'NLUD-2022-048', 'National Law University, Delhi', 2, 'VERIFIED']);
  await baseRunner.execute(insertUserSql, [student2Id, 'priya@nyaya.legal', '9855500006', bcrypt.hashSync('Student@123', 10), 'Priya Menon', 'STUDENT_INTERN', 'NLSIU-2022-091', 'NLSIU Bengaluru', 1, 'PENDING']);

  const insertCaseSql = `
    INSERT INTO cases (id, client_id, title, client_city, domain, summary, full_narrative, statutory_citations, complexity, incident_date, urgency, pii_redacted, consent_accepted, is_demo, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?)
  `;

  await baseRunner.execute(insertCaseSql, [
    'case_101',
    clientId,
    'Received Section 138 NI Act Cheque Dishonour Notice (INR 4.2 Lakhs)',
    'New Delhi',
    'NI Act 138',
    'Cheque issued for commercial supply dishonoured due to insufficient funds. Received statutory demand notice requesting payment within 15 days.',
    'A commercial firm issued a cheque of INR 4,20,000 against supply of raw materials. Goods were stated to be defective and rejected. The payee presented the cheque and sent a written demand notice giving 15 days from receipt to pay.',
    JSON.stringify(['NI Act Sections 138 & 142', 'Limitation Act 1963']),
    3,
    '2026-11-12',
    'URGENT',
    'OPEN_FOR_QUOTES',
  ]);

  await baseRunner.execute(insertCaseSql, [
    'case_102',
    clientId,
    'RERA Delayed Possession Claim against Builder (3 Years Delay)',
    'Mumbai',
    'RERA Property',
    'Promoter failed to hand over possession of residential apartment promised under Agreement for Sale. Seeking clarity on refund with interest or delay interest under Section 18 RERA.',
    'Agreement for Sale stipulated possession in December 2023. Construction remains incomplete and promoter has declined written delay-interest requests.',
    JSON.stringify(['RERA Section 18', 'Consumer Protection Act Section 69']),
    2,
    '2023-12-31',
    'TIME_SENSITIVE',
    'OPEN_FOR_QUOTES',
  ]);

  await baseRunner.execute(insertCaseSql, [
    'case_103',
    clientId,
    'Wrongful Termination & Post-Employment Non-Compete Restraint',
    'Bengaluru',
    'Commercial',
    'Employer terminated contract and sent notice asserting a 24-month non-compete restriction across India.',
    'Notice alleges employee cannot join another software firm for 2 years after termination. Reviewing enforceability under Indian Contract Act Section 27 alongside confidentiality clauses.',
    JSON.stringify(['Indian Contract Act Sections 27, 74 & 124']),
    2,
    '2026-10-20',
    'STANDARD',
    'OPEN_FOR_QUOTES',
  ]);

  await baseRunner.execute(
    `INSERT INTO case_documents (id, case_id, user_id, name, size, mime_type, extracted_text, word_count, risk_score, estimated_complexity, limitation_guidance, statutory_citations, flags, preview_snippet)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'doc_101',
      'case_101',
      clientId,
      'Sample_Notice_Sec138.pdf',
      145000,
      'application/pdf',
      'DEMAND NOTICE UNDER SECTION 138 OF NEGOTIABLE INSTRUMENTS ACT 1881. Cheque for Rs 4,20,000 returned unpaid.',
      420,
      'High Attention',
      3,
      'Strict NI Act timeline: 30 days from bank dishonour memo for written demand notice; 15 days from notice receipt for payment; 1 month u/s 142(1)(b) to file Magistrate complaint.',
      JSON.stringify(['NI Act Sections 138 & 142']),
      JSON.stringify([{ type: 'danger', label: 'NI Act Sec 138 (Cheque Dishonour)', desc: 'Offence carries up to 2 years imprisonment or twice cheque amount fine. 15-day notice cure window applies.' }]),
      'DEMAND NOTICE UNDER SECTION 138 OF NEGOTIABLE INSTRUMENTS ACT 1881...',
    ]
  );

  const insertQuoteSql = `
    INSERT INTO quotations (id, case_id, counsel_id, counsel_name, counsel_type, bar_or_college, experience_years, proposed_fee, turnaround_days, scope_of_work, exclusions, cover_note, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `;

  await baseRunner.execute(insertQuoteSql, [
    'q_101',
    'case_101',
    adv1Id,
    'Adv. Rajeshwar Sharma',
    'ADVOCATE',
    'Bar Council of Delhi (D/1420/2014)',
    10,
    2500,
    2,
    'Consultation, Notice Reply Review & Procedural Strategy Note under NI Act Sec. 138',
    'Court vakalatnama/appearance fees, stamp duty, and postal dispatch excluded unless agreed separately.',
    'Will review the cheque dishonour memo, rejection emails, and supply correspondence to prepare a reasoned written reply and procedural timeline.',
    'PENDING',
  ]);

  await baseRunner.execute(insertQuoteSql, [
    'q_102',
    'case_101',
    student1Id,
    'Aarav Mehta (Law Student Intern)',
    'STUDENT_INTERN',
    'National Law University, Delhi',
    2,
    499,
    1,
    'Supervised Preliminary Research Memo (Statutes, Precedents & Timeline Summary)',
    'No formal legal advice, notice/pleading drafting for filing, or court representation. Academic research reference only.',
    'Preliminary academic research memo summarizing Supreme Court judgments on disputed consideration under NI Act Sections 138 & 139, prepared for review with an advocate.',
    'PENDING',
  ]);

  await baseRunner.execute(
    `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'aud_seed_01',
      adminId,
      'Justice Admin Console',
      'ADMIN',
      'SYSTEM_DEMO_SEED',
      'SYSTEM',
      'nyaya_db',
      'Initial demo environment seeded with clearly labelled prototype accounts and sample matters.',
    ]
  );
}

let readyPromise = null;

export function ensureDbReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const backend = await getBackend();
      if (backend.type === 'pg') {
        await backend.pool.query(PG_SCHEMA_SQL);
      } else {
        await initSqliteSchema(backend.sqlite);
      }
      if (process.env.NODE_ENV !== 'production' && process.env.NYAYA_DISABLE_SEED !== 'true') {
        await seedDatabase();
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

const db = {
  queryOne: baseRunner.queryOne,
  queryAll: baseRunner.queryAll,
  execute: baseRunner.execute,
  withTransaction,
  ensureDbReady,
  isPostgres,
};

export default db;
export { seedDatabase };
export const generateId = (prefix = 'id') => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
