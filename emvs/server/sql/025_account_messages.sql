-- 帳戶訊息：審核結果與帳戶變更的通知。只插入，不修改內容。
CREATE TABLE IF NOT EXISTS account_messages (
  id BIGINT NOT NULL AUTO_INCREMENT,
  account_id BIGINT NOT NULL,
  kind VARCHAR(32) NOT NULL,
  title_zh VARCHAR(160) NOT NULL,
  title_en VARCHAR(160) NOT NULL,
  body_zh TEXT NOT NULL,
  body_en TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  read_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY account_messages_account (account_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 每個帳戶最後一次查看訊息（含審核結果）的時間。
CREATE TABLE IF NOT EXISTS message_reads (
  account_id BIGINT NOT NULL,
  read_at DATETIME(3) NOT NULL,
  PRIMARY KEY (account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
