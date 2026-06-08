// db.js — PostgreSQL connection pool
//
// SSL FIX: Railway has two URL formats:
//   Internal: postgres.railway.internal  (used inside Railway network)
//   Public:   something.proxy.rlwy.net   (used from local dev)
// Both require SSL. We check for either keyword to enable it.

const { Pool } = require('pg');

const dbUrl = process.env.DATABASE_URL || '';

// Enable SSL for Railway (both internal and public proxy URLs)
const sslConfig =
  process.env.NODE_ENV === 'production' ||
  dbUrl.includes('railway') ||
  dbUrl.includes('rlwy')
    ? { rejectUnauthorized: false }
    : false;

const pool = new Pool({
  connectionString: dbUrl,
  ssl: sslConfig,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('❌ Unexpected PostgreSQL client error:', err.message);
  process.exit(-1);
});

const testConnection = async () => {
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT NOW() AS current_time');
    console.log(`✅ PostgreSQL connected — ${result.rows[0].current_time}`);
  } finally {
    client.release();
  }
};

const query = (text, params) => pool.query(text, params);

const withTransaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { pool, query, withTransaction, testConnection };
