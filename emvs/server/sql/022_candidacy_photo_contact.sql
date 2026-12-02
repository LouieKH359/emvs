-- CFG-19、FR-61：场次可以要求参选人上传照片，照片按个人资料证明文件的方式存盘。
-- FR-50：参选申请另记申请表的联络电话与电邮，通过后可对外显示。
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
