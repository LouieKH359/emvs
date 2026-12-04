import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { HomeFeed, PublicPoll } from "@emvs/shared";
import { formatWhen, pick } from "../text";
import { BackHome } from "../shell/BackHome";

type Sort = "status" | "closing" | "name";

function bucketOf(poll: PublicPoll): "voting" | "upcoming" | "ended" {
  if (poll.status === "voting") return "voting";
  if (poll.status === "ended" || poll.status === "closed" || poll.status === "cancelled") {
    return "ended";
  }
  return "upcoming";
}

export function BallotsPage() {
  const { t, i18n } = useTranslation();
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [sort, setSort] = useState<Sort>("status");
  const [query, setQuery] = useState("");

  useEffect(() => {
    void fetch("/api/v1/home")
      .then((response) => response.json())
      .then((body: HomeFeed) => setFeed(body));
  }, []);

  const polls = useMemo(() => {
    const text = query.trim().toLowerCase();
    const order = (poll: PublicPoll) =>
      poll.status === "voting" ? 0 : bucketOf(poll) === "upcoming" ? 1 : 2;
    const byClosing = (left: PublicPoll, right: PublicPoll) => {
      const leftTime = new Date(left.votingClosesAt).getTime();
      const rightTime = new Date(right.votingClosesAt).getTime();
      return bucketOf(left) === "ended" && bucketOf(right) === "ended"
        ? rightTime - leftTime
        : leftTime - rightTime;
    };
    return (feed?.polls ?? [])
      .filter((poll) =>
        text === "" ? true : `${poll.titleZh} ${poll.titleEn}`.toLowerCase().includes(text),
      )
      .sort((left, right) => {
        if (sort === "name") {
          return pick(i18n.language, left.titleZh, left.titleEn).localeCompare(
            pick(i18n.language, right.titleZh, right.titleEn),
          );
        }
        if (sort === "closing") {
          const diff = byClosing(left, right);
          return diff !== 0 ? diff : order(left) - order(right);
        }
        const diff = order(left) - order(right);
        return diff !== 0 ? diff : byClosing(left, right);
      });
  }, [feed, sort, query, i18n.language]);

  const counts = useMemo(() => {
    const all = feed?.polls ?? [];
    return {
      voting: all.filter((poll) => bucketOf(poll) === "voting").length,
      upcoming: all.filter((poll) => bucketOf(poll) === "upcoming").length,
      ended: all.filter((poll) => bucketOf(poll) === "ended").length,
    };
  }, [feed]);

  return (
    <div>
      <header className="page-head">
        <BackHome />
        <h1>{t("myBallots")}</h1>
        <p>{t("signedInLead")}</p>
      </header>
      <div className="list-toolbar">
        <p className="list-summary">
          {t("ballotTabVoting")} {counts.voting} · {t("ballotTabUpcoming")} {counts.upcoming} ·{" "}
          {t("ballotTabEnded")} {counts.ended}
        </p>
        <div className="toolbar-controls">
          <label className="sort-control">
            <span>{t("ballotSortLabel")}</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="status">{t("ballotSortStatus")}</option>
              <option value="closing">{t("ballotSortClosing")}</option>
              <option value="name">{t("ballotSortName")}</option>
            </select>
          </label>
          <input
            className="search-input"
            type="search"
            value={query}
            placeholder={t("ballotSearchPlaceholder")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <p className="browse-all">
        <Link className="more" to="/polls">
          {t("ballotBrowseAll")} →
        </Link>
      </p>
      {feed && polls.length === 0 ? <p className="empty-note">{t("ballotEmpty")}</p> : null}
      <div className="grid-list">
        {polls.map((poll) => (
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
              <Link className="btn-secondary" to={`/polls/${poll.id}`}>{t("readMore")}</Link>
              {poll.status === "voting" && !poll.votedAt ? (
                <Link className="btn-primary" to={`/polls/${poll.id}/verify`}>{t("enterVote")}</Link>
              ) : null}
              {poll.votedAt ? (
                <Link className="btn-secondary" to={`/polls/${poll.id}/my-choice`}>{t("myChoice")}</Link>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
