const express = require('express');
const router = express.Router();
const pool = require('../db');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');
const { sendMail } = require('../utils/mailer');

const TYPE_LABELS   = { visite: 'Visite', location: 'Location', achat: 'Achat' };
const STATUT_LABELS = { 'en attente': 'En attente', confirmee: 'Confirmée', annulee: 'Annulée', terminee: 'Terminée' };

function emailLayout(content) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/></head>
  <body style="margin:0;padding:0;background:#F8F4EF;font-family:Arial,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F4EF;padding:40px 20px;">
      <tr><td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
          <!-- Header -->
          <tr><td style="background:#1C1C1C;border-radius:8px 8px 0 0;padding:28px 32px;text-align:center;">
            <span style="font-size:1.4rem;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">
              Teranga <span style="color:#B08D57;">Immo</span>
            </span>
          </td></tr>
          <!-- Body -->
          <tr><td style="background:#FFFFFF;padding:36px 32px;border-left:1px solid #E8E2D9;border-right:1px solid #E8E2D9;">
            ${content}
          </td></tr>
          <!-- Footer -->
          <tr><td style="background:#F8F4EF;border:1px solid #E8E2D9;border-top:none;border-radius:0 0 8px 8px;
                          padding:20px 32px;text-align:center;">
            <p style="margin:0;font-size:0.78rem;color:#9A8A7A;">
              Teranga Immo · Almadies, Dakar, Sénégal<br/>
              <a href="mailto:contact@terangaimmo.sn" style="color:#B08D57;text-decoration:none;">contact@terangaimmo.sn</a>
              &nbsp;·&nbsp; +221 33 000 00 00
            </p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body></html>`;
}

/* Rate-limiter : max 10 réservations par utilisateur par heure */
const resaStore = new Map();
function checkResaLimit(userId) {
  const now = Date.now();
  const win = 60 * 60 * 1000;
  const e = resaStore.get(userId);
  if (!e || now - e.start > win) { resaStore.set(userId, { count: 1, start: now }); return null; }
  e.count++;
  if (e.count > 10) return 'Trop de demandes de réservation. Réessayez dans 1 heure.';
  return null;
}

router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.id, r.bien_id, r.client_id, r.date_debut, r.date_fin, r.type, r.statut, r.message, r.date_creation,
             b.titre AS bien_titre, b.localisation AS bien_localisation, b.type AS bien_type,
             u.nom AS client_nom, u.prenom AS client_prenom, u.email AS client_email
      FROM reservations r
      JOIN biens b ON r.bien_id = b.id
      JOIN users u ON r.client_id = u.id
      ORDER BY r.date_creation DESC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[reservations]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.get('/mes', auth, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*, b.titre AS bien_titre, b.localisation AS bien_localisation,
             b.type AS bien_type, b.image AS bien_image, b.prix AS bien_prix
      FROM reservations r
      JOIN biens b ON r.bien_id = b.id
      WHERE r.client_id = ?
      ORDER BY r.date_creation DESC
    `, [req.user.id]);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[reservations]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

