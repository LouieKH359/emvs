import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type {
  ApiErrorBody,
  ElectionOptionDraft,
  PublisherPollView,
  UpdateView,
} from "@emvs/shared";
import { DISTRICTS, districtByCode } from "@emvs/shared";
import { pick, formatWhen } from "../text";
import { BackHome } from "../shell/BackHome";

type Publisher = {
  group: string;
  districtCode: string | null;
  paused: boolean;
};

const GROUP_LABEL: Record<string, string> = {
  chief_executive: "groupChiefExecutive",
  legislative_council: "groupLegislativeCouncil",
  government_official: "groupGovernmentOfficial",
  district_councilor: "groupDistrictCouncilor",
};

const UPDATE_STATUS: Record<string, string> = {
  pending: "updateStatusPending",
  approved: "updateStatusApproved",
  returned: "updateStatusReturned",
  rejected: "updateStatusRejected",
};

async function messageOf(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

function blankOption(): ElectionOptionDraft {
  return { id: null, nameZh: null, nameEn: "", summaryZh: "", summaryEn: "" };
}

export function PublishPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [publisher, setPublisher] = useState<Publisher | null>(null);
  const [updates, setUpdates] = useState<UpdateView[]>([]);
  const [polls, setPolls] = useState<PublisherPollView[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<null | "update" | "poll">(null);

  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateForm, setUpdateForm] = useState({
    titleZh: "",
    titleEn: "",
    bodyZh: "",
    bodyEn: "",
    districtCode: "",
    electionId: "",
  });

  const [pollOpen, setPollOpen] = useState(false);
  const [pollForm, setPollForm] = useState({
    titleZh: "",
    titleEn: "",
    descriptionZh: "",
    descriptionEn: "",
    votingOpensAt: "",
    votingClosesAt: "",
    districtCode: "",
    maxChoices: 1,
    mustFill: true,
    allowBlank: false,
    randomOrder: false,
    pageLimitMinutes: 15,
  });
  const [options, setOptions] = useState<ElectionOptionDraft[]>([blankOption(), blankOption()]);

  const reload = async () => {
    const [me, mine, myPolls] = await Promise.all([
      fetch("/api/v1/publisher/me"),
      fetch("/api/v1/publisher/updates"),
      fetch("/api/v1/publisher/polls"),
    ]);
    if (me.status === 401) {
      window.location.assign("/sign-in");
      return;
    }
    const meBody = (await me.json()) as { publisher: Publisher | null };
    setPublisher(meBody.publisher);
    setUpdates(((await mine.json()) as { items: UpdateView[] }).items);
    setPolls(((await myPolls.json()) as { items: PublisherPollView[] }).items);
  };

  useEffect(() => {
    void reload();
  }, []);

  const linkedChoices = polls.filter(
    (poll) => poll.status === "ended" || poll.status === "confirmed",
  );

  const sendUpdate = async () => {
    setBusy(true);
    setError("");
    const response = await fetch("/api/v1/publisher/updates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: true,
        titleZh: updateForm.titleZh,
        titleEn: updateForm.titleEn,
        bodyZh: updateForm.bodyZh,
        bodyEn: updateForm.bodyEn,
        districtCode: updateForm.districtCode || null,
        electionId: updateForm.electionId || null,
      }),
    });
    setBusy(false);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setUpdateOpen(false);
    setUpdateForm({
      titleZh: "",
      titleEn: "",
      bodyZh: "",
      bodyEn: "",
      districtCode: "",
      electionId: "",
    });
    await reload();
  };

  const sendPoll = async () => {
    setBusy(true);
    setError("");
    const response = await fetch("/api/v1/publisher/polls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: true,
        ...pollForm,
        districtCode: pollForm.districtCode || null,
        options,
      }),
    });
    setBusy(false);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setPollOpen(false);
    setOptions([blankOption(), blankOption()]);
    await reload();
  };

  const closePoll = async (id: string, status: "cancelled" | "ended") => {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/publisher/polls/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true, status }),
    });
    setBusy(false);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    await reload();
  };

  if (!publisher) {
    return (
      <div className="card">
        <h1>{t("publishTitle")}</h1>
        <p>{t("publishNotEligible")}</p>
        <Link className="btn-secondary" to="/polls">
          {t("back")}
        </Link>
      </div>
    );
  }

  const districtLocked = publisher.group === "district_councilor";
  const ownDistrict = publisher.districtCode ? districtByCode(publisher.districtCode) : null;

  return (
    <div className="publish-page">
      <BackHome />
      <header className="page-head">
        <h1>{t("publishTitle")}</h1>
        <p>
          {t("publishLead")} · {t(GROUP_LABEL[publisher.group] ?? "groupGeneral")}
          {ownDistrict ? ` · ${pick(language, ownDistrict.zh, ownDistrict.en)}` : ""}
        </p>
      </header>

      {publisher.paused ? <p className="form-error">{t("publishPaused")}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <section className="card publish-card">
        <div className="publish-head">
          <h2>{t("publishUpdateTitle")}</h2>
          <button
            type="button"
            className={updateOpen ? "btn-secondary" : "btn-primary"}
            onClick={() => setUpdateOpen((open) => !open)}
            disabled={publisher.paused}
          >
            {updateOpen ? t("cancel") : t("publishNew")}
          </button>
        </div>
        <p className="muted">{t("publishUpdateLead")}</p>

        {updateOpen ? (
          <form
            className="publish-form"
            onSubmit={(event) => {
              event.preventDefault();
              setConfirming("update");
            }}
          >
            <label>
              {t("reviewUpdateTitle")}
              <input
                value={updateForm.titleZh}
                onChange={(event) => setUpdateForm({ ...updateForm, titleZh: event.target.value })}
              />
            </label>
            <label>
              {t("reviewUpdateTitleEn")}
              <input
                value={updateForm.titleEn}
                onChange={(event) => setUpdateForm({ ...updateForm, titleEn: event.target.value })}
              />
            </label>
            <label>
              {t("reviewBodyZh")}
              <textarea
                rows={4}
                value={updateForm.bodyZh}
                onChange={(event) => setUpdateForm({ ...updateForm, bodyZh: event.target.value })}
              />
            </label>
            <label>
              {t("reviewBodyEn")}
              <textarea
                rows={4}
                value={updateForm.bodyEn}
                onChange={(event) => setUpdateForm({ ...updateForm, bodyEn: event.target.value })}
              />
            </label>
            <div className="publish-grid">
              <label>
                {t("reviewDistrict")}
                <select
                  value={districtLocked ? (publisher.districtCode ?? "") : updateForm.districtCode}
                  disabled={districtLocked}
                  onChange={(event) =>
                    setUpdateForm({ ...updateForm, districtCode: event.target.value })
                  }
                >
                  {districtLocked ? null : <option value="">{t("reviewWholeTerritory")}</option>}
                  {DISTRICTS.map((district) => (
                    <option key={district.code} value={district.code}>
                      {pick(language, district.zh, district.en)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("reviewLinkedPoll")}
                <select
                  value={updateForm.electionId}
                  onChange={(event) =>
                    setUpdateForm({ ...updateForm, electionId: event.target.value })
                  }
                >
                  <option value="">{t("reviewNoLinkedPoll")}</option>
                  {linkedChoices.map((poll) => (
                    <option key={poll.id} value={poll.id}>
                      {pick(language, poll.titleZh, poll.titleEn)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="muted">{t("publishUpdateHint")}</p>
            <button type="submit" className="btn-primary" disabled={busy}>
              {t("publishSubmit")}
            </button>
          </form>
        ) : null}

        {updates.length === 0 ? (
          <p className="muted">{t("publishNone")}</p>
        ) : (
          <ul className="publish-list">
            {updates.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{pick(language, item.titleZh, item.titleEn)}</strong>
                  <span className="muted">
                    {" "}
                    · {formatWhen(language, item.submittedAt)}
                  </span>
                </div>
                <span className={`badge badge-${item.status}`}>
                  {t(UPDATE_STATUS[item.status] ?? "updateStatusPending")}
                </span>
                {item.reasons ? (
                  <span className="publish-reason">{t("publishReturnedReason")}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card publish-card">
        <div className="publish-head">
          <h2>{t("publishPollTitle")}</h2>
          <button
            type="button"
            className={pollOpen ? "btn-secondary" : "btn-primary"}
            onClick={() => setPollOpen((open) => !open)}
            disabled={publisher.paused}
          >
            {pollOpen ? t("cancel") : t("publishNew")}
          </button>
        </div>
        <p className="muted">{t("publishPollLead")}</p>

        {pollOpen ? (
          <form
            className="publish-form"
            onSubmit={(event) => {
              event.preventDefault();
              setConfirming("poll");
            }}
          >
            <label>
              {t("reviewUpdateTitle")}
              <input
                value={pollForm.titleZh}
                onChange={(event) => setPollForm({ ...pollForm, titleZh: event.target.value })}
              />
            </label>
            <label>
              {t("reviewUpdateTitleEn")}
              <input
                value={pollForm.titleEn}
                onChange={(event) => setPollForm({ ...pollForm, titleEn: event.target.value })}
              />
            </label>
            <label>
              {t("reviewBodyZh")}
              <textarea
                rows={3}
                value={pollForm.descriptionZh}
                onChange={(event) =>
                  setPollForm({ ...pollForm, descriptionZh: event.target.value })
                }
              />
            </label>
            <label>
              {t("reviewBodyEn")}
              <textarea
                rows={3}
                value={pollForm.descriptionEn}
                onChange={(event) =>
                  setPollForm({ ...pollForm, descriptionEn: event.target.value })
                }
              />
            </label>
            <div className="publish-grid">
              <label>
                {t("publishOpens")}
                <input
                  type="datetime-local"
                  value={pollForm.votingOpensAt}
                  onChange={(event) =>
                    setPollForm({ ...pollForm, votingOpensAt: event.target.value })
                  }
                />
              </label>
              <label>
                {t("publishCloses")}
                <input
                  type="datetime-local"
                  value={pollForm.votingClosesAt}
                  onChange={(event) =>
                    setPollForm({ ...pollForm, votingClosesAt: event.target.value })
                  }
                />
              </label>
            </div>
            <div className="publish-grid">
              <label>
                {t("reviewDistrict")}
                <select
                  value={districtLocked ? (publisher.districtCode ?? "") : pollForm.districtCode}
                  disabled={districtLocked}
                  onChange={(event) =>
                    setPollForm({ ...pollForm, districtCode: event.target.value })
                  }
                >
                  {districtLocked ? null : <option value="">{t("reviewWholeTerritory")}</option>}
                  {DISTRICTS.map((district) => (
                    <option key={district.code} value={district.code}>
                      {pick(language, district.zh, district.en)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("adminElectionMaxChoices")}
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={pollForm.maxChoices}
                  onChange={(event) =>
                    setPollForm({ ...pollForm, maxChoices: Number(event.target.value) })
                  }
                />
              </label>
            </div>
            <div className="publish-options">
              {options.map((option, index) => (
                <div key={index} className="publish-option">
                  <input
                    placeholder={t("reviewOptionName")}
                    value={option.nameZh ?? ""}
                    onChange={(event) => {
                      const next = [...options];
                      next[index] = { ...option, nameZh: event.target.value || null };
                      setOptions(next);
                    }}
                  />
                  <input
                    placeholder="Option name (English)"
                    value={option.nameEn}
                    onChange={(event) => {
                      const next = [...options];
                      next[index] = { ...option, nameEn: event.target.value };
                      setOptions(next);
                    }}
                  />
                  <input
                    placeholder={t("optionSummaryZh")}
                    value={option.summaryZh}
                    onChange={(event) => {
                      const next = [...options];
                      next[index] = { ...option, summaryZh: event.target.value };
                      setOptions(next);
                    }}
                  />
                  <input
                    placeholder="One-line summary (English)"
                    value={option.summaryEn}
                    onChange={(event) => {
                      const next = [...options];
                      next[index] = { ...option, summaryEn: event.target.value };
                      setOptions(next);
                    }}
                  />
                  {options.length > 2 ? (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => setOptions(options.filter((_, at) => at !== index))}
                    >
                      {t("adminOptionRemove")}
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setOptions([...options, blankOption()])}
              >
                {t("adminOptionAdd")}
              </button>
            </div>
            <p className="muted">{t("publishPollHint")}</p>
            <button type="submit" className="btn-primary" disabled={busy}>
              {t("publishSubmit")}
            </button>
          </form>
        ) : null}

        {polls.length === 0 ? (
          <p className="muted">{t("publishNone")}</p>
        ) : (
          <ul className="publish-list">
            {polls.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{pick(language, item.titleZh, item.titleEn)}</strong>
                  <span className="muted"> · {t(`status.${item.status}`)}</span>
                </div>
                <span className={`badge badge-${item.textReview}`}>
                  {t(UPDATE_STATUS[item.textReview] ?? "updateStatusPending")}
                </span>
                {item.status === "draft" || item.status === "not_started" ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => void closePoll(item.id, "cancelled")}
                  >
                    {t("publishCancelPoll")}
                  </button>
                ) : null}
                {item.status === "voting" || item.status === "closed" ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => void closePoll(item.id, "ended")}
                  >
                    {t("publishEndPoll")}
                  </button>
                ) : null}
                {item.status !== "cancelled" && item.status !== "confirmed" ? (
                  <ScheduleEditor item={item} busy={busy} onSaved={reload} />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {confirming ? (
        <div className="modal-backdrop">
          <div className="modal">
            <h2>{t("adminConfirmTitle")}</h2>
            <p>{t("publishConfirmLead")}</p>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setConfirming(null)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => {
                  const kind = confirming;
                  setConfirming(null);
                  if (kind === "update") void sendUpdate();
                  if (kind === "poll") void sendPoll();
                }}
              >
                {t("adminConfirmYes")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** FR-69：發布者改自己微投票的時段；投票開始後只准延後截止。 */
function ScheduleEditor({
  item,
  busy,
  onSaved,
}: {
  item: PublisherPollView;
  busy: boolean;
  onSaved: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh";
  const started = item.status === "voting" || item.status === "closed";
  const [opens, setOpens] = useState(toLocalInput(item.votingOpensAt));
  const [closes, setCloses] = useState(toLocalInput(item.votingClosesAt));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  const save = async () => {
    setProblem("");
    setSaving(true);
    const response = await fetch(`/api/v1/publisher/polls/${item.id}/schedule`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: true,
        candidacyOpensAt: item.candidacyOpensAt,
        candidacyClosesAt: item.candidacyClosesAt,
        votingOpensAt: new Date(opens).toISOString(),
        votingClosesAt: new Date(closes).toISOString(),
      }),
    });
    setSaving(false);
    if (!response.ok) {
      const body = (await response.json()) as ApiErrorBody;
      setProblem(pick(language, body.messageZh, body.messageEn));
      return;
    }
    await onSaved();
  };

  return (
    <details className="schedule-editor">
      <summary>{started ? t("publishExtend") : t("publishSchedule")}</summary>
      {started ? null : (
        <label>
          {t("adminElectionVotingOpens")}
          <input type="datetime-local" value={opens} onChange={(event) => setOpens(event.target.value)} />
        </label>
      )}
      <label>
        {t("adminElectionVotingCloses")}
        <input type="datetime-local" value={closes} onChange={(event) => setCloses(event.target.value)} />
      </label>
      {problem ? <p className="error">{problem}</p> : null}
      <button type="button" className="btn-secondary" disabled={busy || saving} onClick={() => void save()}>
        {t("publishScheduleSave")}
      </button>
    </details>
  );
}
