import { useEffect, useState } from "react";
import type { AccountGroupKey, ApiErrorBody, ConsoleRole, ConsoleState, ElectionStatus } from "@emvs/shared";

const GROUP_LABELS: Record<AccountGroupKey, string> = {
  general: "一般帳戶",
  reviewer: "審核人員",
  district_councilor: "區議員",
  government_official: "政府官員",
  legislative_council: "立法會議員",
  chief_executive: "行政長官",
  admin: "系統管理員",
};

const LEVEL_LABELS: Record<number, string> = { 1: "一級", 2: "二級", 3: "三級" };

const REGISTRATION_LABELS = {
  none: "未開放核對",
  pending: "未完成",
  confirmed: "已確認",
} as const;

const ADDRESS_LABELS = {
  approved: "已通過",
  pending: "待審核",
  rejected: "已拒絕",
} as const;

const CANDIDACY_LABELS = {
  pending: "審核中",
  returned: "已退回",
  rejected: "已拒絕",
  approved: "已通過",
  withdrawn: "已撤回",
} as const;

const POLL_LABELS: Record<ElectionStatus, string> = {
  draft: "草稿",
  not_started: "未開始",
  voting: "投票中",
  closed: "已截止",
  ended: "已結束",
  confirmed: "已確認",
  cancelled: "已取消",
};

const SWITCH_ROLES: Array<{ role: ConsoleRole; label: string }> = [
  { role: "general", label: "一般帳戶" },
  { role: "reviewer1", label: "審核一級" },
  { role: "reviewer2", label: "審核二級" },
  { role: "reviewer3", label: "審核三級" },
  { role: "district_councilor", label: "區議員" },
  { role: "government_official", label: "政府官員" },
  { role: "legislative_council", label: "立法會議員" },
  { role: "chief_executive", label: "行政長官" },
  { role: "admin", label: "系統管理員" },
  { role: "signed_out", label: "登出" },
];

const ROLE_CHOICES = [
  { value: "none", label: "無組別" },
  { value: "reviewer", label: "審核人員" },
  { value: "district_councilor", label: "區議員" },
  { value: "government_official", label: "政府官員" },
  { value: "legislative_council", label: "立法會議員" },
  { value: "chief_executive", label: "行政長官" },
];

function errorText(body: unknown): string {
  const parsed = body as Partial<ApiErrorBody> | null;
  return parsed?.messageZh ?? "未能完成這個動作";
}

type Props = {
  state: ConsoleState | null;
  loadError: string | null;
  onRefresh: () => Promise<void>;
  onSwitchRole: (role: ConsoleRole) => void;
};

/**
 * 分區一「身分」：現在是誰、組別與各項資格，以及改這些資料的按鈕，見 TL-01。
 * 分區二、三另有面板，這裡不處理頁面上的填入工具。
 */
