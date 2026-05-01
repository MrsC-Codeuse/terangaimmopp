require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./db');

async function seed() {
  const hash = await bcrypt.hash('Admin1234', 10);
  await pool.query(
    `INSERT IGNORE INTO users (nom, prenom, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`,
    ['Admin', 'Teranga', 'admin@teranga.com', hash, 'admin']
  );
  console.log('✓ Admin créé : admin@teranga.com / Admin1234');
  process.exit(0);
}

seed().catch(e => { console.error(e); process.exit(1); });
