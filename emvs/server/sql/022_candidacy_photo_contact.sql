-- CFG-19、FR-61：場次可以要求參選人上傳照片，照片按個人資料證明文件的方式存盤。
-- FR-50：參選申請另記申請表的聯絡電話與電郵，通過後可對外顯示。
ALTER TABLE elections
  ADD COLUMN requires_photo TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE candidacy_applications
  ADD COLUMN contact_phone VARCHAR(32) NULL,
  ADD COLUMN contact_email VARCHAR(200) NULL,
  ADD COLUMN photo_stored_name VARCHAR(120) NULL,
  ADD COLUMN photo_original_name VARCHAR(200) NULL,
  ADD COLUMN photo_media_type VARCHAR(40) NULL,
  ADD COLUMN photo_size_bytes INT UNSIGNED NULL,
  ADD COLUMN photo_width INT UNSIGNED NULL,
  ADD COLUMN photo_height INT UNSIGNED NULL;
