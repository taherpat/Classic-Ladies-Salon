// seedOwnerToDb.js — Run ONCE after migration_phase3.sql
// Moves owner credentials from .env into the owner DB table
// Run: node scripts/seedOwnerToDb.js
//
// Safe to run multiple times — uses ON CONFLICT DO NOTHING
// so it won't overwrite a password that was already changed in the DB

require('dotenv').config();
const { Pool } = require('pg');

const dbUrl = process.env.DATABASE_URL || '';
const sslConfig = dbUrl.includes('railway') || dbUrl.includes('rlwy')
  ? { rejectUnauthorized: false } : false;

const pool = new Pool({ connectionString: dbUrl, ssl: sslConfig });

const run = async () => {
  const username = process.env.OWNER_USERNAME;
  const hash     = process.env.OWNER_PASSWORD_HASH;

  if (!username || !hash) {
    console.error('❌ OWNER_USERNAME or OWNER_PASSWORD_HASH not set in .env');
    process.exit(1);
  }

  console.log(`\n🌸 Seeding owner "${username}" into DB...`);

  const result = await pool.query(
    `INSERT INTO owner (username, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (username) DO NOTHING
     RETURNING id`,
    [username, hash]
  );

  if (result.rows.length === 0) {
    console.log(`ℹ️  Owner "${username}" already exists in DB — skipped (no overwrite).`);
  } else {
    console.log(`✅ Owner "${username}" seeded successfully (id: ${result.rows[0].id}).`);
    console.log(`   Password changes will now be tracked in the DB.`);
  }

  await pool.end();
};

run().catch(err => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
