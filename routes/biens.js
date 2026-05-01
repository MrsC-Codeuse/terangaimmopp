const express = require('express');
const router = express.Router();
const pool = require('../db');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');

// Compresse et redimensionne une image uploadée (max 1400px, WebP, qualité 82)
async function optimizeImage(filePath) {
  const dir  = path.dirname(filePath);
  const base = path.basename(filePath, path.extname(filePath));
  const tmp  = path.join(dir, `${base}_tmp.webp`);
  const out  = path.join(dir, `${base}.webp`);
  // Toujours écrire dans un fichier temporaire pour éviter la collision
  // lorsque l'input est déjà .webp (même chemin source/destination)
  await sharp(filePath)
    .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(tmp);
  fs.unlinkSync(filePath);
  fs.renameSync(tmp, out);
  return out;
}

// Migration colonne video_url (errno 1060 = colonne déjà existante)
pool.query(`ALTER TABLE biens ADD COLUMN video_url VARCHAR(500) DEFAULT NULL`)
  .catch(e => { if (e.errno !== 1060) console.warn('[biens] video_url column:', e.message); });

// Migration table bien_photos
pool.query(`
  CREATE TABLE IF NOT EXISTS bien_photos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bien_id INT NOT NULL,
    url VARCHAR(500) NOT NULL,
    ordre INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bien_id) REFERENCES biens(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`).catch(e => console.warn('[biens] bien_photos table:', e.message));

