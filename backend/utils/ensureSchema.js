const db = require('../config/db');
const { APP_TABLES } = require('./appSchema');

async function addColumnIfMissing(table, column, definition) {
  const { rows } = await db.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (!rows.length) {
    await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    return true;
  }
  return false;
}

async function ensureSchema() {
  await addColumnIfMissing('users', 'whatsapp', 'VARCHAR(20) NULL');
  const addedVerified = await addColumnIfMissing(
    'users',
    'email_verified',
    'BOOLEAN NOT NULL DEFAULT FALSE'
  );
  if (addedVerified) await db.query('UPDATE users SET email_verified = TRUE');
  await addColumnIfMissing('users', 'email_verify_token', 'VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'email_verify_expires', 'TIMESTAMP NULL');
  await addColumnIfMissing('users', 'auth_provider', "VARCHAR(20) NOT NULL DEFAULT 'local'");

  await db.query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
      title         VARCHAR(150)  NOT NULL,
      message       TEXT          NOT NULL,
      audience      VARCHAR(20)   NOT NULL DEFAULT 'all',
      recipients    INT UNSIGNED  NOT NULL DEFAULT 0,
      created_by    INT UNSIGNED  NULL,
      created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS email_otps (
      id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
      email         VARCHAR(150)  NOT NULL,
      purpose       VARCHAR(30)   NOT NULL DEFAULT 'register',
      otp_hash      CHAR(64)      NOT NULL,
      attempts      TINYINT UNSIGNED NOT NULL DEFAULT 0,
      expires_at    DATETIME      NOT NULL,
      created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_email_otps_lookup (email, purpose),
      INDEX idx_email_otps_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const { rows } = await db.query(
    `SELECT cc.CONSTRAINT_NAME AS name
       FROM information_schema.CHECK_CONSTRAINTS cc
       JOIN information_schema.TABLE_CONSTRAINTS tc
         ON tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME AND tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA
      WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'users' AND tc.CONSTRAINT_TYPE = 'CHECK'
        AND cc.CHECK_CLAUSE LIKE '%agent%' AND cc.CHECK_CLAUSE LIKE '%admin%'
        AND cc.CHECK_CLAUSE NOT LIKE '%owner%'`
  );
  for (const r of rows) {
    const name = r.name || r.NAME || r.CONSTRAINT_NAME;
    await db.query(`ALTER TABLE users DROP CHECK \`${name}\``);
  }

  const has = await db.query(
    `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'chk_users_role'`
  );
  if (!has.rows.length) {
    await db.query(
      `ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('user','owner','agent','admin'))`
    );
  }

  // Older databases only allowed the inquiry stages new/contacted/closed, so saving the
  // pipeline stages used by the dashboards failed. Keep this list in step with
  // INQUIRY_STATUSES in controllers/inquiryController.js.
  const INQUIRY_STAGES = [
    'new',
    'contacted',
    'visit_scheduled',
    'negotiation',
    'deal_closed',
    'cancelled',
    'closed',
  ];
  const inquiryChecks = await db.query(
    `SELECT cc.CONSTRAINT_NAME AS name, cc.CHECK_CLAUSE AS clause
       FROM information_schema.CHECK_CONSTRAINTS cc
       JOIN information_schema.TABLE_CONSTRAINTS tc
         ON tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME AND tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA
      WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'inquiries' AND tc.CONSTRAINT_TYPE = 'CHECK'
        AND cc.CHECK_CLAUSE LIKE '%status%'`
  );
  let stagesOk = false;
  for (const r of inquiryChecks.rows) {
    const name = r.name || r.NAME || r.CONSTRAINT_NAME;
    // MySQL reports the clause with escaped quotes (_utf8mb4\'new\'), so drop the backslashes.
    const clause = String(r.clause || r.CLAUSE || r.CHECK_CLAUSE || '').replace(/\\/g, '');
    if (INQUIRY_STAGES.every((s) => clause.includes(`'${s}'`))) stagesOk = true;
    else await db.query(`ALTER TABLE inquiries DROP CHECK \`${name}\``);
  }
  if (!stagesOk) {
    await db.query(
      `ALTER TABLE inquiries ADD CONSTRAINT chk_inquiries_status CHECK (status IN (${INQUIRY_STAGES.map(
        (s) => `'${s}'`
      ).join(',')}))`
    );
  }

  await addColumnIfMissing('transactions', 'receipt_url', 'VARCHAR(255) NULL');

  for (const sql of APP_TABLES) {
    await db.query(sql);
  }
}

module.exports = ensureSchema;
