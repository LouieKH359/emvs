import { useCallback, useEffect, useState } from "react";
import type {
  ApiErrorBody,
  ConsolePresetList,
  ConsolePresetPoll,
  ConsolePresetStage,
  ElectionStatus,
  PollCategory,
} from "@emvs/shared";
import { DISTRICTS } from "@emvs/shared";
import { AccountList } from "./AccountList.js";

/**
 * 分區三「資料」：把場次寫成某個階段，或清掉場次與選票，見 TL-02。
 *
 * 每類同時只有一場：寫預設前先清同類舊場次，所以按鈕上的階段就是這一類的現在。
 * 所有寫入先問一次，body 一律帶 confirm，成功後重拉列表。
 */

const CATEGORY_NAMES: Record<PollCategory, string> = {
  chief_executive: "行政長官",
  legislative_council: "立法會",
  district_council: "區議會",
  micro_poll: "微投票",
};

const STAGES: { key: ConsolePresetStage; label: string }[] = [
  { key: "not_started", label: "未開始" },
  { key: "candidacy", label: "參選期間" },
  { key: "awaiting_confirm", label: "待確認參選" },
  { key: "voting", label: "投票中" },
  { key: "closed", label: "已截止" },
  { key: "ended", label: "已結束" },
  { key: "confirmed", label: "已確認" },
  { key: "cancelled", label: "已取消" },
];

const STATUS_NAMES: Record<ElectionStatus, string> = {
  draft: "草稿",
  not_started: "未開始",
  voting: "投票中",
  closed: "已截止",
  ended: "已結束",
  confirmed: "已確認",
  cancelled: "已取消",
};

const WHEN = new Intl.DateTimeFormat("zh-HK", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Hong_Kong",
});

function when(value: string): string {
  return WHEN.format(new Date(value));
}

const SAID = "已更新";
const FAILED = "操作沒有完成，請再試一次。";

async function post(path: string, body: Record<string, unknown>): Promise<string | null> {
  const response = await fetch(`/api/v1/console${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: true, ...body }),
  });
  if (response.ok) return null;
  try {
    const failure = (await response.json()) as Partial<ApiErrorBody>;
    return failure.messageZh ?? FAILED;
  } catch {
    return FAILED;
  }
}

/** 場次摘要：目前是這一類的哪一場，以及它的狀態、時段與票數。 */
function PollFacts({ poll }: { poll: ConsolePresetPoll }) {
  return (
    <dl className="console-facts">
      <div>
        <dt>場次</dt>
        <dd>{`#${poll.id} ${poll.titleZh}`}</dd>
      </div>
      <div>
        <dt>狀態</dt>
        <dd>{STATUS_NAMES[poll.status] ?? poll.status}</dd>
      </div>
      <div>
        <dt>投票</dt>
        <dd>{`${when(poll.votingOpensAt)} – ${when(poll.votingClosesAt)}`}</dd>
      </div>
      <div>
        <dt>選項</dt>
        <dd>{poll.optionCount}</dd>
      </div>
      <div>
        <dt>已投票</dt>
        <dd>{poll.ballotCount}</dd>
      </div>
      <div>
        <dt>結果</dt>
        <dd>{poll.published ? "已公佈" : "未公佈"}</dd>
      </div>
      <div>
        <dt>顯示</dt>
        <dd>{poll.display === "percent" ? "百分比" : "票數"}</dd>
      </div>
    </dl>
  );
}

/** 只有已截止、已結束或已確認的場次可以公佈或撤回公佈，與服務端同一個條件。 */
function canPublish(status: ElectionStatus): boolean {
  return status === "closed" || status === "ended" || status === "confirmed";
}

