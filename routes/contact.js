const express = require('express');
const router = express.Router();
const pool = require('../db');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');

/* Rate limiter in-memory : 5 messages / IP / heure */
const contactAttempts = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, e] of contactAttempts.entries()) if (now - e.start > 3600000) contactAttempts.delete(k);
}, 3600000);

function checkContactLimit(ip) {
  const now = Date.now();
  const entry = contactAttempts.get(ip);
  if (!entry || now - entry.start > 3600000) { contactAttempts.set(ip, { count: 1, start: now }); return null; }
  entry.count++;
  if (entry.count > 5) return 'Trop de messages envoyés. Réessayez dans 1 heure.';
  return null;
}

/* Crée la table contacts si elle n'existe pas encore */
async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nom VARCHAR(100) NOT NULL,
      email VARCHAR(255) NOT NULL,
      telephone VARCHAR(30),
      objet VARCHAR(255),
      message TEXT NOT NULL,
      lu TINYINT(1) DEFAULT 0,
      date_envoi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}
ensureTable().catch(e => console.warn('[contacts] ensureTable:', e.message));

/* POST /api/contact — public */
router.post('/', async (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const blocked = checkContactLimit(ip);
  if (blocked) return res.status(429).json({ success: false, message: blocked });

  try {
    const { nom, email, telephone, objet, message } = req.body;

    if (!nom || !email || !message)
      return res.status(400).json({ success: false, message: 'Champs requis : nom, email, message' });

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ success: false, message: 'Email invalide' });

    if (nom.length > 100)
      return res.status(400).json({ success: false, message: 'Nom trop long (max 100 caractères)' });
    if (objet && objet.length > 255)
      return res.status(400).json({ success: false, message: 'Objet trop long (max 255 caractères)' });
    if (message.length > 5000)
      return res.status(400).json({ success: false, message: 'Message trop long (max 5000 caractères)' });

    await pool.query(
      'INSERT INTO contacts (nom, email, telephone, objet, message) VALUES (?, ?, ?, ?, ?)',
      [nom.trim(), email.trim(), telephone?.trim() || null, objet?.trim() || null, message.trim()]
    );

    res.status(201).json({ success: true, message: 'Message envoyé avec succès' });
  } catch (err) {
    console.error('[contact POST]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur, réessayez plus tard.' });
  }
});

/* GET /api/contact — admin seulement */
router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM contacts ORDER BY date_envoi DESC');
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[contact]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* POST /api/contact/:id/reply — répondre par email */
router.post('/:id/reply', auth, requireAdmin, async (req, res) => {
  try {
    const { reponse } = req.body;
    if (!reponse || !reponse.trim())
      return res.status(400).json({ success: false, message: 'Réponse requise' });

    const [rows] = await pool.query('SELECT * FROM contacts WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Message introuvable' });
    const contact = rows[0];

    const { sendMail } = require('../utils/mailer');
    sendMail({
      to: contact.email,
      subject: `Réponse à votre message — ${contact.objet || 'Teranga Immo'}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
          <h2 style="color:#1a1a2e;">Réponse de Teranga Immo</h2>
          <p>Bonjour <strong>${contact.nom}</strong>,</p>
          <p>En réponse à votre message${contact.objet ? ' concernant <em>' + contact.objet + '</em>' : ''} :</p>
          <div style="background:#f5f5f5;border-radius:8px;padding:1rem;margin:1rem 0;line-height:1.6;">${reponse.replace(/\n/g,'<br>')}</div>
          <p style="color:#888;font-size:0.85rem;">— Teranga Immo</p>
        </div>`
    });

    await pool.query('UPDATE contacts SET lu = 1 WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Réponse envoyée' });
  } catch (err) {
    console.error('[contact reply]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* PUT /api/contact/:id/lu — marquer comme lu */
router.put('/:id/lu', auth, requireAdmin, async (req, res) => {
  try {
    await pool.query('UPDATE contacts SET lu = 1 WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('[contact]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* DELETE /api/contact/:id */
router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM contacts WHERE id = ?', [req.params.id]);
    if (!result.affectedRows)
      return res.status(404).json({ success: false, message: 'Message introuvable' });
    res.json({ success: true });
  } catch (err) {
    console.error('[contact]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