// GET /api/reservations/stats/monthly — réservations par mois (12 derniers mois)
router.get('/stats/monthly', auth, requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT DATE_FORMAT(date_creation, '%Y-%m') AS mois, COUNT(*) AS total,
             SUM(statut = 'confirmee') AS confirmees,
             SUM(statut = 'annulee') AS annulees
      FROM reservations
      WHERE date_creation >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
      GROUP BY mois ORDER BY mois ASC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*, b.titre AS bien_titre, b.localisation AS bien_localisation, b.type AS bien_type,
             u.nom AS client_nom, u.prenom AS client_prenom, u.email AS client_email
      FROM reservations r
      JOIN biens b ON r.bien_id = b.id
      JOIN users u ON r.client_id = u.id
      WHERE r.id = ?
    `, [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Réservation introuvable' });
    const resa = rows[0];
    if (req.user.role !== 'admin' && resa.client_id !== req.user.id)
      return res.status(403).json({ success: false, message: 'Accès refusé' });
    res.json({ success: true, data: resa });
  } catch (err) {
    console.error('[reservations]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.post('/', auth, async (req, res) => {
  const rateLimitMsg = checkResaLimit(req.user.id);
  if (rateLimitMsg) return res.status(429).json({ success: false, message: rateLimitMsg });

  try {
    const { bien_id, date_debut, date_fin, type, message } = req.body;
    if (!bien_id || !date_debut || !type)
      return res.status(400).json({ success: false, message: 'Champs requis : bien_id, date_debut, type' });

    const VALID_TYPES_RESA = ['visite', 'location', 'achat'];
    if (!VALID_TYPES_RESA.includes(type))
      return res.status(400).json({ success: false, message: 'Type invalide. Valeurs acceptées : visite, location, achat' });
    if (message && message.length > 2000)
      return res.status(400).json({ success: false, message: 'Message trop long (max 2000 caractères)' });

    // Validation des dates
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const debut = new Date(date_debut);
    if (isNaN(debut.getTime()))
      return res.status(400).json({ success: false, message: 'Date de début invalide' });
    if (debut < today)
      return res.status(400).json({ success: false, message: 'La date de début ne peut pas être dans le passé' });

    if (date_fin) {
      const fin = new Date(date_fin);
      if (isNaN(fin.getTime()))
        return res.status(400).json({ success: false, message: 'Date de fin invalide' });
      if (fin <= debut)
        return res.status(400).json({ success: false, message: 'La date de fin doit être après la date de début' });
    }

    // Limite : max 5 réservations actives par bien et par jour
    const [dayLimit] = await pool.query(`
      SELECT COUNT(*) AS total FROM reservations
      WHERE bien_id = ? AND date_debut = ? AND statut NOT IN ('annulee', 'terminee')
    `, [bien_id, date_debut]);
    if (dayLimit[0].total >= 5)
      return res.status(409).json({ success: false, message: 'Trop de demandes pour ce bien à cette date. Choisissez une autre date.' });

    // Vérification chevauchement de réservations actives (avec ou sans date_fin)
    if (date_fin) {
      const [overlap] = await pool.query(`
        SELECT id FROM reservations
        WHERE bien_id = ? AND statut NOT IN ('annulee', 'terminee')
          AND date_fin IS NOT NULL
          AND date_debut < ? AND date_fin > ?
      `, [bien_id, date_fin, date_debut]);
      if (overlap.length)
        return res.status(409).json({ success: false, message: 'Ce bien est déjà réservé sur ces dates' });
    } else {
      // Visite sans date_fin : vérifier qu'il n'y a pas déjà une visite confirmée le même jour
      const [overlapDay] = await pool.query(`
        SELECT id FROM reservations
        WHERE bien_id = ? AND date_debut = ? AND statut = 'confirmee'
      `, [bien_id, date_debut]);
      if (overlapDay.length)
        return res.status(409).json({ success: false, message: 'Une visite est déjà confirmée à cette date' });
    }

    // Vérification que le bien existe et est disponible
    const [biens] = await pool.query('SELECT * FROM biens WHERE id = ?', [bien_id]);
    if (!biens.length)
      return res.status(404).json({ success: false, message: 'Bien introuvable' });
    const bien = biens[0];
    if (!['à vendre', 'à louer'].includes(bien.statut))
      return res.status(400).json({ success: false, message: 'Ce bien n\'est plus disponible à la réservation.' });

    const [result] = await pool.query(
      'INSERT INTO reservations (bien_id, client_id, date_debut, date_fin, type, message) VALUES (?, ?, ?, ?, ?, ?)',
      [bien_id, req.user.id, date_debut, date_fin || null, type, message || null]
    );

    const typeLabel = TYPE_LABELS[type] || type;
    const prenom = req.user.prenom || req.user.nom || 'Client';
    const appUrl = process.env.APP_URL || 'http://localhost:3000';

    // Email de confirmation au client
    sendMail({
      to: req.user.email,
      subject: `Demande de ${typeLabel} reçue — ${bien.titre}`,
      html: emailLayout(`
        <h2 style="margin:0 0 8px;font-size:1.3rem;color:#1C1C1C;">Demande bien reçue ✓</h2>
        <div style="width:36px;height:2px;background:#B08D57;margin-bottom:24px;"></div>
        <p style="color:#3A3A3A;line-height:1.7;">Bonjour <strong>${prenom}</strong>,</p>
        <p style="color:#3A3A3A;line-height:1.7;">
          Votre demande de <strong>${typeLabel}</strong> pour le bien ci-dessous a été enregistrée avec succès.
          Notre équipe l'examinera et vous contactera dans les plus brefs délais.
        </p>
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F4EF;border:1px solid #E8E2D9;border-radius:6px;padding:20px;margin:24px 0;">
          <tr><td>
            <p style="margin:0 0 8px;font-size:0.75rem;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#B08D57;">Détails de la demande</p>
            <p style="margin:4px 0;color:#1C1C1C;font-size:0.95rem;"><strong>Bien :</strong> ${bien.titre}</p>
            <p style="margin:4px 0;color:#5A5A5A;font-size:0.9rem;"><strong>Localisation :</strong> ${bien.localisation}</p>
            <p style="margin:4px 0;color:#5A5A5A;font-size:0.9rem;"><strong>Type :</strong> ${typeLabel}</p>
            <p style="margin:4px 0;color:#5A5A5A;font-size:0.9rem;"><strong>Date :</strong> ${date_debut}${date_fin ? ' → ' + date_fin : ''}</p>
          </td></tr>
        </table>
        <a href="${appUrl}/client/reservations.html"
           style="display:inline-block;background:#B08D57;color:#FFFFFF;text-decoration:none;
                  padding:12px 28px;border-radius:4px;font-size:0.85rem;font-weight:600;letter-spacing:0.04em;">
          Voir mes réservations →
        </a>
      `)
    });

    // Email de notification à l'admin
    if (process.env.ADMIN_EMAIL) {
      sendMail({
        to: process.env.ADMIN_EMAIL,
        subject: `[Nouvelle demande] ${typeLabel} — ${bien.titre}`,
        html: emailLayout(`
          <h2 style="margin:0 0 8px;font-size:1.3rem;color:#1C1C1C;">Nouvelle demande de ${typeLabel}</h2>
          <div style="width:36px;height:2px;background:#B08D57;margin-bottom:24px;"></div>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F4EF;border:1px solid #E8E2D9;border-radius:6px;padding:20px;margin:0 0 24px;">
            <tr><td>
              <p style="margin:0 0 8px;font-size:0.75rem;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#B08D57;">Client</p>
              <p style="margin:4px 0;color:#1C1C1C;">${prenom} (${req.user.email})</p>
              <p style="margin:16px 0 8px;font-size:0.75rem;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#B08D57;">Bien concerné</p>
              <p style="margin:4px 0;color:#1C1C1C;"><strong>${bien.titre}</strong> — ${bien.localisation}</p>
              <p style="margin:4px 0;color:#5A5A5A;">Type : ${typeLabel} · Date : ${date_debut}${date_fin ? ' → ' + date_fin : ''}</p>
            </td></tr>
          </table>
          <a href="${appUrl}/admin/reservations.html"
             style="display:inline-block;background:#1C1C1C;color:#FFFFFF;text-decoration:none;
                    padding:12px 28px;border-radius:4px;font-size:0.85rem;font-weight:600;letter-spacing:0.04em;">
            Gérer les réservations →
          </a>
        `)
      });
    }

    res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (err) {
    console.error('[reservations/post]', err.message);
    res.status(500).json({ success: false, message: 'Votre demande n\'a pas pu être enregistrée. Veuillez réessayer.' });
  }
});

router.put('/:id/statut', auth, requireAdmin, async (req, res) => {
  const VALID = ['en attente', 'confirmee', 'annulee', 'terminee'];
  const { statut } = req.body;
  if (!statut || !VALID.includes(statut)) {
    return res.status(400).json({ success: false, message: 'Statut invalide.' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const [result] = await conn.query('UPDATE reservations SET statut = ? WHERE id = ?', [statut, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Réservation introuvable' });

    // Email de notification au client
    const [rows] = await conn.query(`
      SELECT r.date_debut, r.date_fin, r.type,
             b.titre AS bien_titre, b.localisation AS bien_localisation,
             u.email AS client_email, u.prenom AS client_prenom, u.nom AS client_nom
      FROM reservations r
      JOIN biens b ON r.bien_id = b.id
      JOIN users u ON r.client_id = u.id
      WHERE r.id = ?
    `, [req.params.id]);

    if (rows.length) {
      const r = rows[0];
      const statutLabel = STATUT_LABELS[statut] || statut;
      const badgeColor = statut === 'confirmee' ? '#16a34a' : statut === 'annulee' ? '#dc2626' : statut === 'terminee' ? '#6b7280' : '#2563eb';
      const prenomClient = r.client_prenom || r.client_nom || 'Client';
      const appUrl = process.env.APP_URL || 'http://localhost:3000';
      const msgExtra = statut === 'confirmee'
        ? '<p style="color:#3A3A3A;line-height:1.7;">Notre équipe vous contactera prochainement pour confirmer les prochaines étapes. Merci de votre confiance.</p>'
        : statut === 'annulee'
        ? '<p style="color:#3A3A3A;line-height:1.7;">N\'hésitez pas à nous contacter pour toute question ou pour soumettre une nouvelle demande.</p>'
        : '';
      sendMail({
        to: r.client_email,
        subject: `Réservation ${statutLabel} — ${r.bien_titre}`,
        html: emailLayout(`
          <h2 style="margin:0 0 8px;font-size:1.3rem;color:#1C1C1C;">Mise à jour de votre réservation</h2>
          <div style="width:36px;height:2px;background:#B08D57;margin-bottom:24px;"></div>
          <p style="color:#3A3A3A;line-height:1.7;">Bonjour <strong>${prenomClient}</strong>,</p>
          <p style="color:#3A3A3A;line-height:1.7;">
            Le statut de votre réservation pour <strong>${r.bien_titre}</strong> vient d'être mis à jour.
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F4EF;border:1px solid #E8E2D9;border-radius:6px;padding:20px;margin:24px 0;">
            <tr><td>
              <p style="margin:0 0 8px;font-size:0.75rem;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#B08D57;">Détails</p>
              <p style="margin:4px 0;color:#1C1C1C;"><strong>${r.bien_titre}</strong> — ${r.bien_localisation}</p>
              <p style="margin:4px 0;color:#5A5A5A;">Période : ${r.date_debut}${r.date_fin ? ' → ' + r.date_fin : ''}</p>
              <p style="margin:12px 0 0;">
                Nouveau statut :
                <span style="display:inline-block;background:${badgeColor};color:#fff;padding:3px 12px;border-radius:20px;font-size:0.8rem;font-weight:700;">
                  ${statutLabel}
                </span>
              </p>
            </td></tr>
          </table>
          ${msgExtra}
          <a href="${appUrl}/client/reservations.html"
             style="display:inline-block;background:#B08D57;color:#FFFFFF;text-decoration:none;
                    padding:12px 28px;border-radius:4px;font-size:0.85rem;font-weight:600;letter-spacing:0.04em;">
            Voir mes réservations →
          </a>
        `)
      });
    }

    // Créer une notification pour le client
    const messages_notif = {
      confirmee: { titre: 'Réservation confirmée ✅', msg: `Votre réservation pour "{bien_titre}" a été confirmée.` },
      annulee:   { titre: 'Réservation annulée',     msg: `Votre réservation pour "{bien_titre}" a été annulée.` },
      terminee:  { titre: 'Réservation terminée',    msg: `Votre réservation pour "{bien_titre}" est terminée.` },
    };

    try {
      const [resaInfo] = await conn.query(
        'SELECT r.client_id, b.titre AS bien_titre FROM reservations r JOIN biens b ON r.bien_id = b.id WHERE r.id = ?',
        [req.params.id]
      );
      if (resaInfo.length) {
        const notif = messages_notif[statut];
        if (notif) {
          const msgFinal = notif.msg.replace('{bien_titre}', resaInfo[0].bien_titre);
          await conn.query(
            'INSERT INTO notifications (user_id, type, titre, message, lien) VALUES (?, ?, ?, ?, ?)',
            [resaInfo[0].client_id, 'reservation', notif.titre, msgFinal, '/client/reservations.html']
          );
        }
      }
    } catch(e) { /* non bloquant */ }

    res.json({ success: true, message: 'Statut mis à jour' });
  } catch (err) {
    console.error('[reservations]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  } finally {
    if (conn) conn.release();
  }
});

// Client : annuler sa propre réservation (si encore en attente)
router.put('/:id/annuler', auth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM reservations WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Réservation introuvable' });
    const resa = rows[0];
    if (resa.client_id !== req.user.id)
      return res.status(403).json({ success: false, message: 'Accès refusé' });
    if (!['en attente'].includes(resa.statut))
      return res.status(400).json({ success: false, message: 'Seules les réservations en attente peuvent être annulées' });
    await pool.query("UPDATE reservations SET statut = 'annulee' WHERE id = ?", [req.params.id]);

    // Email de confirmation d'annulation au client
    const [bienRows] = await pool.query('SELECT titre, localisation FROM biens WHERE id = ?', [resa.bien_id]);
    if (bienRows.length) {
      const bien = bienRows[0];
      const appUrl = process.env.APP_URL || 'http://localhost:3000';
      sendMail({
        to: req.user.email,
        subject: `Annulation confirmée — ${bien.titre}`,
        html: emailLayout(`
          <h2 style="margin:0 0 8px;font-size:1.3rem;color:#1C1C1C;">Annulation confirmée</h2>
          <div style="width:36px;height:2px;background:#B08D57;margin-bottom:24px;"></div>
          <p style="color:#3A3A3A;line-height:1.7;">Votre demande d'annulation a bien été prise en compte.</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F4EF;border:1px solid #E8E2D9;border-radius:6px;padding:20px;margin:24px 0;">
            <tr><td>
              <p style="margin:0 0 4px;color:#1C1C1C;"><strong>${bien.titre}</strong></p>
              <p style="margin:0;color:#5A5A5A;">${bien.localisation}</p>
            </td></tr>
          </table>
          <p style="color:#3A3A3A;line-height:1.7;">
            Vous pouvez soumettre une nouvelle demande à tout moment depuis votre espace client.
          </p>
          <a href="${appUrl}/listing.html"
             style="display:inline-block;background:#B08D57;color:#FFFFFF;text-decoration:none;
                    padding:12px 28px;border-radius:4px;font-size:0.85rem;font-weight:600;letter-spacing:0.04em;">
            Parcourir les biens →
          </a>
        `)
      });
    }

    res.json({ success: true, message: 'Réservation annulée' });
  } catch (err) {
    console.error('[reservations]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM reservations WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Réservation introuvable' });
    res.json({ success: true, message: 'Réservation supprimée' });
  } catch (err) {
    console.error('[reservations]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

module.exports = router;