// Migrations colonnes pièces (errno 1060 = colonne déjà existante)
for (const col of ['nb_chambres', 'nb_sdb', 'nb_salons', 'nb_cuisines', 'nb_garages']) {
  pool.query(`ALTER TABLE biens ADD COLUMN ${col} INT DEFAULT NULL`)
    .catch(e => { if (e.errno !== 1060) console.warn(`[biens] ${col}:`, e.message); });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../public/uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `bien-${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExt  = /jpeg|jpg|png|webp/;
    const allowedMime = /image\/(jpeg|png|webp)/;
    if (!allowedExt.test(path.extname(file.originalname).toLowerCase()) || !allowedMime.test(file.mimetype))
      return cb(new Error('Seules les images JPEG, PNG et WebP sont acceptées'));
    cb(null, true);
  }
});

router.get('/', async (req, res) => {
  try {
    const { type, statut, localisation, budget, limit, all, page, sup_min, sup_max, sort } = req.query;
    const params = [];
    const conditions = [];

    // Public : biens actifs seulement (admin passe ?all=1)
    if (!all) { conditions.push('statut IN (?, ?)'); params.push('à vendre', 'à louer'); }

    // Type : un ou plusieurs (ex: type=villa&type=maison)
    if (type) {
      const types = Array.isArray(type) ? type : [type];
      conditions.push(`type IN (${types.map(() => '?').join(',')})`);
      params.push(...types);
    }
    if (statut)       { conditions.push('statut = ?');           params.push(statut); }
    if (localisation) { conditions.push('localisation LIKE ?');  params.push(`%${localisation}%`); }
    if (budget)       { conditions.push('prix <= ?');            params.push(Number(budget)); }
    if (sup_min)      { conditions.push('superficie >= ?');      params.push(Number(sup_min)); }
    if (sup_max)      { conditions.push('superficie <= ?');      params.push(Number(sup_max)); }

    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const orderMap = { 'prix-asc': 'prix ASC', 'prix-desc': 'prix DESC', 'surface': 'superficie DESC' };
    const order = orderMap[sort] || 'date_ajout DESC';

    // Mode paginé (quand le listing passe ?page=)
    if (page) {
      const pageSize = Math.max(1, Math.min(50, parseInt(limit) || 6));
      const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM biens${where}`, params);
      const pages = Math.ceil(total / pageSize) || 1;
      const pageNum  = Math.max(1, Math.min(parseInt(page) || 1, pages));
      const offset   = (pageNum - 1) * pageSize;
      const [rows] = await pool.query(
        `SELECT * FROM biens${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
      return res.json({ success: true, data: rows, total, page: pageNum, pages });
    }

    // Mode classique (homepage avec ?limit=6, admin, etc.)
    let query = `SELECT * FROM biens${where} ORDER BY ${order}`;
    if (limit && Number(limit) > 0) { query += ' LIMIT ?'; params.push(Number(limit)); }
    const [rows] = await pool.query(query, params);
    res.json({ success: true, data: rows, total: rows.length });
  } catch (err) {
    console.error('[biens]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// GET /api/biens/stats/types — biens par type
router.get('/stats/types', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT type, COUNT(*) AS total FROM biens GROUP BY type ORDER BY total DESC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// GET /api/biens/localisations — liste des localisations distinctes
router.get('/localisations', async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT DISTINCT localisation FROM biens WHERE localisation IS NOT NULL AND localisation != '' ORDER BY localisation ASC"
    );
    res.json({ success: true, data: rows.map(r => r.localisation) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM biens WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Bien introuvable' });
    const bien = rows[0];
    const [photos] = await pool.query(
      'SELECT id, url, ordre FROM bien_photos WHERE bien_id = ? ORDER BY ordre ASC, id ASC',
      [req.params.id]
    );
    bien.photos = photos;
    res.json({ success: true, data: bien });
  } catch (err) {
    console.error('[biens]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

const VALID_TYPES   = ['maison', 'appartement', 'terrain', 'villa', 'bureau'];
const VALID_STATUTS = ['à vendre', 'à louer', 'vendu', 'loué'];

router.post('/', auth, requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const { titre, type, prix, superficie, localisation, description, statut, video_url,
            nb_chambres, nb_sdb, nb_salons, nb_cuisines, nb_garages } = req.body;
    if (!titre || !type || !prix || !localisation) {
      return res.status(400).json({ success: false, message: 'Champs requis manquants : titre, type, prix, localisation' });
    }
    if (!VALID_TYPES.includes(type))
      return res.status(400).json({ success: false, message: `Type invalide. Valeurs acceptées : ${VALID_TYPES.join(', ')}` });
    if (statut && !VALID_STATUTS.includes(statut))
      return res.status(400).json({ success: false, message: `Statut invalide. Valeurs acceptées : ${VALID_STATUTS.join(', ')}` });
    if (Number(prix) <= 0 || isNaN(Number(prix)))
      return res.status(400).json({ success: false, message: 'Prix invalide (doit être supérieur à 0)' });
    if (superficie !== undefined && superficie !== null && superficie !== '' && Number(superficie) < 0)
      return res.status(400).json({ success: false, message: 'Superficie invalide (doit être positive)' });
    if (titre.length > 255)
      return res.status(400).json({ success: false, message: 'Titre trop long (max 255 caractères)' });
    if (description && description.length > 10000)
      return res.status(400).json({ success: false, message: 'Description trop longue (max 10 000 caractères)' });
    let imagePath = req.file ? req.file.path : null;
    if (imagePath) {
      try { imagePath = await optimizeImage(imagePath); } catch(e) { console.warn('[biens/optimize]', e.message); }
    }
    const image = imagePath ? `/uploads/${path.basename(imagePath)}` : null;
    const toInt = v => { if (v === undefined || v === null || v === '') return null; const n = parseInt(v); return isNaN(n) ? null : n; };
    const [result] = await pool.query(
      'INSERT INTO biens (titre, type, prix, superficie, localisation, description, statut, image, video_url, nb_chambres, nb_sdb, nb_salons, nb_cuisines, nb_garages) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [titre, type, prix, superficie || null, localisation, description || null, statut || 'à vendre', image, video_url || null,
       toInt(nb_chambres), toInt(nb_sdb), toInt(nb_salons), toInt(nb_cuisines), toInt(nb_garages)]
    );
    res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (err) {
    console.error('[biens]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.put('/:id', auth, requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const { titre, type, prix, superficie, localisation, description, statut, video_url,
            nb_chambres, nb_sdb, nb_salons, nb_cuisines, nb_garages } = req.body;
    if (type && !VALID_TYPES.includes(type))
      return res.status(400).json({ success: false, message: `Type invalide. Valeurs acceptées : ${VALID_TYPES.join(', ')}` });
    if (statut && !VALID_STATUTS.includes(statut))
      return res.status(400).json({ success: false, message: `Statut invalide. Valeurs acceptées : ${VALID_STATUTS.join(', ')}` });
    if (prix !== undefined && (Number(prix) <= 0 || isNaN(Number(prix))))
      return res.status(400).json({ success: false, message: 'Prix invalide (doit être supérieur à 0)' });
    if (superficie !== undefined && superficie !== null && superficie !== '' && Number(superficie) < 0)
      return res.status(400).json({ success: false, message: 'Superficie invalide (doit être positive)' });
    if (titre && titre.length > 255)
      return res.status(400).json({ success: false, message: 'Titre trop long (max 255 caractères)' });
    if (description && description.length > 10000)
      return res.status(400).json({ success: false, message: 'Description trop longue (max 10 000 caractères)' });
    const toInt = v => { if (v === undefined || v === null || v === '') return null; const n = parseInt(v); return isNaN(n) ? null : n; };
    let query, params, image = null;
    if (req.file) {
      // Supprimer l'ancienne image du disque
      const [old] = await pool.query('SELECT image FROM biens WHERE id = ?', [req.params.id]);
      if (old.length && old[0].image) {
        const oldPath = path.join(__dirname, '../public', old[0].image);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }

      let newPath = req.file.path;
      try { newPath = await optimizeImage(newPath); } catch(e) { console.warn('[biens/optimize]', e.message); }
      image = `/uploads/${path.basename(newPath)}`;
      query = 'UPDATE biens SET titre=?, type=?, prix=?, superficie=?, localisation=?, description=?, statut=?, image=?, video_url=?, nb_chambres=?, nb_sdb=?, nb_salons=?, nb_cuisines=?, nb_garages=? WHERE id=?';
      params = [titre, type, prix, superficie || null, localisation, description || null, statut, image, video_url || null,
                toInt(nb_chambres), toInt(nb_sdb), toInt(nb_salons), toInt(nb_cuisines), toInt(nb_garages), req.params.id];
    } else {
      query = 'UPDATE biens SET titre=?, type=?, prix=?, superficie=?, localisation=?, description=?, statut=?, video_url=?, nb_chambres=?, nb_sdb=?, nb_salons=?, nb_cuisines=?, nb_garages=? WHERE id=?';
      params = [titre, type, prix, superficie || null, localisation, description || null, statut, video_url || null,
                toInt(nb_chambres), toInt(nb_sdb), toInt(nb_salons), toInt(nb_cuisines), toInt(nb_garages), req.params.id];
    }
    const [result] = await pool.query(query, params);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Bien introuvable' });
    res.json({ success: true, message: 'Bien mis à jour', data: { image } });
  } catch (err) {
    console.error('[biens]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const [old] = await pool.query('SELECT image FROM biens WHERE id = ?', [req.params.id]);
    const [result] = await pool.query('DELETE FROM biens WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Bien introuvable' });
    if (old.length && old[0].image) {
      const oldPath = path.join(__dirname, '../public', old[0].image);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    res.json({ success: true, message: 'Bien supprimé' });
  } catch (err) {
    console.error('[biens]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// ── Galerie de photos supplémentaires ──

// POST /api/biens/:id/photos — upload une photo supplémentaire
router.post('/:id/photos', auth, requireAdmin, upload.single('photo'), async (req, res) => {
  try {
    const bienId = req.params.id;
    const [rows] = await pool.query('SELECT id FROM biens WHERE id = ?', [bienId]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Bien introuvable' });
    if (!req.file) return res.status(400).json({ success: false, message: 'Aucune photo fournie' });
    let newPath = req.file.path;
    try { newPath = await optimizeImage(newPath); } catch(e) { console.warn('[biens/photos/optimize]', e.message); }
    const url = `/uploads/${path.basename(newPath)}`;
    const [[{ maxOrdre }]] = await pool.query(
      'SELECT COALESCE(MAX(ordre), -1) AS maxOrdre FROM bien_photos WHERE bien_id = ?', [bienId]
    );
    const ordre = maxOrdre + 1;
    const [result] = await pool.query(
      'INSERT INTO bien_photos (bien_id, url, ordre) VALUES (?, ?, ?)',
      [bienId, url, ordre]
    );
    res.status(201).json({ success: true, data: { id: result.insertId, url, ordre } });
  } catch (err) {
    console.error('[biens/photos]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// DELETE /api/biens/:id/photos/:photoId — supprimer une photo
router.delete('/:id/photos/:photoId', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM bien_photos WHERE id = ? AND bien_id = ?',
      [req.params.photoId, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Photo introuvable' });
    const photo = rows[0];
    await pool.query('DELETE FROM bien_photos WHERE id = ?', [photo.id]);
    if (photo.url) {
      const filePath = path.join(__dirname, '../public', photo.url);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    res.json({ success: true, message: 'Photo supprimée' });
  } catch (err) {
    console.error('[biens/photos]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// PUT /api/biens/:id/photos/reorder — réordonner les photos
router.put('/:id/photos/reorder', auth, requireAdmin, async (req, res) => {
  try {
    const { ordre } = req.body;
    if (!Array.isArray(ordre)) return res.status(400).json({ success: false, message: 'Paramètre ordre invalide' });
    for (const item of ordre) {
      await pool.query('UPDATE bien_photos SET ordre = ? WHERE id = ? AND bien_id = ?',
        [item.ordre, item.id, req.params.id]);
    }
    res.json({ success: true, message: 'Ordre mis à jour' });
  } catch (err) {
    console.error('[biens/photos]', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
