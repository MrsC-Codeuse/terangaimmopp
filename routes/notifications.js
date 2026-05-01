const express = require('express');
const router = express.Router();
const pool = require('../db');
const auth = require('../middleware/auth');

// Migration table notifications
pool.query(`
  CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    type VARCHAR(50) NOT NULL,
    titre VARCHAR(255) NOT NULL,
    message TEXT,
    lu TINYINT(1) DEFAULT 0,
    lien VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`).catch(e => console.warn('[notifications] table:', e.message));

// GET /api/notifications — liste les notifications de l'utilisateur
router.get('/', auth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
      [req.user.id]
    );
    const [countRes] = await pool.query(
      'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND lu = 0',
      [req.user.id]
    );
    res.json({ success: true, data: rows, non_lues: countRes[0].total });
  } catch (err) {
    console.error('[notifications]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// PUT /api/notifications/lire-tout — marquer toutes comme lues
router.put('/lire-tout', auth, async (req, res) => {
  try {
    await pool.query('UPDATE notifications SET lu = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// PUT /api/notifications/:id/lu — marquer une notification comme lue
router.put('/:id/lu', auth, async (req, res) => {
  try {
    await pool.query('UPDATE notifications SET lu = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
