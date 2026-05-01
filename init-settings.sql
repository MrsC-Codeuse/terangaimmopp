-- Création de la table settings
CREATE TABLE IF NOT EXISTS settings (
  cle VARCHAR(100) NOT NULL PRIMARY KEY,
  valeur LONGTEXT,
  type ENUM('text','textarea','color','boolean','json','image') DEFAULT 'text',
  groupe VARCHAR(50) DEFAULT 'general',
  label VARCHAR(150)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Paramètres par défaut
INSERT INTO settings (cle, valeur, type, groupe, label) VALUES
  ('hero.titre',       'Trouvez votre bien idéal au Sénégal',          'text',     'hero',       'Titre principal hero'),
  ('hero.soustitre',   'Appartements, maisons et terrains à Dakar et dans tout le Sénégal', 'textarea', 'hero', 'Sous-titre hero'),
  ('hero.image',       '/uploads/cms/hero-default.jpg',                'image',    'hero',       'Image de fond hero'),
  ('agence.nom',       'Teranga Immo',                                  'text',     'agence',     'Nom de l\'agence'),
  ('agence.description','Votre partenaire immobilier de confiance au Sénégal depuis 2010.', 'textarea', 'agence', 'Description agence'),
  ('agence.tel',       '+221 77 000 00 00',                             'text',     'agence',     'Téléphone'),
  ('agence.email',     'contact@teranga-immo.sn',                       'text',     'agence',     'Email de contact'),
  ('agence.adresse',   'Dakar, Sénégal',                                'text',     'agence',     'Adresse'),
  ('couleur.accent',   '#C8A96E',                                       'color',    'apparence',  'Couleur accent (or)'),
  ('couleur.fond',     '#FAFAF8',                                       'color',    'apparence',  'Couleur de fond'),
  ('section.stats',    'true',                                          'boolean',  'sections',   'Afficher section statistiques'),
  ('section.avantages','true',                                          'boolean',  'sections',   'Afficher section avantages'),
  ('section.temoignages','true',                                        'boolean',  'sections',   'Afficher section témoignages'),
  ('section.cta',      'true',                                          'boolean',  'sections',   'Afficher section CTA'),
  ('section.biens_vedette','true',                                      'boolean',  'sections',   'Afficher biens en vedette'),
  ('temoignages',      '[{"nom":"Aminata Diallo","role":"Cliente","texte":"Teranga Immo m\'a aidé à trouver mon appartement de rêve à Dakar. Service exceptionnel !","note":5},{"nom":"Moussa Sarr","role":"Investisseur","texte":"Professionnalisme et réactivité. Je recommande vivement cette agence.","note":5},{"nom":"Fatou Ndiaye","role":"Cliente","texte":"Une équipe à l\'écoute et des biens de qualité. Très satisfaite !","note":5}]', 'json', 'temoignages', 'Liste témoignages (JSON)'),
  ('stats.biens',      '500+',                                          'text',     'stats',      'Nombre de biens'),
  ('stats.clients',    '1200+',                                         'text',     'stats',      'Nombre de clients'),
  ('stats.annees',     '14',                                            'text',     'stats',      'Années d\'expérience'),
  ('stats.villes',     '8',                                             'text',     'stats',      'Nombre de villes')
ON DUPLICATE KEY UPDATE cle = cle;
