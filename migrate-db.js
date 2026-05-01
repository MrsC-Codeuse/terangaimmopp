/**
 * migrate-db.js — Teranga Immo
 * Applique les migrations manquantes sur une base existante :
 *   - Ajoute la colonne `image` à la table biens (si absente)
 *   - Crée la table users (si absente)
 *   - Crée la table reservations (si absente)
 *
 * Exécution : node migrate-db.js
 */
require('dotenv').config();
const pool = require('./db');

async function run() {
  const conn = await pool.getConnection();
  try {
    console.log('🔄 Migration en cours…');

    // ── 1. Colonne image dans biens ──
    const [cols] = await conn.query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biens' AND COLUMN_NAME = 'image'
    `);
    if (!cols.length) {
      await conn.query('ALTER TABLE biens ADD COLUMN image VARCHAR(500) AFTER statut');
      console.log('✅  Colonne image ajoutée à biens');
    } else {
      console.log('⏭   Colonne image déjà présente');
    }

    // ── 2. Table users ──
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nom VARCHAR(100) NOT NULL,
        prenom VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        telephone VARCHAR(30),
        role ENUM('client','admin') DEFAULT 'client',
        actif TINYINT(1) DEFAULT 1,
        date_inscription TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅  Table users OK');

    // ── 3. Table reservations ──
    await conn.query(`
      CREATE TABLE IF NOT EXISTS reservations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        bien_id INT NOT NULL,
        client_id INT NOT NULL,
        date_debut DATE NOT NULL,
        date_fin DATE,
        type ENUM('visite','location','achat') NOT NULL DEFAULT 'visite',
        message TEXT,
        statut ENUM('en attente','confirmee','annulee','terminee') DEFAULT 'en attente',
        date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (bien_id) REFERENCES biens(id) ON DELETE CASCADE,
        FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅  Table reservations OK');

    // ── 4. Correction ENUM statut (supprime les accents pour compatibilité charset) ──
    await conn.query(`
      ALTER TABLE reservations
        MODIFY COLUMN statut ENUM('en attente','confirmee','annulee','terminee') DEFAULT 'en attente'
    `);
    console.log('✅  ENUM statut mis à jour (sans accents)');

    console.log('\n🎉 Migration terminée avec succès.');
  } catch (err) {
    console.error('❌ Erreur de migration :', err.message);
    process.exit(1);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run();
