const mysql = require('mysql2/promise');
require('dotenv').config();

// Connection settings come from either one URL (DATABASE_URL / MYSQL_URL, as
// Railway and most cloud MySQL hosts give you) or the separate DB_* values.
function connectionConfig() {
  const url = process.env.DATABASE_URL || process.env.MYSQL_URL;
  let cfg;
  if (url) {
    const u = new URL(url);
    cfg = {
      host: u.hostname,
      port: Number(u.port || 3306),
      database: decodeURIComponent(u.pathname.replace(/^\//, '')),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
    };
  } else {
    cfg = {
      host: process.env.DB_HOST || process.env.MYSQLHOST,
      port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
      database: process.env.DB_NAME || process.env.MYSQLDATABASE,
      user: process.env.DB_USER || process.env.MYSQLUSER,
      password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD,
    };
  }
  // Cloud MySQL services such as TiDB Cloud and Aiven require an encrypted connection.
  if (String(process.env.DB_SSL).toLowerCase() === 'true') {
    cfg.ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  }
  return cfg;
}

const pool = mysql.createPool({
  ...connectionConfig(),
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_SIZE || 10),
  queueLimit: 0,
  dateStrings: true,
});

// Cloud databases usually run on UTC. DB_TIME_ZONE (e.g. +05:00 for Pakistan)
// makes NOW() and stored dates match local time.
if (process.env.DB_TIME_ZONE) {
  pool.pool.on('connection', (conn) => {
    conn.query('SET time_zone = ?', [process.env.DB_TIME_ZONE]);
  });
}

pool.on('error', (err) => {
  console.error('Unexpected error on idle MySQL connection', err);
});

async function query(sql, params = []) {
  const [result] = await pool.query(sql, params);

  if (Array.isArray(result)) {
    return { rows: result, rowCount: result.length };
  }

  return {
    rows: [],
    rowCount: result.affectedRows,
    insertId: result.insertId,
  };
}

module.exports = {
  query,
  pool,
  connectionConfig,
};
