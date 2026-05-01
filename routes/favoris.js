const express = require('express');
const router = express.Router();
const pool = require('../db');
const auth = require('../middleware/auth');

/* ── Création de la table au démarrage ── */
(async () => {
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query(`
      CREATE TABLE IF NOT EXISTS favoris (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        bien_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_favori (user_id, bien_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (bien_id) REFERENCES biens(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅  Table favoris prête');
  } catch (err) {
    console.warn('⚠️  Création table favoris :', err.message);
  } finally {
    if (conn) conn.release();
  }
})();

/* ── GET /api/favoris — liste des favoris de l'utilisateur connecté ── */
router.get('/', auth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         f.id AS favori_id,
         f.created_at,
         b.id,
         b.titre,
         b.localisation,
         b.prix,
         b.statut,
         b.type,
         b.image,
         b.superficie AS surface,
         b.superficie AS chambres
       FROM favoris f
       INNER JOIN biens b ON b.id = f.bien_id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[favoris GET /]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── GET /api/favoris/check/:bien_id — vérifie si un bien est en favori ── */
router.get('/check/:bien_id', auth, async (req, res) => {
  try {
    const bienId = parseInt(req.params.bien_id, 10);
    if (!bienId || isNaN(bienId))
      return res.status(400).json({ success: false, message: 'ID bien invalide' });

    const [rows] = await pool.query(
      'SELECT id FROM favoris WHERE user_id = ? AND bien_id = ?',
      [req.user.id, bienId]
    );
    res.json({ success: true, favori: rows.length > 0 });
  } catch (err) {
    console.error('[favoris GET /check]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── POST /api/favoris/:bien_id — ajouter un bien aux favoris ── */
router.post('/:bien_id', auth, async (req, res) => {
  try {
    const bienId = parseInt(req.params.bien_id, 10);
    if (!bienId || isNaN(bienId))
      return res.status(400).json({ success: false, message: 'ID bien invalide' });

    // Vérifier que le bien existe
    const [biens] = await pool.query('SELECT id FROM biens WHERE id = ?', [bienId]);
    if (!biens.length)
      return res.status(404).json({ success: false, message: 'Bien introuvable' });

    // INSERT IGNORE pour éviter les doublons (UNIQUE KEY)
    await pool.query(
      'INSERT IGNORE INTO favoris (user_id, bien_id) VALUES (?, ?)',
      [req.user.id, bienId]
    );
    res.status(201).json({ success: true, message: 'Bien ajouté aux favoris' });
  } catch (err) {
    console.error('[favoris POST]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── DELETE /api/favoris/:bien_id — retirer un bien des favoris ── */
router.delete('/:bien_id', auth, async (req, res) => {
  try {
    const bienId = parseInt(req.params.bien_id, 10);
    if (!bienId || isNaN(bienId))
      return res.status(400).json({ success: false, message: 'ID bien invalide' });

    const [result] = await pool.query(
      'DELETE FROM favoris WHERE user_id = ? AND bien_id = ?',
      [req.user.id, bienId]
    );
    if (!result.affectedRows)
      return res.status(404).json({ success: false, message: 'Favori introuvable' });

    res.json({ success: true, message: 'Bien retiré des favoris' });
  } catch (err) {
    console.error('[favoris DELETE]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