export function IdentityPanel({ state, loadError, onRefresh, onSwitchRole }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [role, setRole] = useState("none");
  const [level, setLevel] = useState("1");
  const [titleZh, setTitleZh] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const currentGroup = state?.account?.group;
  const groupKey = currentGroup?.key;
  const groupLevel = currentGroup?.level;
  const groupTitleZh = currentGroup?.titleZh;
  const groupTitleEn = currentGroup?.titleEn;
  const groupExpiresAt = currentGroup?.expiresAt;

  // 換過身分或改完組別之後，表單跟著快照回到目前的組別。
  useEffect(() => {
    if (!state?.account) return;
    setRole(groupKey && groupKey !== "general" && groupKey !== "admin" ? groupKey : "none");
    setLevel(groupLevel ? String(groupLevel) : "1");
    setTitleZh(groupTitleZh ?? "");
    setTitleEn(groupTitleEn ?? "");
    setExpiresAt(groupExpiresAt ?? "");
  }, [state?.account?.id ?? null, groupKey, groupLevel, groupTitleZh, groupTitleEn, groupExpiresAt]);

  async function send(path: string, body: Record<string, unknown>, question: string): Promise<void> {
    if (!window.confirm(question)) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/v1/console${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, ...body }),
      });
      if (!response.ok) {
        setMessage(errorText(await response.json().catch(() => null)));
        return;
      }
      setMessage("已更新");
      await onRefresh();
    } catch {
      setMessage("未能連上本機系統");
    } finally {
      setBusy(false);
    }
  }

  function applyRole(): void {
    const body: Record<string, unknown> = { role };
    if (role === "reviewer") body.level = Number(level);
    if (role === "government_official") {
      body.titleZh = titleZh;
      body.titleEn = titleEn;
    }
    if (role !== "none" && role !== "reviewer" && expiresAt) body.expiresAt = expiresAt;
    void send("/state/role", body, "換掉這個帳戶的組別？");
  }

  const switchGrid = (
    <section className="console-group">
      <h3>切換身分</h3>
      <div className="console-roles">
        {SWITCH_ROLES.map((item) => (
          <button
            key={item.role}
            type="button"
            data-load="true"
            className={item.role === "signed_out" ? "is-quiet" : undefined}
            onClick={() => onSwitchRole(item.role)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );

  if (!state) {
    return (
      <section className="console-panel">
        <p className="console-empty">{loadError ?? "正在讀取身分…"}</p>
      </section>
    );
  }

  if (state.kind === "none" || !state.account) {
    return (
      <section className="console-panel">
        <h3>當前身分</h3>
        <p className="console-who">未登入</p>
        <div className="console-actions">
          <button type="button" data-load="true" onClick={() => window.location.assign("/sign-in")}>
            切到登入頁
          </button>
          <button type="button" data-load="true" onClick={() => window.location.assign("/admin/sign-in")}>
            切到管理員登入
          </button>
          <button type="button" data-load="true" onClick={() => window.location.assign("/iam-smart")}>
            切到智方便
          </button>
        </div>
        {switchGrid}
      </section>
    );
  }

  if (state.kind === "admin") {
    return (
      <section className="console-panel">
        <h3>當前身分</h3>
        <dl className="console-facts">
          <div>
            <dt>身分</dt>
            <dd>系統管理員</dd>
          </div>
          <div>
            <dt>帳戶</dt>
            <dd>{state.admin?.accountName ?? "—"}</dd>
          </div>
        </dl>
        <p className="console-pill">全部審核權限</p>
        {switchGrid}
      </section>
    );
  }

  const account = state.account;
  const group = account.group;
  const groupLabel =
    GROUP_LABELS[group.key] +
    (group.key === "reviewer" && group.level !== null
      ? `（${LEVEL_LABELS[group.level] ?? String(group.level)}）`
      : "");
  const address = [account.districtZh, account.constituencyZh].filter(Boolean).join(" ") || "—";
  const voted = account.votes.filter((vote) => vote.voted);

  return (
    <section className="console-panel">
      <h3>當前身分</h3>
      <dl className="console-facts">
        <div>
          <dt>身分</dt>
          <dd>
            {account.nameZh ?? account.nameEn}｜{account.hkidMasked}
          </dd>
        </div>
        <div>
          <dt>帳戶</dt>
          <dd>#{account.id}</dd>
        </div>
        <div>
          <dt>組別</dt>
          <dd>
            {groupLabel}
            {group.paused ? <span className="console-paused">已暫停</span> : null}
          </dd>
        </div>
        <div>
          <dt>有效期</dt>
          <dd>{group.expiresAt ?? "—"}</dd>
        </div>
        <div>
          <dt>選民登記</dt>
          <dd>{REGISTRATION_LABELS[account.registration]}</dd>
        </div>
        <div>
          <dt>住址</dt>
          <dd>
            {address}（{ADDRESS_LABELS[account.addressStatus]}）
          </dd>
        </div>
        <div>
          <dt>智方便</dt>
          <dd>{account.iamBound ? "已綁定" : "未綁定"}</dd>
        </div>
        <div>
          <dt>參選</dt>
          <dd>
            {account.candidacy
              ? `${account.candidacy.pollTitleZh}（${CANDIDACY_LABELS[account.candidacy.status]}）`
              : "—"}
          </dd>
        </div>
        <div>
          <dt>已投票</dt>
          <dd>{voted.length > 0 ? voted.map((vote) => vote.titleZh).join("、") : "—"}</dd>
        </div>
      </dl>

      <div className="console-actions">
        <h4>選民登記核對</h4>
        <div className="console-row">
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("/state/registration", { status: "confirmed" }, "把選民登記核對改為已確認？")}
          >
            已確認
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("/state/registration", { status: "pending" }, "把選民登記核對改回未完成？")}
          >
            未完成
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("/state/registration", { status: "new" }, "新開一條三天後截止的核對？")}
          >
            新開核對
          </button>
        </div>
      </div>

      <div className="console-actions">
        <h4>住址審核</h4>
        <div className="console-row">
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("/state/address", { status: "approved" }, "把住址審核改為已通過？")}
          >
            已通過
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("/state/address", { status: "pending" }, "把住址審核改為待審核？")}
          >
            待審核
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("/state/address", { status: "rejected" }, "把住址審核改為已拒絕？")}
          >
            已拒絕
          </button>
        </div>
      </div>

      <div className="console-actions">
        <h4>組別</h4>
        <div className="console-row">
          <select value={role} onChange={(event) => setRole(event.target.value)} disabled={busy}>
            {ROLE_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          {role === "reviewer" ? (
            <select value={level} onChange={(event) => setLevel(event.target.value)} disabled={busy}>
              <option value="1">一級</option>
              <option value="2">二級</option>
              <option value="3">三級</option>
            </select>
          ) : null}
        </div>
        {role === "government_official" ? (
          <div className="console-row">
            <input
              type="text"
              placeholder="職位（中文）"
              value={titleZh}
              onChange={(event) => setTitleZh(event.target.value)}
              disabled={busy}
            />
            <input
              type="text"
              placeholder="Post title (English)"
              value={titleEn}
              onChange={(event) => setTitleEn(event.target.value)}
              disabled={busy}
            />
          </div>
        ) : null}
        {role !== "none" && role !== "reviewer" ? (
          <div className="console-row">
            <label className="console-field">
              有效期
              <input
                type="date"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
                disabled={busy}
              />
            </label>
          </div>
        ) : null}
        <button type="button" className="console-apply" disabled={busy} onClick={applyRole}>
          套用組別
        </button>
      </div>

      <div className="console-actions">
        <h4>智方便</h4>
        <button
          type="button"
          disabled={busy || !account.iamBound}
          onClick={() => void send("/state/binding", { bound: false }, "解除智方便綁定？")}
        >
          解除綁定
        </button>
        <p className="console-hint">
          {account.iamBound ? "只可以在這裡解綁，綁定要在個人資料頁做。" : "目前未綁定智方便。"}
        </p>
      </div>

      <div className="console-actions">
        <h4>清除投票紀錄</h4>
        {account.votes.length === 0 ? (
          <p className="console-hint">沒有可清的場次。</p>
        ) : (
          account.votes.map((vote) => (
            <div key={vote.pollId} className="console-vote">
              <span>
                {vote.titleZh}（{POLL_LABELS[vote.status]}）
              </span>
              <button
                type="button"
                disabled={busy || !vote.voted}
                onClick={() =>
                  void send("/state/ballot", { pollId: vote.pollId, clear: true }, `清掉「${vote.titleZh}」的投票紀錄？`)
                }
              >
                清票
              </button>
            </div>
          ))
        )}
      </div>

      {message ? <p className="console-hint">{message}</p> : null}
      {switchGrid}
    </section>
  );
}
