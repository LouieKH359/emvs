-- FR-46：手提電話和電郵是否已驗證，以兩列時間為事實；NULL 表示未驗證。
ALTER TABLE accounts
  ADD COLUMN phone_verified_at TIMESTAMP NULL,
  ADD COLUMN email_verified_at TIMESTAMP NULL;

-- 這兩列加入前建立的帳戶，在註冊或智方便建立時都已驗證過兩項聯絡資料，
-- 一律回填為已驗證，否則現有帳戶會突然不能投票。
UPDATE accounts SET phone_verified_at = UTC_TIMESTAMP(), email_verified_at = UTC_TIMESTAMP() WHERE phone_verified_at IS NULL;
