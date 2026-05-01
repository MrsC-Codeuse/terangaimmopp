require('dotenv').config();
const mysql = require('mysql2/promise');

async function fixStatut() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
  });

  try {
    console.log('Connexion OK');

    // Disable strict mode
    await conn.query("SET SESSION sql_mode = ''");
    await conn.query("SET NAMES 'utf8mb4'");

    // Check current column type
    const [cols] = await conn.query(`
      SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reservations' AND COLUMN_NAME = 'statut'
    `);
    console.log('Type actuel de statut:', cols[0]?.COLUMN_TYPE);

    // Step 1: convert charset
    try {
      await conn.query(`ALTER TABLE reservations CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`);
      console.log('✅ Charset converti');
    } catch (e) {
      console.log('⚠️ CONVERT charset:', e.message);
    }

    // Step 2: change to VARCHAR (removes ENUM constraint entirely)
    try {
      await conn.query(`ALTER TABLE reservations MODIFY COLUMN statut VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT 'en attente'`);
      console.log('✅ Colonne convertie en VARCHAR');
    } catch (e) {
      console.log('❌ MODIFY COLUMN:', e.message);
    }

    // Step 3: normalize any remaining accented values
    await conn.query(`UPDATE reservations SET statut = 'confirmee' WHERE statut LIKE '%confirm%' AND statut <> 'confirmee'`);
    await conn.query(`UPDATE reservations SET statut = 'annulee'   WHERE statut LIKE '%annul%'   AND statut <> 'annulee'`);
    await conn.query(`UPDATE reservations SET statut = 'terminee'  WHERE statut LIKE '%termin%'  AND statut <> 'terminee'`);
    await conn.query(`UPDATE reservations SET statut = 'en attente' WHERE statut IS NULL OR statut = ''`);
    console.log('✅ Valeurs normalisées');

    // Verify
    const [verify] = await conn.query(`
      SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reservations' AND COLUMN_NAME = 'statut'
    `);
    console.log('Type final de statut:', verify[0]?.COLUMN_TYPE);

    // Show current data
    const [rows] = await conn.query(`SELECT id, statut FROM reservations`);
    console.log('Données actuelles:', rows);

    console.log('\n✅ Correction terminée. Redémarre le serveur avec: node server.js');
  } catch (err) {
    console.error('❌ Erreur:', err.message);
  } finally {
    await conn.end();
  }
}

fixStatut();
