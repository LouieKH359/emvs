ALTER TABLE iam_smart_challenges
  ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'waiting',
  ADD COLUMN needs_profile TINYINT(1) NOT NULL DEFAULT 0;
