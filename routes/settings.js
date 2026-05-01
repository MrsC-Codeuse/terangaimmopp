const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const auth    = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');

/* ── Auto-create settings_history table ── */
pool.query(`
  CREATE TABLE IF NOT EXISTS settings_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    admin_id INT NOT NULL,
    admin_nom VARCHAR(255) NOT NULL,
    champs_modifies TEXT NOT NULL,
    nb_modifications INT NOT NULL DEFAULT 1,
    date_modification TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`).catch(e => console.warn('[settings] settings_history:', e.message));

/* ── Multer pour les uploads CMS ── */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../public/uploads/cms');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `cms-${Date.now()}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Seules les images sont acceptées.'));
  }
});

/* ── GET /api/settings ──────────────────────────────────────────
   Retourne un objet PLAT { cle: valeur } utilisable directement
   par le CMS et par settings-loader.js côté client.
─────────────────────────────────────────────────────────────── */
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT cle, valeur FROM settings ORDER BY cle');
    const data = {};
    rows.forEach(r => { data[r.cle] = r.valeur; });
    res.json({ success: true, data });
  } catch (err) {
    console.error('[settings]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── PUT /api/settings ─────────────────────────────────────────
   Corps JSON : { "hero.titre": "...", "couleur.accent": "#..." }
   Upsert chaque clé.
─────────────────────────────────────────────────────────────── */
const ALLOWED_KEYS = new Set([
  'hero.titre','hero.sous_titre','hero.image','hero.gradient',
  'logo.url',
  'couleur.accent','couleur.fond','couleur.texte',
  'typo.heading','typo.body',
  'stats.biens','stats.clients','stats.annees','stats.villes',
  'section.stats.visible','section.vedette.visible','section.avantages.visible',
  'section.temoignages.visible','section.cta.visible',
  'bg.stats','bg.avantages','bg.temoignages','bg.cta','bg.vedette',
  'cta.titre','cta.sous_titre',
  'temoignages',
  'agence.nom','agence.description','agence.telephone','agence.email','agence.adresse',
  'apropos.image',
]);

router.put('/', [auth, requireAdmin], async (req, res) => {
  try {
    const updates = req.body;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ success: false, message: 'Corps de requête invalide.' });
    }
    const entries = Object.entries(updates).filter(([cle]) => ALLOWED_KEYS.has(cle));
    if (!entries.length) return res.json({ success: true });

    const errors = [];
    for (const [cle, valeur] of entries) {
      const val = typeof valeur === 'object' ? JSON.stringify(valeur) : String(valeur ?? '');
      try {
        await pool.query(
          'INSERT INTO settings (cle, valeur) VALUES (?, ?) ON DUPLICATE KEY UPDATE valeur = VALUES(valeur)',
          [cle, val]
        );
      } catch (e) {
        console.error(`[settings PUT] Erreur clé "${cle}":`, e.message);
        errors.push(cle);
      }
    }

    if (errors.length) {
      return res.status(500).json({ success: false, message: `Échec pour les clés : ${errors.join(', ')}` });
    }

    // Enregistrer dans l'historique
    try {
      const adminNom = `${req.user.prenom || ''} ${req.user.nom || ''}`.trim() || req.user.email;
      const champsModifies = entries.map(([cle]) => cle).join(', ');
      await pool.query(
        'INSERT INTO settings_history (admin_id, admin_nom, champs_modifies, nb_modifications) VALUES (?, ?, ?, ?)',
        [req.user.id, adminNom, champsModifies, entries.length]
      );
      // Garder seulement les 100 dernières entrées
      await pool.query(`
        DELETE FROM settings_history WHERE id NOT IN (
          SELECT id FROM (SELECT id FROM settings_history ORDER BY date_modification DESC LIMIT 100) t
        )
      `);
    } catch (e) { console.warn('[settings history]', e.message); }

    res.json({ success: true });
  } catch (err) {
    console.error('[settings PUT]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── GET /api/settings/history ─────────────────────────────────
   Retourne les 20 dernières modifications CMS
─────────────────────────────────────────────────────────────── */
router.get('/history', [auth, requireAdmin], async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT id, admin_nom, champs_modifies, nb_modifications, date_modification
      FROM settings_history
      ORDER BY date_modification DESC
      LIMIT 20
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[settings/history]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── GET /api/settings/media ───────────────────────────────────
   Liste les fichiers dans /public/uploads/cms/
─────────────────────────────────────────────────────────────── */
router.get('/media', [auth, requireAdmin], (req, res) => {
  try {
    const dir = path.join(__dirname, '../public/uploads/cms');
    if (!fs.existsSync(dir)) return res.json({ success: true, data: [] });

    const files = fs.readdirSync(dir)
      .filter(f => /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(f))
      .map(f => {
        const stats = fs.statSync(path.join(dir, f));
        return {
          name: f,
          url:  `/uploads/cms/${f}`,
          size: stats.size,
          date: stats.mtime.toISOString()
        };
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json({ success: true, data: files });
  } catch (err) {
    console.error('[settings]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── POST /api/settings/media ──────────────────────────────────
   Upload une image, retourne son URL publique.
   Peut aussi sauvegarder la clé settings si ?cle= est fourni.
─────────────────────────────────────────────────────────────── */
router.post('/media', [auth, requireAdmin], upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Aucun fichier reçu.' });
  const url = `/uploads/cms/${req.file.filename}`;

  /* Si une clé settings est indiquée, on sauvegarde l'URL directement */
  const cle = req.body.cle || req.query.cle;
  if (cle) {
    try {
      await pool.query(
        'INSERT INTO settings (cle, valeur) VALUES (?, ?) ON DUPLICATE KEY UPDATE valeur = VALUES(valeur)',
        [cle, url]
      );
    } catch (_) { /* non bloquant */ }
  }

  res.json({ success: true, data: { url, filename: req.file.filename } });
});

/* ── DELETE /api/settings/media ────────────────────────────────
   Corps JSON : { filename: "cms-xxx.jpg" }
─────────────────────────────────────────────────────────────── */
router.delete('/media', [auth, requireAdmin], (req, res) => {
  try {
    const { filename } = req.body;
    if (!filename || filename.includes('..') || filename.includes('/'))
      return res.status(400).json({ success: false, message: 'Fichier invalide.' });

    const filePath = path.join(__dirname, '../public/uploads/cms', path.basename(filename));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ success: true });
  } catch (err) {
    console.error('[settings]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
