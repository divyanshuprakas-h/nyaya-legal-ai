import bcrypt from 'bcryptjs';
import db, { generateId } from '../db.js';

const email = (process.env.NYAYA_ADMIN_EMAIL || process.argv[2] || '').trim().toLowerCase();
const password = process.env.NYAYA_ADMIN_PASSWORD || process.argv[3] || '';
const fullName = (process.env.NYAYA_ADMIN_NAME || process.argv[4] || 'NYAYA Platform Admin').trim();

if (!email || !email.includes('@')) {
  console.error('Usage: NYAYA_ADMIN_EMAIL=... NYAYA_ADMIN_PASSWORD=... node server/scripts/provision-admin.js');
  process.exit(1);
}
if (password.length < 12) {
  console.error('Admin password must be at least 12 characters.');
  process.exit(1);
}

await db.ensureDbReady();

const existing = await db.queryOne('SELECT id, role FROM users WHERE email = ?', [email]);
if (existing) {
  console.error(`Account already exists for ${email} (role: ${existing.role}).`);
  process.exit(1);
}

const id = generateId('adm');
const passwordHash = bcrypt.hashSync(password, 12);

await db.execute(
  `INSERT INTO users (
    id, email, password_hash, full_name, role, kyc_status,
    auth_provider, email_verified, is_demo, is_disabled
  )
  VALUES (?, ?, ?, ?, 'ADMIN', 'VERIFIED', 'password', 1, 0, 0)`,
  [id, email, passwordHash, fullName]
);

await db.execute(
  `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, reason)
   VALUES (?, ?, ?, 'SYSTEM', 'ADMIN_PROVISIONED', 'USER', ?, 'Initial production admin provisioned via CLI')`,
  [generateId('aud'), id, fullName, id]
);

console.log(`Provisioned ADMIN account ${email} (id: ${id}).`);
process.exit(0);
