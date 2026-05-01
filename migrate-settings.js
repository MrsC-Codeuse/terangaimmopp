require('dotenv').config();
const pool = require('./db');

async function run() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS settings (
        cle VARCHAR(100) NOT NULL PRIMARY KEY,
        valeur LONGTEXT,
        type ENUM('text','textarea','color','boolean','json','image') DEFAULT 'text',
        groupe VARCHAR(50) DEFAULT 'general',
        label VARCHAR(150)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('Table settings créée.');

    const rows = [
      ['hero.titre',              'Trouvez votre bien idéal au Sénégal',                                                        'text',     'hero',       'Titre principal hero'],
      ['hero.sous_titre',         'Appartements, maisons et terrains à Dakar et dans tout le Sénégal',                          'textarea', 'hero',       'Sous-titre hero'],
      ['hero.image',              '',                                                                                            'image',    'hero',       'Image de fond hero'],
      ['hero.gradient',           'linear-gradient(135deg, #0f2027, #203a43, #2c5364)',                                         'text',     'hero',       'Dégradé hero (si pas d\'image)'],
      ['agence.nom',              'Teranga Immo',                                                                               'text',     'agence',     'Nom de l\'agence'],
      ['agence.description',      'Votre partenaire immobilier de confiance au Sénégal depuis 2010.',                           'textarea', 'agence',     'Description agence'],
      ['agence.telephone',        '+221 77 000 00 00',                                                                          'text',     'agence',     'Téléphone'],
      ['agence.email',            'contact@teranga-immo.sn',                                                                   'text',     'agence',     'Email de contact'],
      ['agence.adresse',          'Dakar, Sénégal',                                                                            'text',     'agence',     'Adresse'],
      ['couleur.accent',          '#C8A96E',                                                                                   'color',    'apparence',  'Couleur accent (or)'],
      ['couleur.fond',            '#FAFAF8',                                                                                   'color',    'apparence',  'Couleur de fond'],
      ['section.stats.visible',   'true',                                                                                      'boolean',  'sections',   'Afficher section statistiques'],
      ['section.vedette.visible', 'true',                                                                                      'boolean',  'sections',   'Afficher biens en vedette'],
      ['section.avantages.visible','true',                                                                                     'boolean',  'sections',   'Afficher section avantages'],
      ['section.temoignages.visible','true',                                                                                   'boolean',  'sections',   'Afficher section témoignages'],
      ['section.cta.visible',     'true',                                                                                      'boolean',  'sections',   'Afficher section CTA'],
      ['temoignages',             JSON.stringify([{"texte":"Teranga Immo m\'a aidé à trouver mon appartement de rêve à Dakar. Service exceptionnel !","auteur":"Aminata Diallo","poste":"Cliente, Dakar"},{"texte":"Professionnalisme et réactivité. Je recommande vivement cette agence.","auteur":"Moussa Sarr","poste":"Investisseur"},{"texte":"Une équipe à l\'écoute et des biens de qualité. Très satisfaite !","auteur":"Fatou Ndiaye","poste":"Cliente"}]),  'json', 'temoignages', 'Liste témoignages JSON'],
      ['stats.biens',             '500+',                                                                                      'text',     'stats',      'Nombre de biens'],
      ['stats.clients',           '1200+',                                                                                     'text',     'stats',      'Nombre de clients'],
      ['stats.annees',            '14',                                                                                        'text',     'stats',      'Années d\'expérience'],
      ['stats.villes',            '8',                                                                                         'text',     'stats',      'Nombre de villes'],
    ];

    for (const [cle, valeur, type, groupe, label] of rows) {
      await conn.query(
        'INSERT INTO settings (cle, valeur, type, groupe, label) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE cle=cle',
        [cle, valeur, type, groupe, label]
      );
    }
    console.log(`${rows.length} settings insérées.`);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
