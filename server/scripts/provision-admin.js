import bcrypt from 'bcryptjs';
import readline from 'node:readline';
import db, { generateId } from '../db.js';

function promptHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin, output: process.stdout, terminal: false });
      rl.question('', (ans) => {
        rl.close();
        resolve(ans);
      });
      return;
    }
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch) => {
      if (ch === '\n' || ch === '\r' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(false);
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const email = (process.env.NYAYA_ADMIN_EMAIL || process.argv[2] || '').trim().toLowerCase();
const fullName = (process.env.NYAYA_ADMIN_NAME || process.argv[4] || 'NYAYA Platform Admin').trim();

if (!email || !email.includes('@')) {
  console.error('Usage: NYAYA_ADMIN_EMAIL=you@example.com npm run provision:admin');
  process.exit(1);
}

await db.ensureDbReady();

const existing = await db.queryOne('SELECT id, role FROM users WHERE email = ?', [email]);
if (existing) {
  console.error(`Account already exists for ${email} (role: ${existing.role}).`);
  process.exit(1);
}

let password = process.env.NYAYA_ADMIN_PASSWORD || process.argv[3] || '';
if (!password) {
  password = await promptHidden('Enter new Admin password (min 12 chars, hidden): ');
  const confirm = await promptHidden('Confirm Admin password (hidden): ');
  if (password !== confirm) {
    console.error('Passwords do not match.');
    process.exit(1);
  }
}

if (password.length < 12) {
  console.error('Admin password must be at least 12 characters.');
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
