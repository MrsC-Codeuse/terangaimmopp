CREATE DATABASE IF NOT EXISTS projetteranga;
USE projetteranga;

-- ══════════════════════════════════════════
--  TABLE USERS
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nom VARCHAR(100) NOT NULL,
  prenom VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  telephone VARCHAR(30),
  role ENUM('client','admin') DEFAULT 'client',
  actif TINYINT(1) DEFAULT 1,
  date_inscription TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  TABLE BIENS
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS biens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  titre VARCHAR(255) NOT NULL,
  type ENUM('maison','appartement','terrain','villa','bureau') NOT NULL,
  prix DECIMAL(15,2) NOT NULL,
  superficie FLOAT,
  localisation VARCHAR(255) NOT NULL,
  description TEXT,
  statut ENUM('à vendre','à louer','vendu','loué') DEFAULT 'à vendre',
  image VARCHAR(500),
  date_ajout TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  TABLE RESERVATIONS
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS reservations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  bien_id INT NOT NULL,
  client_id INT NOT NULL,
  date_debut DATE NOT NULL,
  date_fin DATE,
  type ENUM('visite','location','achat') NOT NULL DEFAULT 'visite',
  message TEXT,
  statut VARCHAR(50) DEFAULT 'en attente',
  date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (bien_id) REFERENCES biens(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  TABLE CONVERSATIONS (messagerie interne)
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS conversations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NOT NULL,
  sujet VARCHAR(255) NOT NULL,
  statut ENUM('ouvert','ferme') DEFAULT 'ouvert',
  date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  date_activite TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversation_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT NOT NULL,
  expediteur ENUM('client','admin') NOT NULL,
  contenu TEXT NOT NULL,
  lu TINYINT(1) DEFAULT 0,
  date_envoi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  TABLE RESET MOT DE PASSE
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  token VARCHAR(255) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  TABLE SETTINGS (CMS)
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS settings (
  cle VARCHAR(255) NOT NULL PRIMARY KEY,
  valeur LONGTEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  TABLE CONTACTS (formulaire de contact)
-- ══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS contacts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nom VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL,
  telephone VARCHAR(30),
  objet VARCHAR(255),
  message TEXT NOT NULL,
  lu TINYINT(1) DEFAULT 0,
  date_envoi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ══════════════════════════════════════════
--  INDEXES (performances)
-- ══════════════════════════════════════════
CREATE INDEX IF NOT EXISTS idx_biens_statut       ON biens(statut);
CREATE INDEX IF NOT EXISTS idx_biens_type         ON biens(type);
CREATE INDEX IF NOT EXISTS idx_biens_prix         ON biens(prix);
CREATE INDEX IF NOT EXISTS idx_biens_date_ajout   ON biens(date_ajout);

CREATE INDEX IF NOT EXISTS idx_res_bien_id        ON reservations(bien_id);
CREATE INDEX IF NOT EXISTS idx_res_client_id      ON reservations(client_id);
CREATE INDEX IF NOT EXISTS idx_res_statut         ON reservations(statut);
CREATE INDEX IF NOT EXISTS idx_res_date_debut     ON reservations(date_debut);

CREATE INDEX IF NOT EXISTS idx_conv_client_id     ON conversations(client_id);
CREATE INDEX IF NOT EXISTS idx_conv_date_activite ON conversations(date_activite);
CREATE INDEX IF NOT EXISTS idx_convmsg_conv_id    ON conversation_messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_convmsg_lu         ON conversation_messages(lu);

CREATE INDEX IF NOT EXISTS idx_contacts_lu        ON contacts(lu);
CREATE INDEX IF NOT EXISTS idx_pwreset_email      ON password_resets(email);
CREATE INDEX IF NOT EXISTS idx_pwreset_expires    ON password_resets(expires_at);

-- ══════════════════════════════════════════
--  DONNÉES DE DÉMONSTRATION
-- ══════════════════════════════════════════
INSERT INTO biens (titre, type, prix, superficie, localisation, description, statut) VALUES
('Villa moderne aux Almadies', 'villa', 85000000, 320, 'Almadies, Dakar', 'Magnifique villa avec piscine et jardin, vue mer panoramique.', 'à vendre'),
('Appartement F3 Plateau', 'appartement', 350000, 85, 'Plateau, Dakar', 'Appartement rénové au cœur du Plateau, très lumineux.', 'à louer'),
('Terrain Viabilisé Diamniadio', 'terrain', 12000000, 500, 'Diamniadio', 'Terrain plat, titré, proche autoroute à péage.', 'à vendre'),
('Maison à Sacré-Cœur', 'maison', 65000000, 200, 'Sacré-Cœur 3, Dakar', 'Belle maison avec 4 chambres, salon spacieux et parking.', 'à vendre'),
('Bureau Mermoz', 'bureau', 450000, 60, 'Mermoz, Dakar', 'Bureau climatisé open space, idéal startup, RDC.', 'à louer');
