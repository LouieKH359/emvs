-- FR-23：场次可以要求智方便绑定、要求完成选民登记核对，
-- 并可用指定名单或排除名单收窄可投票的人。名单存账户编号的 JSON 数组。
ALTER TABLE elections
  ADD COLUMN require_iam_bound TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN require_registration_check TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN allow_list_json TEXT NULL,
  ADD COLUMN exclude_list_json TEXT NULL;
