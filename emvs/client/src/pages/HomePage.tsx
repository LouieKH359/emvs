import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { HomeFeed } from "@emvs/shared";
import { formatWhen, pick } from "../text";

type Account = { nameZh: string | null; nameEn: string; kind: string };

function Module({ to, title, text }: { to: string; title: string; text: string }) {
  return (
    <Link className="overview-card" to={to}>
      <strong>{title}</strong>
      <span>{text}</span>
    </Link>
  );
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/session", { credentials: "include" })
      .then((response) => response.json())
      .then((body: { account: Account | null }) => {
        setAccount(body.account);
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (!ready || account) return;
    void fetch("/api/v1/home")
      .then((response) => response.json())
      .then((body: HomeFeed) => setFeed(body));
  }, [account, ready]);

  const language = i18n.language;
  if (!ready) return null;

  if (account?.kind === "admin") {
    return (
      <div className="signed-home">
        <div className="welcome-banner">
          <h1>{t("adminHomeTitle")}</h1>
          <p>{t("adminHomeLead")}</p>
        </div>
        <div className="overview-grid">
          <Module to="/polls" title={t("pollsShort")} text={t("modulePolls")} />
          <Module to="/announcements" title={t("notices")} text={t("moduleNotices")} />
          <Module to="/admin/users" title={t("deskUsers")} text={t("moduleUsers")} />
          <Module to="/admin/accounts" title={t("deskAccounts")} text={t("moduleAdminAccounts")} />
          <Module to="/admin/records" title={t("deskRecords")} text={t("moduleRecords")} />
          <Module to="/messages" title={t("messages")} text={t("moduleMessages")} />
          <Module to="/admin/checks" title={t("deskChecks")} text={t("moduleChecksDesk")} />
          <Module to="/admin/reviews" title={t("deskReviews")} text={t("moduleReviews")} />
          <Module to="/admin/registration-check" title={t("checkTitle")} text={t("publishCheckLead")} />
        </div>
      </div>
    );
  }

  if (account) {
    const name = account.nameZh || account.nameEn;
    return (
      <div className="signed-home">
        <div className="welcome-banner">
          <h1>{t("signedHello", { name })}</h1>
          <p>{t("signedInHomeLead")}</p>
        </div>
        <div className="overview-grid">
          <Module to="/profile" title={t("profile")} text={t("moduleProfile")} />
          <Module to="/check" title={t("checkTitle")} text={t("moduleCheck")} />
          <Module to="/ballots" title={t("myBallots")} text={t("moduleBallots")} />
          <Module to="/announcements" title={t("notices")} text={t("moduleNotices")} />
          <Module to="/updates" title={t("updates")} text={t("moduleUpdates")} />
          <Module to="/polls" title={t("polls")} text={t("modulePolls")} />
          <Module to="/messages" title={t("messages")} text={t("moduleMessages")} />
        </div>
      </div>
    );
  }

  return (
    <div>
      <article className="card">
        <h1>{t("systemName")}</h1>
        <p>{t("homeLead")}</p>
      </article>
      <h2>{t("publishedHeading")}</h2>
      <div className="grid-list">
        {feed?.notices.map((notice) => (
          <Link className="item-card" key={`notice-${notice.id}`} to={`/announcements/${notice.id}`}>
            <div>
              <span className="badge">{t("notices")}</span>
              <span className="item-title">{pick(language, notice.titleZh, notice.titleEn)}</span>
              <span className="item-desc">{pick(language, notice.bodyZh, notice.bodyEn)}</span>
            </div>
            <span className="more">{t("readMore")}</span>
          </Link>
        ))}
        {feed?.updates.map((update) => (
          <Link className="item-card" key={`update-${update.id}`} to={`/updates/${update.id}`}>
            <div>
              <span className="badge">{pick(language, update.districtZh ?? "", update.districtEn ?? "")}</span>
              <span className="item-title">{pick(language, update.titleZh, update.titleEn)}</span>
              <span className="item-desc">{pick(language, update.bodyZh, update.bodyEn)}</span>
            </div>
            <span className="more">{t("readMore")}</span>
          </Link>
        ))}
        {feed?.polls.map((poll) => (
          <Link className="item-card" key={`poll-${poll.id}`} to={`/polls/${poll.id}`}>
            <div>
              <span className={poll.status === "confirmed" ? "badge badge-confirmed" : "badge"}>
                {t(`status.${poll.status}`)}
                {" · "}
                {t(`category.${poll.category}`)}
              </span>
              <span className="item-title">{pick(language, poll.titleZh, poll.titleEn)}</span>
              <span className="item-desc">
                {t("candidacy")}
                {": "}
                {formatWhen(language, poll.candidacyOpensAt)} – {formatWhen(language, poll.candidacyClosesAt)}
                <br />
                {t("votingPeriod")}
                {": "}
                {formatWhen(language, poll.votingOpensAt)} – {formatWhen(language, poll.votingClosesAt)}
              </span>
            </div>
            <span className="more">{t("viewPoll")}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
