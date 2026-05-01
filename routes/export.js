const express = require('express');
const router  = express.Router();
const pool    = require('../db');
const auth    = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');

// ── Helper CSV ──
function buildCsv(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(';'),
    ...rows.map(function(r) {
      return headers.map(function(h) {
        return '"' + String(r[h] ?? '').replace(/"/g, '""') + '"';
      }).join(';');
    })
  ];
  return lines.join('\n');
}

function sendCsv(res, csv, type) {
  const date = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="export-${type}-${date}.csv"`);
  res.send('\uFEFF' + csv);
}

// ── GET /api/export/reservations ──
router.get('/reservations', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        r.id              AS "ID",
        u.nom             AS "Nom",
        u.prenom          AS "Prénom",
        u.email           AS "Email client",
        b.titre           AS "Bien",
        b.localisation    AS "Localisation",
        r.type            AS "Type réservation",
        r.date_debut      AS "Date début",
        r.date_fin        AS "Date fin",
        r.statut          AS "Statut",
        r.date_creation   AS "Date création"
      FROM reservations r
      LEFT JOIN users u ON r.client_id = u.id
      LEFT JOIN biens b ON r.bien_id = b.id
      ORDER BY r.date_creation DESC
    `);

    const formatted = rows.map(function(r) {
      return {
        'ID':               r['ID'],
        'Nom':              r['Nom'] || '',
        'Prénom':           r['Prénom'] || '',
        'Email client':     r['Email client'] || '',
        'Bien':             r['Bien'] || '',
        'Localisation':     r['Localisation'] || '',
        'Type réservation': r['Type réservation'] || '',
        'Date début':       r['Date début'] ? new Date(r['Date début']).toLocaleDateString('fr-FR') : '',
        'Date fin':         r['Date fin']   ? new Date(r['Date fin']).toLocaleDateString('fr-FR')   : '',
        'Statut':           r['Statut'] || '',
        'Date création':    r['Date création'] ? new Date(r['Date création']).toLocaleString('fr-FR') : ''
      };
    });

    sendCsv(res, buildCsv(formatted), 'reservations');
  } catch (err) {
    console.error('[export/reservations]', err.message);
    res.status(500).json({ success: false, message: 'Erreur lors de l\'export' });
  }
});

// ── GET /api/export/biens ──
router.get('/biens', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT id, titre, type, localisation, prix, statut, superficie, date_ajout
      FROM biens
      ORDER BY date_ajout DESC
    `);

    const formatted = rows.map(function(b) {
      return {
        'ID':           b.id,
        'Titre':        b.titre        || '',
        'Type':         b.type         || '',
        'Localisation': b.localisation || '',
        'Prix':         b.prix         || '',
        'Statut':       b.statut       || '',
        'Surface (m²)': b.superficie   || '',
        'Chambres':     b.chambres     || '',
        'Date création': b.date_ajout ? new Date(b.date_ajout).toLocaleString('fr-FR') : ''
      };
    });

    sendCsv(res, buildCsv(formatted), 'biens');
  } catch (err) {
    console.error('[export/biens]', err.message);
    res.status(500).json({ success: false, message: 'Erreur lors de l\'export' });
  }
});

// ── GET /api/export/contacts ──
router.get('/contacts', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT id, nom, email, telephone, objet, message, date_envoi
      FROM contacts
      ORDER BY date_envoi DESC
    `);

    const formatted = rows.map(function(c) {
      const msg = (c.message || '');
      return {
        'ID':              c.id,
        'Nom':             c.nom       || '',
        'Email':           c.email     || '',
        'Téléphone':       c.telephone || '',
        'Objet':           c.objet     || '',
        'Extrait message': msg.length > 100 ? msg.substring(0, 100) + '…' : msg,
        'Date':            c.date_envoi ? new Date(c.date_envoi).toLocaleString('fr-FR') : ''
      };
    });

    sendCsv(res, buildCsv(formatted), 'contacts');
  } catch (err) {
    console.error('[export/contacts]', err.message);
    res.status(500).json({ success: false, message: 'Erreur lors de l\'export' });
  }
});

module.exports = router;
