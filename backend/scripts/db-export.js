// Exports the whole database (tables + data) to one .sql file, to move it to
// the live server. Uses the same connection settings as the app (.env).
//
//   npm run db:export                -> database/exports/apnaghar-YYYY-MM-DD.sql
//   npm run db:export -- out.sql     -> custom file name
//
// The file contains user emails and password hashes: keep it private.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mysql = require('mysql2/promise');
const { connectionConfig } = require('../config/db');

async function main() {
  const conn = await mysql.createConnection({ ...connectionConfig(), dateStrings: true });
  const outArg = process.argv[2];
  const dir = path.join(__dirname, '..', 'database', 'exports');
  const file = outArg
    ? path.resolve(outArg)
    : path.join(dir, `apnaghar-${new Date().toLocaleDateString('en-CA')}.sql`);
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const [tables] = await conn.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`
  );

  const out = fs.createWriteStream(file, { encoding: 'utf8' });
  const write = (s) => out.write(s + '\n');
  write('-- Apna Ghar Sindh database export');
  write(`-- Created ${new Date().toISOString()} — ${tables.length} tables`);
  write('SET NAMES utf8mb4;');
  write('SET FOREIGN_KEY_CHECKS = 0;');
  write("SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';");
  write('');

  let totalRows = 0;
  for (const { name } of tables) {
    const [[create]] = await conn.query(`SHOW CREATE TABLE \`${name}\``);
    write(`DROP TABLE IF EXISTS \`${name}\`;`);
    write(create['Create Table'] + ';');

    const [rows] = await conn.query(`SELECT * FROM \`${name}\``);
    if (rows.length) {
      const cols = Object.keys(rows[0]).map((c) => `\`${c}\``).join(', ');
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows
          .slice(i, i + 200)
          .map((r) => '(' + Object.values(r).map((v) => conn.escape(v)).join(', ') + ')')
          .join(',\n');
        write(`INSERT INTO \`${name}\` (${cols}) VALUES\n${chunk};`);
      }
    }
    write('');
    totalRows += rows.length;
    console.log(`  ${name}: ${rows.length} rows`);
  }
  write('SET FOREIGN_KEY_CHECKS = 1;');
  await new Promise((r) => out.end(r));
  await conn.end();
  console.log(`\nExported ${tables.length} tables, ${totalRows} rows -> ${file}`);
}

main().catch((err) => {
  console.error('Export failed:', err.message);
  process.exit(1);
});
