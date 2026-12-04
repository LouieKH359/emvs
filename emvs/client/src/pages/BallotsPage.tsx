import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { HomeFeed, PublicPoll } from "@emvs/shared";
import { formatWhen, pick } from "../text";
import { BackHome } from "../shell/BackHome";

type Tab = "all" | "voting" | "upcoming" | "ended";

function bucketOf(poll: PublicPoll): Exclude<Tab, "all"> {
  if (poll.status === "voting") return "voting";
  if (poll.status === "ended" || poll.status === "closed" || poll.status === "cancelled") {
    return "ended";
  }
  return "upcoming";
}

export function BallotsPage() {
  const { t, i18n } = useTranslation();
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [tab, setTab] = useState<Tab>("voting");
  const [query, setQuery] = useState("");

  useEffect(() => {
    void fetch("/api/v1/home")
      .then((response) => response.json())
      .then((body: HomeFeed) => setFeed(body));
  }, []);

  const polls = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (feed?.polls ?? [])
      .filter((poll) => (tab === "all" ? true : bucketOf(poll) === tab))
      .filter((poll) =>
        text === ""
          ? true
          : `${poll.titleZh} ${poll.titleEn}`.toLowerCase().includes(text),
      )
      .sort((left, right) => {
        const order = (poll: PublicPoll) =>
          poll.status === "voting" ? 0 : bucketOf(poll) === "upcoming" ? 1 : 2;
        return order(left) - order(right);
      });
  }, [feed, tab, query]);

  const counts = useMemo(() => {
    const all = feed?.polls ?? [];
    return {
      all: all.length,
      voting: all.filter((poll) => bucketOf(poll) === "voting").length,
      upcoming: all.filter((poll) => bucketOf(poll) === "upcoming").length,
      ended: all.filter((poll) => bucketOf(poll) === "ended").length,
    };
  }, [feed]);

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "voting", label: t("ballotTabVoting"), count: counts.voting },
    { key: "upcoming", label: t("ballotTabUpcoming"), count: counts.upcoming },
    { key: "ended", label: t("ballotTabEnded"), count: counts.ended },
    { key: "all", label: t("ballotTabAll"), count: counts.all },
  ];

  return (
    <div>
      <header className="page-head">
        <BackHome />
        <h1>{t("ballots")}</h1>
        <p>{t("signedInLead")}</p>
      </header>
      <div className="list-toolbar">
        <div className="segmented" role="tablist" aria-label={t("ballots")}>
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={tab === item.key ? "is-active" : ""}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              <span className="segmented-count">{item.count}</span>
            </button>
          ))}
        </div>
        <input
          className="search-input"
          type="search"
          value={query}
          placeholder={t("ballotSearchPlaceholder")}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {feed && polls.length === 0 ? <p className="empty-note">{t("ballotEmpty")}</p> : null}
      <div className="grid-list">
        {polls.map((poll) => (
          <div className="item-card" key={poll.id} data-status={poll.status}>
            <Link className="item-main" to={`/polls/${poll.id}`}>
              <div>
                <span className={poll.status === "voting" ? "badge badge-voting" : "badge"}>
                  {t(`status.${poll.status}`)} · {t(`category.${poll.category}`)}
                </span>
                <span className="item-title">{pick(i18n.language, poll.titleZh, poll.titleEn)}</span>
                <span className="item-desc">
                  {t("votingPeriod")}: {formatWhen(i18n.language, poll.votingOpensAt)} –{" "}
                  {formatWhen(i18n.language, poll.votingClosesAt)}
                </span>
              </div>
              <span className="more">{t("readMore")}</span>
            </Link>
            <div className="item-actions">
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
