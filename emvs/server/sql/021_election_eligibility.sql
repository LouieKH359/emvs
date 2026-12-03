-- FR-23：場次可以要求智方便綁定、要求完成選民登記核對，
-- 並可用指定名單或排除名單收窄可投票的人。名單存帳戶編號的 JSON 數組。
ALTER TABLE elections
  ADD COLUMN require_iam_bound TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN require_registration_check TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN allow_list_json TEXT NULL,
  ADD COLUMN exclude_list_json TEXT NULL;
