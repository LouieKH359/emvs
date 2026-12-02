CREATE TABLE accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name_zh VARCHAR(100) NULL,
  name_en VARCHAR(150) NOT NULL,
  no_chinese_name TINYINT(1) NOT NULL,
  hkid VARCHAR(16) NOT NULL,
  hkid_key VARCHAR(16) NULL,
  sex ENUM('male', 'female') NOT NULL,
  birth_date DATE NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(200) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  district_code VARCHAR(8) NOT NULL,
  flat VARCHAR(40) NULL,
  floor VARCHAR(40) NULL,
  block VARCHAR(40) NULL,
  building VARCHAR(120) NULL,
  estate VARCHAR(120) NULL,
  street VARCHAR(160) NULL,
  address_status ENUM('pending', 'approved', 'rejected') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_accounts_hkid_key (hkid_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE verification_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  channel ENUM('phone', 'email') NOT NULL,
  target VARCHAR(200) NOT NULL,
  code_hash VARCHAR(255) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  consumed TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_verification_target (channel, target)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE verification_passes (
  token VARCHAR(64) NOT NULL,
  channel ENUM('phone', 'email') NOT NULL,
  target VARCHAR(200) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  PRIMARY KEY (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
