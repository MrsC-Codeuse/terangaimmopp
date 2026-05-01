const express = require('express');
const router = express.Router();
const pool = require('../db');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');
const { sendMail } = require('../utils/mailer');

function esc(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* Auto-create tables if missing */
async function ensureTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      client_id INT NOT NULL,
      sujet VARCHAR(255) NOT NULL,
      statut ENUM('ouvert','ferme') DEFAULT 'ouvert',
      date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      date_activite TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_messages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      conversation_id INT NOT NULL,
      expediteur ENUM('client','admin') NOT NULL,
      contenu TEXT NOT NULL,
      lu TINYINT(1) DEFAULT 0,
      date_envoi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}
ensureTables().catch(e => console.warn('[messages] ensureTables:', e.message));

/* ── CLIENT : créer une conversation ── */
router.post('/', auth, async (req, res) => {
  try {
    const { sujet, contenu } = req.body;
    if (!sujet || !contenu)
      return res.status(400).json({ success: false, message: 'Sujet et message requis' });
    if (sujet.length > 200 || contenu.length > 5000)
      return res.status(400).json({ success: false, message: 'Sujet (max 200) ou message (max 5000 caractères) trop long' });

    const [conv] = await pool.query(
      'INSERT INTO conversations (client_id, sujet) VALUES (?, ?)',
      [req.user.id, sujet.trim()]
    );
    await pool.query(
      'INSERT INTO conversation_messages (conversation_id, expediteur, contenu) VALUES (?, ?, ?)',
      [conv.insertId, 'client', contenu.trim()]
    );

    // Notifier l'admin par email
    sendMail({
      to: process.env.SMTP_USER,
      subject: `Nouveau message client — ${esc(sujet)}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
          <h2 style="color:#1a1a2e;">Nouveau message de ${esc(req.user.prenom || req.user.nom)}</h2>
          <p><strong>Sujet :</strong> ${esc(sujet)}</p>
          <p><strong>Message :</strong></p>
          <div style="background:#f5f5f5;padding:1rem;border-radius:8px;">${esc(contenu).replace(/\n/g,'<br>')}</div>
          <p><a href="${process.env.APP_URL}/admin/messages.html">Répondre dans l'admin →</a></p>
        </div>`
    });

    res.status(201).json({ success: true, data: { id: conv.insertId } });
  } catch (err) {
    console.error('[messages POST]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── CLIENT : liste de ses conversations ── */
router.get('/mes', auth, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*,
        (SELECT COUNT(*) FROM conversation_messages m WHERE m.conversation_id = c.id AND m.lu = 0 AND m.expediteur = 'admin') AS non_lus
      FROM conversations c
      WHERE c.client_id = ?
      ORDER BY c.date_activite DESC
    `, [req.user.id]);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[messages GET /mes]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── CLIENT : détail d'une conversation ── */
router.get('/:id', auth, async (req, res) => {
  try {
    const [convs] = await pool.query('SELECT * FROM conversations WHERE id = ?', [req.params.id]);
    if (!convs.length) return res.status(404).json({ success: false, message: 'Conversation introuvable' });
    const conv = convs[0];
    if (req.user.role !== 'admin' && conv.client_id !== req.user.id)
      return res.status(403).json({ success: false, message: 'Accès refusé' });

    const [msgs] = await pool.query(
      'SELECT * FROM conversation_messages WHERE conversation_id = ? ORDER BY date_envoi ASC LIMIT 200',
      [req.params.id]
    );

    // Marquer les messages de l'autre partie comme lus
    const expediteurAutre = req.user.role === 'admin' ? 'client' : 'admin';
    await pool.query(
      'UPDATE conversation_messages SET lu = 1 WHERE conversation_id = ? AND expediteur = ? AND lu = 0',
      [req.params.id, expediteurAutre]
    );

    res.json({ success: true, data: { conversation: conv, messages: msgs } });
  } catch (err) {
    console.error('[messages GET /:id]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── CLIENT ou ADMIN : répondre à une conversation ── */
router.post('/:id/reply', auth, async (req, res) => {
  try {
    const { contenu } = req.body;
    if (!contenu) return res.status(400).json({ success: false, message: 'Message requis' });
    if (contenu.length > 5000)
      return res.status(400).json({ success: false, message: 'Message trop long (max 5000 caractères)' });

    const [convs] = await pool.query(
      'SELECT c.*, u.email AS client_email, u.prenom AS client_prenom, u.nom AS client_nom FROM conversations c JOIN users u ON c.client_id = u.id WHERE c.id = ?',
      [req.params.id]
    );
    if (!convs.length) return res.status(404).json({ success: false, message: 'Conversation introuvable' });
    const conv = convs[0];

    if (req.user.role !== 'admin' && conv.client_id !== req.user.id)
      return res.status(403).json({ success: false, message: 'Accès refusé' });
    if (conv.statut === 'ferme' && req.user.role !== 'admin')
      return res.status(400).json({ success: false, message: 'Cette conversation est fermée' });

    const expediteur = req.user.role === 'admin' ? 'admin' : 'client';
    await pool.query(
      'INSERT INTO conversation_messages (conversation_id, expediteur, contenu) VALUES (?, ?, ?)',
      [req.params.id, expediteur, contenu.trim()]
    );
    await pool.query('UPDATE conversations SET date_activite = NOW() WHERE id = ?', [req.params.id]);

    // Email de notification
    if (expediteur === 'admin') {
      sendMail({
        to: conv.client_email,
        subject: `Réponse à votre message — ${esc(conv.sujet)}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
            <h2 style="color:#1a1a2e;">Vous avez reçu une réponse</h2>
            <p>Bonjour <strong>${esc(conv.client_prenom || conv.client_nom)}</strong>,</p>
            <p><strong>Sujet :</strong> ${esc(conv.sujet)}</p>
            <div style="background:#f5f5f5;padding:1rem;border-radius:8px;margin:1rem 0;">${esc(contenu).replace(/\n/g,'<br>')}</div>
            <a href="${process.env.APP_URL}/client/messages.html" style="background:#C8A96E;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;">Voir la conversation →</a>
            <p style="color:#888;font-size:0.85rem;margin-top:1.5rem;">— Teranga Immo</p>
          </div>`
      });
    } else {
      sendMail({
        to: process.env.SMTP_USER,
        subject: `Nouveau message client — ${esc(conv.sujet)}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
            <h2>Réponse de ${esc(conv.client_prenom || conv.client_nom)}</h2>
            <p><strong>Sujet :</strong> ${esc(conv.sujet)}</p>
            <div style="background:#f5f5f5;padding:1rem;border-radius:8px;">${esc(contenu).replace(/\n/g,'<br>')}</div>
            <p><a href="${process.env.APP_URL}/admin/messages.html">Répondre →</a></p>
          </div>`
      });
    }

    res.status(201).json({ success: true });
  } catch (err) {
    console.error('[messages POST /:id/reply]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── ADMIN : toutes les conversations ── */
router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*, u.nom AS client_nom, u.prenom AS client_prenom, u.email AS client_email,
        (SELECT COUNT(*) FROM conversation_messages m WHERE m.conversation_id = c.id AND m.lu = 0 AND m.expediteur = 'client') AS non_lus
      FROM conversations c
      JOIN users u ON c.client_id = u.id
      ORDER BY c.date_activite DESC
      LIMIT 500
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[messages GET /]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── ADMIN : fermer/rouvrir une conversation ── */
router.put('/:id/statut', auth, requireAdmin, async (req, res) => {
  try {
    const { statut } = req.body;
    if (!['ouvert', 'ferme'].includes(statut))
      return res.status(400).json({ success: false, message: 'Statut invalide' });
    await pool.query('UPDATE conversations SET statut = ? WHERE id = ?', [statut, req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('[messages PUT /:id/statut]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── ADMIN : supprimer une conversation ── */
router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM conversations WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Conversation introuvable' });
    res.json({ success: true });
  } catch (err) {
    console.error('[messages DELETE]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
