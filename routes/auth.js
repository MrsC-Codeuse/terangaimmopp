const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../db');
const auth = require('../middleware/auth');
const { sendMail } = require('../utils/mailer');

/* Crée la table password_resets si absente */
pool.query(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    token VARCHAR(255) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    used TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`).catch(e => console.warn('[auth] password_resets table:', e.message));

/* Crée la table email_verifications si absente */
pool.query(`
  CREATE TABLE IF NOT EXISTS email_verifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token VARCHAR(255) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`).catch(e => console.warn('[auth] email_verifications table:', e.message));

/* Ajoute la colonne email_verified si absente (errno 1060 = colonne déjà existante) */
pool.query(`ALTER TABLE users ADD COLUMN email_verified TINYINT(1) DEFAULT 0`)
  .catch(e => { if (e.errno !== 1060) console.warn('[auth] email_verified column:', e.message); });

const COOKIE_OPTIONS = { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 };

/* ── Rate limiter in-memory générique ── */
function makeRateLimiter(maxAttempts, windowMs, errorMsg) {
  const store = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, e] of store.entries()) if (now - e.windowStart > windowMs) store.delete(k);
  }, windowMs);
  return {
    check(key) {
      const now = Date.now();
      const entry = store.get(key);
      if (!entry || now - entry.windowStart > windowMs) {
        store.set(key, { count: 1, windowStart: now });
        return null;
      }
      entry.count++;
      if (entry.count > maxAttempts) {
        const retryAfter = Math.ceil((windowMs - (now - entry.windowStart)) / 1000 / 60);
        return typeof errorMsg === 'function' ? errorMsg(retryAfter) : errorMsg;
      }
      return null;
    },
    reset(key) { store.delete(key); }
  };
}

const loginLimiter    = makeRateLimiter(5,  15 * 60 * 1000, r => `Trop de tentatives. Réessayez dans ${r} minute(s).`);
const registerLimiter = makeRateLimiter(10, 60 * 60 * 1000, 'Trop de comptes créés depuis cette IP. Réessayez dans 1 heure.');

function checkRateLimit(ip, email) { return loginLimiter.check(ip + ':' + (email || '').toLowerCase()); }
function resetRateLimit(ip, email) { loginLimiter.reset(ip + ':' + (email || '').toLowerCase()); }

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, nom: user.nom, prenom: user.prenom },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES }
  );
}

router.post('/register', async (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const blocked = registerLimiter.check(ip);
  if (blocked) return res.status(429).json({ success: false, message: blocked });

  try {
    const { nom, prenom, email, password, telephone } = req.body;
    if (!nom || !prenom || !email || !password)
      return res.status(400).json({ success: false, message: 'Champs requis : nom, prenom, email, password' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ success: false, message: 'Email invalide' });
    if (password.length < 8)
      return res.status(400).json({ success: false, message: 'Mot de passe trop court (8 caractères minimum)' });

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length)
      return res.status(409).json({ success: false, message: 'Email déjà utilisé' });

    const password_hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO users (nom, prenom, email, password_hash, telephone, role) VALUES (?, ?, ?, ?, ?, ?)',
      [nom, prenom, email, password_hash, telephone || null, 'client']
    );
    const insertId = result.insertId;

    // Créer token de vérification
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h
    await pool.query(
      'INSERT INTO email_verifications (user_id, token, expires_at) VALUES (?, ?, ?)',
      [insertId, verifyToken, verifyExpires]
    );

    // Envoyer email de vérification
    const verifyUrl = `${process.env.APP_URL || 'http://localhost:3000'}/verify-email.html?token=${verifyToken}`;
    sendMail({
      to: email,
      subject: 'Confirmez votre adresse email — Teranga Immo',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
          <h2 style="color:#1a1a2e;">Confirmez votre email</h2>
          <p>Bonjour <strong>${prenom || nom}</strong>,</p>
          <p>Merci de vous être inscrit sur Teranga Immo. Cliquez sur le bouton ci-dessous pour confirmer votre adresse email :</p>
          <div style="text-align:center;margin:2rem 0;">
            <a href="${verifyUrl}" style="background:#C8A96E;color:#fff;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:bold;">
              Confirmer mon email
            </a>
          </div>
          <p style="color:#888;font-size:0.85rem;">Ce lien est valable 24 heures. Si vous n'avez pas créé de compte, ignorez cet email.</p>
        </div>`
    }).catch(() => {}); // Non bloquant

    const user = { id: insertId, email, role: 'client', nom, prenom };
    res.cookie('token', signToken(user), COOKIE_OPTIONS);
    res.status(201).json({ success: true, data: { id: user.id, nom, prenom, email, role: 'client', email_verified: 0 } });
  } catch (err) {
    console.error('[auth/register]', err.message);
    res.status(500).json({ success: false, message: 'Impossible de créer le compte. Veuillez réessayer.' });
  }
});

