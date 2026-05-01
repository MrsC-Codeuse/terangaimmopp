const express = require('express');
const router = express.Router();
const pool = require('../db');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');

router.use(auth, requireAdmin);

router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nom, prenom, email, telephone, role, actif, date_inscription FROM users ORDER BY date_inscription DESC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[users]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nom, prenom, email, telephone, role, actif, date_inscription FROM users WHERE id = ?',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Utilisateur introuvable' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('[users]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { nom, prenom, telephone, actif, role } = req.body;
    const VALID_ROLES = ['client', 'admin'];
    if (role !== undefined && !VALID_ROLES.includes(role))
      return res.status(400).json({ success: false, message: 'Rôle invalide (client ou admin)' });

    const fields = ['nom=?', 'prenom=?', 'telephone=?', 'actif=?'];
    const values = [nom, prenom, telephone || null, actif !== undefined ? actif : 1];
    if (role !== undefined) { fields.push('role=?'); values.push(role); }
    values.push(req.params.id);

    const [result] = await pool.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id=?`, values
    );
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Utilisateur introuvable' });
    res.json({ success: true, message: 'Utilisateur mis à jour' });
  } catch (err) {
    console.error('[users]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (req.params.id == 1)
      return res.status(403).json({ success: false, message: 'Impossible de supprimer le compte admin principal' });
    const [result] = await pool.query('DELETE FROM users WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Utilisateur introuvable' });
    res.json({ success: true, message: 'Utilisateur supprimé' });
  } catch (err) {
    console.error('[users]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
