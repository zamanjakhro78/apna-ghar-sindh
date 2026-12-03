require('dotenv').config();
const bcrypt = require('bcryptjs');
const readline = require('readline');
const db = require('../config/db');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    rl._writeToOutput = function (s) {
      if (s.includes(question)) rl.output.write(s);
      else rl.output.write('*');
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

(async () => {
  const [name, emailArg] = process.argv.slice(2);
  const email = (emailArg || '').toLowerCase().trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: node scripts/create-admin.js "Full Name" admin@example.com');
    process.exit(1);
  }
  const password =
    process.env.ADMIN_PASSWORD || (await askHidden('Password (min 10 characters): '));
  if (!password || password.length < 10) {
    console.error('The password must be at least 10 characters.');
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 12);
  const existing = await db.query('SELECT id FROM users WHERE email = ?', [email]);
  if (existing.rows.length) {
    await db.query(
      `UPDATE users SET role = 'admin', status = 'active', password_hash = ?, full_name = ?, email_verified = TRUE WHERE id = ?`,
      [hash, name, existing.rows[0].id]
    );
    console.log(`Updated existing account ${email}: role set to admin and password reset.`);
  } else {
    await db.query(
      `INSERT INTO users (full_name, email, password_hash, role, status, email_verified) VALUES (?, ?, ?, 'admin', 'active', TRUE)`,
      [name, email, hash]
    );
    console.log(`Administrator account created for ${email}.`);
  }
  await db.pool.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