router.post('/login', async (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const { email } = req.body;
  const blocked = checkRateLimit(ip, email);
  if (blocked) return res.status(429).json({ success: false, message: blocked });

  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ success: false, message: 'Email et mot de passe requis' });

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (!rows.length)
      return res.status(401).json({ success: false, message: 'Identifiants incorrects' });

    const user = rows[0];
    if (!user.actif)
      return res.status(403).json({ success: false, message: 'Compte désactivé' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid)
      return res.status(401).json({ success: false, message: 'Identifiants incorrects' });

    resetRateLimit(ip, email);
    const payload = { id: user.id, email: user.email, role: user.role, nom: user.nom, prenom: user.prenom };
    res.cookie('token', signToken(payload), COOKIE_OPTIONS);
    res.json({ success: true, data: { id: user.id, nom: user.nom, prenom: user.prenom, email: user.email, role: user.role } });
  } catch (err) {
    console.error('[auth/login]', err.message);
    res.status(500).json({ success: false, message: 'Connexion impossible. Veuillez réessayer.' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ success: true, message: 'Déconnecté' });
});

router.get('/me', auth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, nom, prenom, email, role, telephone, email_verified FROM users WHERE id = ?', [req.user.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Utilisateur introuvable' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('[auth] me:', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.put('/me/password', auth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword)
      return res.status(400).json({ success: false, message: 'Mot de passe actuel et nouveau mot de passe requis' });
    if (newPassword.length < 8)
      return res.status(400).json({ success: false, message: 'Nouveau mot de passe trop court (8 caractères minimum)' });

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Utilisateur introuvable' });

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) return res.status(401).json({ success: false, message: 'Mot de passe actuel incorrect' });

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.json({ success: true, message: 'Mot de passe modifié avec succès' });
  } catch (err) {
    console.error('[auth]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

router.put('/me', auth, async (req, res) => {
  try {
    const { nom, prenom, telephone } = req.body;
    if (!nom || !prenom) return res.status(400).json({ success: false, message: 'Nom et prénom requis' });
    await pool.query(
      'UPDATE users SET nom=?, prenom=?, telephone=? WHERE id=?',
      [nom, prenom, telephone || null, req.user.id]
    );
    res.json({ success: true, message: 'Profil mis à jour' });
  } catch (err) {
    console.error('[auth]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── POST /api/auth/forgot-password ── */
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Email requis' });

    const [users] = await pool.query('SELECT id, nom, prenom FROM users WHERE email = ? AND actif = 1', [email]);
    // Toujours répondre OK pour ne pas révéler si l'email existe
    if (!users.length) return res.json({ success: true, message: 'Si cet email existe, un lien a été envoyé.' });

    const user = users[0];
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 heure

    // Invalider les anciens tokens
    await pool.query('DELETE FROM password_resets WHERE email = ?', [email]);
    await pool.query(
      'INSERT INTO password_resets (email, token, expires_at) VALUES (?, ?, ?)',
      [email, tokenHash, expiresAt]
    );

    const resetUrl = `${process.env.APP_URL || 'http://localhost:3000'}/reset-password.html?token=${token}`;
    sendMail({
      to: email,
      subject: 'Réinitialisation de votre mot de passe — Teranga Immo',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
          <h2 style="color:#1a1a2e;">Réinitialisation du mot de passe</h2>
          <p>Bonjour <strong>${user.prenom || user.nom}</strong>,</p>
          <p>Vous avez demandé à réinitialiser votre mot de passe. Cliquez sur le bouton ci-dessous :</p>
          <div style="text-align:center;margin:2rem 0;">
            <a href="${resetUrl}" style="background:#C8A96E;color:#fff;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:bold;">
              Réinitialiser mon mot de passe
            </a>
          </div>
          <p style="color:#888;font-size:0.85rem;">Ce lien est valable 1 heure. Si vous n'avez pas fait cette demande, ignorez cet email.</p>
          <p style="color:#888;font-size:0.85rem;">— Teranga Immo</p>
        </div>`
    });

    res.json({ success: true, message: 'Si cet email existe, un lien a été envoyé.' });
  } catch (err) {
    console.error('[auth]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── POST /api/auth/reset-password ── */
router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password)
      return res.status(400).json({ success: false, message: 'Token et mot de passe requis' });
    if (password.length < 8)
      return res.status(400).json({ success: false, message: 'Mot de passe trop court (8 caractères minimum)' });

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const [rows] = await pool.query(
      'SELECT * FROM password_resets WHERE token = ? AND used = 0 AND expires_at > NOW()',
      [tokenHash]
    );
    if (!rows.length)
      return res.status(400).json({ success: false, message: 'Lien invalide ou expiré' });

    const reset = rows[0];
    const hash = await bcrypt.hash(password, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE email = ?', [hash, reset.email]);
    await pool.query('UPDATE password_resets SET used = 1 WHERE token = ?', [token]);

    res.json({ success: true, message: 'Mot de passe réinitialisé avec succès' });
  } catch (err) {
    console.error('[auth]', err.message); res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── GET /api/auth/verify-email ── */
router.get('/verify-email', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ success: false, message: 'Token manquant' });

    const [rows] = await pool.query(
      'SELECT * FROM email_verifications WHERE token = ? AND expires_at > NOW()',
      [token]
    );
    if (!rows.length)
      return res.status(400).json({ success: false, message: 'Lien invalide ou expiré' });

    await pool.query('UPDATE users SET email_verified = 1 WHERE id = ?', [rows[0].user_id]);
    await pool.query('DELETE FROM email_verifications WHERE token = ?', [token]);

    res.json({ success: true, message: 'Email vérifié avec succès !' });
  } catch (err) {
    console.error('[auth] verify-email:', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── POST /api/auth/resend-verification ── */
router.post('/resend-verification', auth, async (req, res) => {
  try {
    const [users] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!users.length) return res.status(404).json({ success: false, message: 'Utilisateur introuvable' });
    const user = users[0];
    if (user.email_verified) return res.json({ success: true, message: 'Email déjà vérifié' });

    // Supprimer ancien token
    await pool.query('DELETE FROM email_verifications WHERE user_id = ?', [req.user.id]);

    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await pool.query(
      'INSERT INTO email_verifications (user_id, token, expires_at) VALUES (?, ?, ?)',
      [req.user.id, verifyToken, verifyExpires]
    );

    const verifyUrl = `${process.env.APP_URL || 'http://localhost:3000'}/verify-email.html?token=${verifyToken}`;
    sendMail({
      to: user.email,
      subject: 'Confirmez votre adresse email — Teranga Immo',
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;">
        <h2 style="color:#1a1a2e;">Nouveau lien de confirmation</h2>
        <p>Cliquez ci-dessous pour confirmer votre email :</p>
        <div style="text-align:center;margin:2rem 0;">
          <a href="${verifyUrl}" style="background:#C8A96E;color:#fff;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:bold;">Confirmer mon email</a>
        </div>
        <p style="color:#888;font-size:0.85rem;">Valable 24 heures.</p>
      </div>`
    }).catch(() => {});

    res.json({ success: true, message: 'Email de vérification renvoyé' });
  } catch (err) {
    console.error('[auth] resend-verification:', err.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
});

/* ── POST /api/auth/refresh — renouvelle le cookie si valide ── */
router.post('/refresh', (req, res) => {
  const token = req.cookies?.token;
  if (!token) return res.status(401).json({ success: false, message: 'Non authentifié' });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Renouveler uniquement si le token expire dans moins de 2 jours
    const expiresIn = decoded.exp - Math.floor(Date.now() / 1000);
    if (expiresIn > 2 * 24 * 3600) {
      return res.json({ success: true, renewed: false });
    }
    const payload = { id: decoded.id, email: decoded.email, role: decoded.role, nom: decoded.nom, prenom: decoded.prenom };
    res.cookie('token', jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES }), COOKIE_OPTIONS);
    res.json({ success: true, renewed: true });
  } catch {
    res.clearCookie('token');
    res.status(401).json({ success: false, message: 'Session expirée' });
  }
});

module.exports = router;
