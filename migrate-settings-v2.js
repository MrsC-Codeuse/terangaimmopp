require('dotenv').config();
const pool = require('./db');

async function run() {
  const conn = await pool.getConnection();
  try {
    const rows = [
      /* Visuels */
      ['logo.url',          '',                                                          'image',   'visuels',   'URL du logo'],
      ['hero.image',        '',                                                          'image',   'hero',      'Image de fond hero'],
      ['hero.gradient',     'linear-gradient(135deg, #1a1a2e 0%, #16213e 40%, #0f3460 100%)', 'text', 'hero', 'Dégradé hero'],

      /* Textes hero & CTA */
      ['hero.titre',        'Trouvez votre bien idéal au Sénégal',                      'text',    'hero',      'Titre hero'],
      ['hero.sous_titre',   'Des biens d\'exception sélectionnés pour vous',            'text',    'hero',      'Sous-titre hero'],
      ['cta.titre',         'Prêt à trouver votre bien idéal ?',                       'text',    'cta',       'Titre CTA'],
      ['cta.sous_titre',    'Notre équipe d\'experts est disponible pour vous accompagner.', 'text', 'cta',    'Sous-titre CTA'],

      /* Agence */
      ['agence.nom',        'Teranga Immo',                                             'text',    'agence',    'Nom agence'],
      ['agence.description','Votre partenaire immobilier de confiance au Sénégal depuis 2010.', 'textarea', 'agence', 'Description'],
      ['agence.telephone',  '+221 77 000 00 00',                                        'text',    'agence',    'Téléphone'],
      ['agence.email',      'contact@teranga-immo.sn',                                 'text',    'agence',    'Email'],
      ['agence.adresse',    'Dakar, Sénégal',                                           'text',    'agence',    'Adresse'],

      /* Stats */
      ['stats.biens',       '500+',                                                     'text',    'stats',     'Nombre biens'],
      ['stats.clients',     '1 200+',                                                   'text',    'stats',     'Clients satisfaits'],
      ['stats.annees',      '14',                                                       'text',    'stats',     'Années expérience'],
      ['stats.villes',      '8',                                                        'text',    'stats',     'Villes couvertes'],

      /* Témoignages */
      ['temoignages', JSON.stringify([
        { texte: 'Teranga Immo m\'a aidé à trouver mon appartement de rêve à Dakar. Service exceptionnel !', auteur: 'Aminata Diallo', poste: 'Cliente, Dakar', note: 5 },
        { texte: 'Professionnalisme et réactivité. Je recommande vivement cette agence.', auteur: 'Moussa Sarr', poste: 'Investisseur', note: 5 },
        { texte: 'Une équipe à l\'écoute et des biens de qualité. Très satisfaite !', auteur: 'Fatou Ndiaye', poste: 'Cliente', note: 5 },
      ]), 'json', 'temoignages', 'Liste témoignages JSON'],

      /* Couleurs */
      ['couleur.accent',    '#C8A96E',                                                  'color',   'apparence', 'Couleur accent'],
      ['couleur.fond',      '#FAFAF8',                                                  'color',   'apparence', 'Fond principal'],
      ['couleur.texte',     '#1C1C1C',                                                  'color',   'apparence', 'Couleur texte'],

      /* Typographie */
      ['typo.heading',      'Playfair Display',                                         'text',    'typo',      'Police titres'],
      ['typo.body',         'Inter',                                                    'text',    'typo',      'Police corps'],

      /* Backgrounds sections */
      ['bg.stats',          '#1C1C1C',                                                  'color',   'backgrounds','Fond stats'],
      ['bg.vedette',        '#FAFAF8',                                                  'color',   'backgrounds','Fond biens vedette'],
      ['bg.avantages',      '#F5F3EE',                                                  'color',   'backgrounds','Fond avantages'],
      ['bg.temoignages',    '#FFFFFF',                                                  'color',   'backgrounds','Fond témoignages'],
      ['bg.cta',            '#2D2D2D',                                                  'color',   'backgrounds','Fond CTA'],

      /* Sections visibilité */
      ['section.stats.visible',       'true',                                           'boolean', 'sections',  'Stats visible'],
      ['section.vedette.visible',     'true',                                           'boolean', 'sections',  'Vedette visible'],
      ['section.avantages.visible',   'true',                                           'boolean', 'sections',  'Avantages visible'],
      ['section.temoignages.visible', 'true',                                           'boolean', 'sections',  'Témoignages visible'],
      ['section.cta.visible',         'true',                                           'boolean', 'sections',  'CTA visible'],
    ];

    for (const [cle, valeur, type, groupe, label] of rows) {
      await conn.query(
        'INSERT INTO settings (cle, valeur, type, groupe, label) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE type=VALUES(type), groupe=VALUES(groupe), label=VALUES(label)',
        [cle, valeur, type, groupe, label]
      );
    }
    console.log(`${rows.length} settings upsertées.`);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