export function PresetPanel() {
  const [list, setList] = useState<ConsolePresetList | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [councilDistrict, setCouncilDistrict] = useState("WC");
  const [legislativeDistrict, setLegislativeDistrict] = useState("");

  const load = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch("/api/v1/console/presets");
      if (!response.ok) throw new Error(String(response.status));
      setList((await response.json()) as ConsolePresetList);
    } catch {
      setSaid("未能讀取場次清單");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const admin = list?.admin === true;
  const disabled = !admin || busy;

  async function run(path: string, body: Record<string, unknown>, question: string): Promise<void> {
    if (!window.confirm(question)) return;
    setBusy(true);
    const failure = await post(path, body);
    setBusy(false);
    setSaid(failure ?? SAID);
    if (!failure) await load();
  }

  function districtOf(category: PollCategory): string | null {
    if (category === "district_council") return councilDistrict;
    if (category === "legislative_council") return legislativeDistrict === "" ? null : legislativeDistrict;
    return null;
  }

  return (
    <section className="console-panel">
      <h3>資料</h3>

      <div className="console-group">
        <h3>全局</h3>
        <div className="console-actions">
          <h4>所有場次</h4>
          <div className="console-row">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                void run(
                  "/reset/global",
                  {},
                  "確定要全局重置？所有場次、選票與記錄都會清空，系統管理員會保留。",
                )
              }
            >
              全局重置（所有場次回到最初）
            </button>
            <span className="console-danger">會清空所有場次、選票與記錄，保留系統管理員。</span>
          </div>
        </div>
      </div>

      <div className="console-group">
        <h3>示範內容</h3>
        <div className="console-actions">
          <h4>公告與社區近況</h4>
          <p className="console-hint">
            一次加入十則已發布公告或十則已審核社區近況。已存在的標題不會重複加入。
          </p>
          <div className="console-row">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void run("/demo-content", { kind: "notices" }, "加入十則示範公告？")}
            >
              加入十則公告
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => void run("/demo-content", { kind: "updates" }, "加入十則示範社區近況？")}
            >
              加入十則社區近況
            </button>
          </div>
        </div>
      </div>

      {list && !admin ? <p className="console-hint">先以任何身分登入，就可以改這裡的資料。</p> : null}
      {said ? (
        <p className="console-hint" role="status">
          {said}
        </p>
      ) : null}
      {list === null ? <p className="console-empty">正在讀取場次…</p> : null}

      {(list?.items ?? []).map((item) => {
        const poll = item.poll;
        const closable = poll !== null && canPublish(poll.status);
        const shown = poll?.display ?? "count";
        return (
          <div className="console-group" key={item.category}>
            <h3>{CATEGORY_NAMES[item.category]}</h3>
            {poll ? <PollFacts poll={poll} /> : <p className="console-empty">這一類還沒有場次</p>}

            {item.category === "district_council" || item.category === "legislative_council" ? (
              <div className="console-row">
                <select
                  value={item.category === "district_council" ? councilDistrict : legislativeDistrict}
                  disabled={disabled}
                  aria-label={item.category === "district_council" ? "區議會場次的區" : "立法會場次的區"}
                  onChange={(event) =>
                    item.category === "district_council"
                      ? setCouncilDistrict(event.target.value)
                      : setLegislativeDistrict(event.target.value)
                  }
                >
                  {item.category === "district_council" ? null : <option value="">全港</option>}
                  {DISTRICTS.map((district) => (
                    <option key={district.code} value={district.code}>
                      {district.zh}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="console-actions">
              <h4>寫成階段</h4>
              <div className="console-row">
                {STAGES.map((stage) => (
                  <button
                    key={stage.key}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void run(
                        "/presets",
                        { category: item.category, stage: stage.key, districtCode: districtOf(item.category) },
                        `把${CATEGORY_NAMES[item.category]}寫成「${stage.label}」？同一類的舊場次會先清掉。`,
                      )
                    }
                  >
                    {stage.label}
                  </button>
                ))}
              </div>
              <h4>這一場</h4>
              <div className="console-row">
                <button
                  type="button"
                  disabled={disabled || !poll}
                  onClick={() => {
                    if (poll) {
                      void run(
                        "/reset/votes",
                        { pollId: poll.id },
                        `只清掉「${poll.titleZh}」的選票？場次與選項會保留。`,
                      );
                    }
                  }}
                >
                  只清這一場的票
                </button>
                <button
                  type="button"
                  disabled={disabled || !poll}
                  onClick={() => {
                    if (poll) {
                      void run(
                        "/reset/poll",
                        { pollId: poll.id },
                        `清空「${poll.titleZh}」？場次、選項與選票都會刪掉。`,
                      );
                    }
                  }}
                >
                  清空這一場
                </button>
                <button
                  type="button"
                  disabled={!poll}
                  onClick={() => {
                    if (poll) window.location.assign(`/polls/${poll.id}`);
                  }}
                >
                  跳到這一場
                </button>
              </div>

              <h4>合計與公佈</h4>
              <div className="console-row">
                <button
                  type="button"
                  disabled={disabled || !closable}
                  onClick={() => {
                    if (poll) {
                      void run(
                        "/publish-results",
                        { pollId: poll.id, publish: true },
                        `公佈「${poll.titleZh}」的結果？公佈後所有帳戶都看得到合計。`,
                      );
                    }
                  }}
                >
                  公佈結果
                </button>
                <button
                  type="button"
                  disabled={disabled || !closable}
                  onClick={() => {
                    if (poll) {
                      void run(
                        "/publish-results",
                        { pollId: poll.id, publish: false },
                        `撤回「${poll.titleZh}」的結果公佈？撤回後只有系統管理員看得到合計。`,
                      );
                    }
                  }}
                >
                  撤回公佈
                </button>
                {poll && !closable ? <span className="console-hint">要等這一場截止</span> : null}
              </div>
              <div className="console-row">
                <button
                  type="button"
                  className={shown === "count" ? "is-on" : undefined}
                  aria-pressed={shown === "count"}
                  disabled={disabled || !poll}
                  onClick={() => {
                    if (poll) {
                      void run(
                        "/poll-display",
                        { pollId: poll.id, display: "count" },
                        `「${poll.titleZh}」的合計改為顯示票數？`,
                      );
                    }
                  }}
                >
                  顯示票數
                </button>
                <button
                  type="button"
                  className={shown === "percent" ? "is-on" : undefined}
                  aria-pressed={shown === "percent"}
                  disabled={disabled || !poll}
                  onClick={() => {
                    if (poll) {
                      void run(
                        "/poll-display",
                        { pollId: poll.id, display: "percent" },
                        `「${poll.titleZh}」的合計改為顯示百分比？`,
                      );
                    }
                  }}
                >
                  顯示百分比
                </button>
              </div>
            </div>
          </div>
        );
      })}
      <AccountList />
    </section>
  );
}
