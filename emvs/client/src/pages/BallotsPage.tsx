import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { HomeFeed } from "@emvs/shared";
import { formatWhen, pick } from "../text";

export function BallotsPage() {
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
        <h1>{t("ballots")}</h1>
        <p>{t("signedInLead")}</p>
      </header>
      <div className="grid-list">
        {feed?.polls.map((poll) => (
          <div className="item-card" key={poll.id}>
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
              {poll.status === "voting" ? (
                <Link className="btn-primary" to={`/polls/${poll.id}/verify`}>{t("enterVote")}</Link>
              ) : null}
              <Link className="btn-secondary" to={`/polls/${poll.id}/my-choice`}>{t("myChoice")}</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
