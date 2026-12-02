CREATE TABLE announcements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title_zh VARCHAR(200) NOT NULL,
  title_en VARCHAR(200) NOT NULL,
  body_zh TEXT NOT NULL,
  body_en TEXT NOT NULL,
  status ENUM('draft', 'published', 'withdrawn') NOT NULL,
  published_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE elections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  category ENUM('chief_executive', 'legislative_council', 'district_council', 'micro_poll') NOT NULL,
  title_zh VARCHAR(200) NOT NULL,
  title_en VARCHAR(200) NOT NULL,
  description_zh TEXT NOT NULL,
  description_en TEXT NOT NULL,
  status ENUM('draft', 'not_started', 'voting', 'closed', 'ended', 'confirmed', 'cancelled') NOT NULL,
  candidacy_opens_at TIMESTAMP NULL,
  candidacy_closes_at TIMESTAMP NULL,
  voting_opens_at TIMESTAMP NOT NULL,
  voting_closes_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE community_updates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title_zh VARCHAR(200) NOT NULL,
  title_en VARCHAR(200) NOT NULL,
  body_zh TEXT NOT NULL,
  body_en TEXT NOT NULL,
  district_zh VARCHAR(40) NULL,
  district_en VARCHAR(80) NULL,
  status ENUM('pending', 'approved', 'returned', 'rejected') NOT NULL,
  published_at TIMESTAMP NULL,
  election_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_updates_election FOREIGN KEY (election_id) REFERENCES elections (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE manifestos (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  election_id BIGINT UNSIGNED NOT NULL,
  name_zh VARCHAR(200) NOT NULL,
  name_en VARCHAR(200) NOT NULL,
  body_zh TEXT NOT NULL,
  body_en TEXT NOT NULL,
  approved TINYINT(1) NOT NULL,
  withdrawn TINYINT(1) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_manifestos_election FOREIGN KEY (election_id) REFERENCES elections (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
