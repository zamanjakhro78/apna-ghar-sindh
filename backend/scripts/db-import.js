// Loads an exported .sql file into a database — used once to copy your data to
// the live (cloud) database. It REPLACES the tables in the target database.
//
//   Windows PowerShell:
//     $env:DATABASE_URL="mysql://user:pass@host:port/dbname"; npm run db:import -- database/exports/apnaghar-2026-12-04.sql --yes
//
// Without DATABASE_URL it uses the DB_* values from backend/.env.
// Add DB_SSL=true for cloud databases that need an encrypted connection.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mysql = require('mysql2/promise');
const { connectionConfig } = require('../config/db');

async function main() {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const confirmed = process.argv.includes('--yes');
  if (!file || !fs.existsSync(file)) {
    console.error('Give the .sql file to import, e.g. npm run db:import -- database/exports/apnaghar-2026-12-04.sql --yes');
    process.exit(1);
  }

  const cfg = connectionConfig();
  console.log(`Target database: ${cfg.database} on ${cfg.host}:${cfg.port} (user ${cfg.user})`);
  if (!confirmed) {
    console.log('\nThis REPLACES every table in that database with the file contents.');
    console.log('Check the target above, then run again with --yes to continue.');
    process.exit(0);
  }

  const conn = await mysql.createConnection({ ...cfg, multipleStatements: true });
  const sql = fs.readFileSync(file, 'utf8');
  console.log(`Importing ${path.basename(file)} (${(sql.length / 1024).toFixed(0)} KB)…`);
  await conn.query(sql);
  const [tables] = await conn.query(
    `SELECT TABLE_NAME AS name, TABLE_ROWS AS approx FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`
  );
  await conn.end();
  console.log(`Done: ${tables.length} tables now in ${cfg.database}.`);
}

main().catch((err) => {
  console.error('Import failed:', err.message);
  process.exit(1);
});
