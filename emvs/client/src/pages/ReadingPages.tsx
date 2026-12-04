import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import type {
  HomeFeed,
  PollTotals,
  PublicNoticeDetail,
  PublicPollDetail,
  PublicUpdate,
  PublicUpdateDetail,
} from "@emvs/shared";
import { formatWhen, pick } from "../text";

/** 合計按百分比顯示時用，四捨五入到一位小數；還沒有票時寫 0%。 */
function sharePercent(count: number, totalBallots: number): string {
  if (totalBallots <= 0) return "0%";
  return `${((Math.round((count / totalBallots) * 1000)) / 10).toFixed(1)}%`;
}

export function NoticeListPage() {
  const { t, i18n } = useTranslation();
  const [feed, setFeed] = useState<HomeFeed | null>(null);

  useEffect(() => {
    void fetch("/api/v1/home")
      .then((response) => response.json())
      .then((body: HomeFeed) => setFeed(body));
  }, []);

  return (
    <div>
      <header className="page-head">
        <h1>{t("notices")}</h1>
      </header>
      <div className="grid-list">
        {feed?.notices.map((notice) => (
          <Link className="item-card" key={notice.id} to={`/announcements/${notice.id}`}>
            <div>
              <span className="badge">{t("notices")}</span>
              <span className="item-title">{pick(i18n.language, notice.titleZh, notice.titleEn)}</span>
              <span className="item-desc">{pick(i18n.language, notice.bodyZh, notice.bodyEn)}</span>
            </div>
            <span className="more">{t("readMore")}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function PollListPage() {
  const { t, i18n } = useTranslation();
  const [feed, setFeed] = useState<HomeFeed | null>(null);

  useEffect(() => {
    void fetch("/api/v1/home")
      .then((response) => response.json())
      .then((body: HomeFeed) => setFeed(body));
  }, []);

  return (
    <div>
      <header className="page-head">
        <h1>{t("polls")}</h1>
      </header>
      <div className="grid-list">
        {feed?.polls.map((poll) => (
          <div className="item-card item-card-status" key={poll.id} data-status={poll.status}>
            <span className="badge" data-status={poll.status}>
              {t(`status.${poll.status}`)} · {t(`category.${poll.category}`)}
            </span>
            <Link className="item-main" to={`/polls/${poll.id}`}>
              <div>
                <span className="item-title">{pick(i18n.language, poll.titleZh, poll.titleEn)}</span>
                <span className="item-desc">
                  {t("votingPeriod")}: {formatWhen(i18n.language, poll.votingOpensAt)} –{" "}
                  {formatWhen(i18n.language, poll.votingClosesAt)}
                </span>
              </div>
            </Link>
            <div className="item-actions">
              <Link className="btn-secondary" to={`/polls/${poll.id}`}>{t("viewPoll")}</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NoticePage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [notice, setNotice] = useState<PublicNoticeDetail | null>(null);

  useEffect(() => {
    void fetch(`/api/v1/announcements/${id}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: PublicNoticeDetail | null) => setNotice(body));
  }, [id]);

  if (!notice) return <p>{t("emptyNotices")}</p>;
  return (
    <article className="card">
      <div className="detail-header">
        <span className="badge">{t("notices")}</span>
        <h1>{pick(i18n.language, notice.titleZh, notice.titleEn)}</h1>
        <span className="meta">{formatWhen(i18n.language, notice.publishedAt)}</span>
      </div>
      <p>{pick(i18n.language, notice.bodyZh, notice.bodyEn)}</p>
      <p className="meta">
        <Link className="more" to="/announcements">
          {t("backList")}
        </Link>
      </p>
    </article>
  );
}

export function UpdateListPage() {
  const { t, i18n } = useTranslation();
  const [updates, setUpdates] = useState<PublicUpdate[]>([]);

  useEffect(() => {
    void fetch("/api/v1/updates")
      .then((response) => response.json())
      .then((body: PublicUpdate[]) => setUpdates(body));
  }, []);

  return (
    <div>
      <header className="page-head">
        <h1>{t("updates")}</h1>
      </header>
      <div className="grid-list">
        {updates.map((update) => (
          <Link className="item-card" key={update.id} to={`/updates/${update.id}`}>
            <div>
              <span className="badge">{pick(i18n.language, update.districtZh ?? "", update.districtEn ?? "")}</span>
              <span className="item-title">{pick(i18n.language, update.titleZh, update.titleEn)}</span>
              <span className="item-desc">{pick(i18n.language, update.bodyZh, update.bodyEn)}</span>
            </div>
            <span className="more">{t("readMore")}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function UpdatePage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [update, setUpdate] = useState<PublicUpdateDetail | null>(null);

  useEffect(() => {
    void fetch(`/api/v1/updates/${id}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: PublicUpdateDetail | null) => setUpdate(body));
  }, [id]);

  if (!update) return <p>{t("emptyUpdates")}</p>;
  return (
    <article className="card">
      <div className="detail-header">
        <span className="badge">{pick(i18n.language, update.districtZh ?? "", update.districtEn ?? "")}</span>
        <h1>{pick(i18n.language, update.titleZh, update.titleEn)}</h1>
        <span className="meta">{formatWhen(i18n.language, update.publishedAt)}</span>
      </div>
      <p>{pick(i18n.language, update.bodyZh, update.bodyEn)}</p>
      {update.pollId ? (
        <p className="meta">
          <Link className="more" to={`/polls/${update.pollId}`}>
            {t("relatedPoll")}
          </Link>
        </p>
      ) : null}
      <p className="meta">
        <Link className="more" to="/updates">
          {t("backList")}
        </Link>
      </p>
    </article>
  );
}

export function PollPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [poll, setPoll] = useState<PublicPollDetail | null>(null);
  const [totals, setTotals] = useState<PollTotals | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/session", { credentials: "include" })
      .then((response) => response.json())
      .then((body: { account: unknown | null; admin?: unknown }) => {
        setSignedIn(Boolean(body.account) || Boolean(body.admin));
      });
  }, []);

  useEffect(() => {
    // 換場次時先把上一場的合計清掉，免得短暫顯示別場的數字。
    setTotals(null);
    void fetch(`/api/v1/polls/${id}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: PublicPollDetail | null) => setPoll(body));
    // 合計未公佈時，非管理員會收到 403，只顯示一句話，見 TL-07。
    void fetch(`/api/v1/polls/${id}/totals`).then(async (response) => {
      if (response.ok) {
        setTotals((await response.json()) as PollTotals);
        return;
      }
    });
  }, [id]);

  if (!poll) return <p>{t("emptyPolls")}</p>;
  return (
    <article className="card poll-detail">
      <p className="page-back">
        <Link to={signedIn ? "/ballots" : "/polls"}>← {t("backList")}</Link>
      </p>
      <h1>
        {pick(i18n.language, poll.titleZh, poll.titleEn)}
        <span className="badge" data-status={poll.status}>
          {t(`status.${poll.status}`)}
        </span>
      </h1>
      <p className="meta">
        {t(`category.${poll.category}`)}
        {poll.votedAt ? ` · ${t("youVoted")}` : ""}
      </p>
      <p className="meta">
        {t("candidacy")}: {formatWhen(i18n.language, poll.candidacyOpensAt)} –{" "}
        {formatWhen(i18n.language, poll.candidacyClosesAt)}
      </p>
      <p className="meta">
        {t("votingPeriod")}: {formatWhen(i18n.language, poll.votingOpensAt)} –{" "}
        {formatWhen(i18n.language, poll.votingClosesAt)}
      </p>
      <p>{pick(i18n.language, poll.descriptionZh, poll.descriptionEn)}</p>
      {poll.candidates.length > 0 ? (
        <div className="summary-box">
          <h2>{t("pollCandidates")}</h2>
          <ul className="plain-list">
            {poll.candidates.map((item) => {
              const summary = pick(i18n.language, item.summaryZh ?? "", item.summaryEn ?? "");
              return (
                <li key={item.id}>
                  <strong>{pick(i18n.language, item.nameZh, item.nameEn)}</strong>
                  {summary ? ` — ${summary}` : ""}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {poll.manifestos.length > 0 ? (
        <div className="summary-box">
          <h2>{t("manifestos")}</h2>
          {poll.manifestos.map((item) => (
            <div className="manifesto-box" key={item.id}>
              <p>
                <strong>{pick(i18n.language, item.nameZh, item.nameEn)}</strong>
              </p>
              <p>{pick(i18n.language, item.bodyZh, item.bodyEn)}</p>
            </div>
          ))}
        </div>
      ) : null}
      {poll.assignments.length > 0 ? (
        <div className="summary-box">
          <h2>{t("pollAssignments")}</h2>
          <ul className="plain-list">
            {poll.assignments.map((item, index) => {
              const roleKey =
                item.role === "district_councilor"
                  ? "groupDistrictCouncilor"
                  : item.role === "chief_executive"
                    ? "groupChiefExecutive"
                    : item.role === "legislative_council"
                      ? "groupLegislativeCouncil"
                      : "groupGovernmentOfficial";
              return (
                <li key={`${item.nameZh}-${index}`}>
                  {pick(i18n.language, item.nameZh, item.nameEn)} —{" "}
                  {item.titleZh || item.titleEn
                    ? pick(i18n.language, item.titleZh ?? "", item.titleEn ?? "")
                    : t(roleKey)}
                  {item.districtZh || item.districtEn
                    ? `（${pick(i18n.language, item.districtZh ?? "", item.districtEn ?? "")}）`
                    : ""}
                  {item.expiresAt ? ` · ${t("adminUserExpiry")} ${item.expiresAt.slice(0, 10)}` : ""}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {["closed", "ended", "confirmed"].includes(poll.status) ? (
        <div className="summary-box">
          <h2>{t("totals")}</h2>
          {totals ? (
            <>
              <table className="audit-table">
                <thead>
                  <tr>
                    <th>{t("totalsOption")}</th>
                    <th>{t(totals.display === "percent" ? "totalsPercent" : "totalsCount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {totals.options.map((option) => (
                    <tr key={option.optionId}>
                      <td>{pick(i18n.language, option.nameZh ?? option.nameEn, option.nameEn)}</td>
                      <td>
                        {totals.display === "percent"
                          ? sharePercent(option.count, totals.totalBallots)
                          : option.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="meta">
                {t("totalsBallots")}: {totals.totalBallots}
              </p>
              {totals.published ? null : <p className="meta">{t("totalsUnpublishedHint")}</p>}
            </>
          ) : (
            <p className="meta">{t("totalsNotPublished")}</p>
          )}
        </div>
      ) : poll.status === "voting" ? (
        <p className="empty-note">{t("totalsAfterVoting")}</p>
      ) : null}
      {!signedIn && poll.status === "voting" ? <p className="meta">{t("signInRequired")}</p> : null}
      <div className="row-actions">
        {poll.status === "voting" && !poll.votedAt ? (
          <Link className="btn-primary" to={signedIn ? `/polls/${poll.id}/verify` : "/sign-in"}>
            {signedIn ? t("enterVote") : t("signInToVote")}
          </Link>
        ) : null}
        {poll.votedAt ? (
          <Link className="btn-primary" to={`/polls/${poll.id}/my-choice`}>
            {t("myChoice")}
          </Link>
        ) : null}
        {poll.status === "voting" && poll.votedAt ? (
          <span className="meta">{t("youVotedHint")}</span>
        ) : null}
        {!poll.votedAt && ["closed", "ended", "confirmed", "cancelled"].includes(poll.status) ? (
          <span className="meta">{t("voteClosedHint")}</span>
        ) : null}
        {!poll.votedAt && poll.status === "not_started" ? (
          <span className="meta">{t("voteNotStarted")}</span>
        ) : null}
        {signedIn &&
        poll.category !== "micro_poll" &&
        poll.candidacyOpensAt &&
        poll.candidacyClosesAt &&
        new Date(poll.candidacyOpensAt) <= new Date() &&
        new Date(poll.candidacyClosesAt) > new Date() ? (
          <Link className="btn-secondary" to={`/polls/${poll.id}/candidacy`}>
            {t("candidacyApply")}
          </Link>
        ) : null}
      </div>
    </article>
  );
}
