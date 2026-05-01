require('dotenv').config();

// Validation des variables d'environnement critiques
const REQUIRED_ENV = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_SECRET'];
const missingEnv = REQUIRED_ENV.filter(k => !process.env[k]);
if (missingEnv.length) {
  console.error(`❌  Variables d'environnement manquantes : ${missingEnv.join(', ')}`);
  process.exit(1);
}

const express = require('express');
const cors = require('cors');
const path = require('path');
const cookieParser = require('cookie-parser');
const biensRoutes = require('./routes/biens');
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// CORS : autoriser uniquement les origines connues
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];

app.use(cors({
  origin: (origin, cb) => {
    // Autoriser les appels sans origin (Postman, server-to-server)
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    cb(new Error('Origine non autorisée par CORS'));
  },
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/reservations', require('./routes/reservations'));
app.use('/api/biens', biensRoutes);
app.use('/api/settings', require('./routes/settings'));
app.use('/api/contact', require('./routes/contact'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/favoris', require('./routes/favoris'));
app.use('/api/export', require('./routes/export'));
app.use('/api/notifications', require('./routes/notifications'));

app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, message: 'Route API introuvable' });
});

app.get('*', (_req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
});

// Gestionnaire d'erreurs global
app.use((err, req, res, _next) => {
  const isDev = process.env.NODE_ENV !== 'production';
  console.error('[error]', err.message);
  res.status(err.status || 500).json({
    success: false,
    message: isDev ? err.message : 'Une erreur interne est survenue.',
    ...(isDev && { stack: err.stack }),
  });
});

async function migrateStatut() {
  let conn;
  try {
    conn = await pool.getConnection();

    // Vérifie le type actuel de la colonne statut
    const [cols] = await conn.query(`
      SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME   = 'reservations'
        AND COLUMN_NAME  = 'statut'
    `);

    if (!cols.length) return; // table pas encore créée

    const colType = (cols[0].COLUMN_TYPE || '').toLowerCase();
    if (colType.startsWith('varchar')) {
      console.log('✅  Colonne statut déjà en VARCHAR — aucune migration nécessaire');
      return;
    }

    // Étape 1 : re-encoder la table entière en utf8mb4 pour corriger les accents stockés en latin1
    try {
      await conn.query(`ALTER TABLE reservations CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`);
    } catch (e) { console.warn('⚠️  CONVERT TO utf8mb4 :', e.message); }

    // Étape 2 : passer de ENUM à VARCHAR — supprime définitivement la contrainte
    await conn.query(`
      ALTER TABLE reservations
        MODIFY COLUMN statut VARCHAR(50) CHARACTER SET utf8mb4 DEFAULT 'en attente'
    `);

    // Étape 3 : normaliser les valeurs accentuées résiduelles
    await conn.query(`UPDATE reservations SET statut = 'confirmee' WHERE statut LIKE '%confirm%'   AND statut <> 'confirmee'`);
    await conn.query(`UPDATE reservations SET statut = 'annulee'   WHERE statut LIKE '%annul%'     AND statut <> 'annulee'`);
    await conn.query(`UPDATE reservations SET statut = 'terminee'  WHERE statut LIKE '%termin%'    AND statut <> 'terminee'`);

    console.log('✅  Colonne statut migrée vers VARCHAR utf8mb4');
  } catch (err) {
    console.warn('⚠️  Migration statut :', err.message);
  } finally {
    if (conn) conn.release();
  }
}

async function startServer() {
  await migrateStatut();
  app.listen(PORT, () => {
    console.log(`Teranga Immo — serveur démarré sur http://localhost:${PORT}`);
  });
}

startServer();
