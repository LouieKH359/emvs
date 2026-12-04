import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { HomeFeed } from "@emvs/shared";
import { formatWhen, pick } from "../text";

type Account = {
  nameZh: string | null;
  nameEn: string;
  kind: string;
  group?: { key: string } | null;
};

function Module({
  to,
  title,
  text,
  primary = false,
  compact = false,
}: {
  to: string;
  title: string;
  text: string;
  primary?: boolean;
  compact?: boolean;
}) {
  return (
    <Link className={compact ? "link-card" : `overview-card${primary ? " primary" : ""}`} to={to}>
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
        <div className="home-hero">
          <div>
            <p className="eyebrow">選舉事務處 · 管理</p>
            <h1>{t("adminHomeTitle")}</h1>
            <p>{t("adminHomeLead")}</p>
          </div>
          <div className="hero-actions">
            <Link className="btn-primary" to="/admin/elections">
              {t("pollsShort")}
            </Link>
          </div>
        </div>
        <div className="home-section">
          <div className="home-section-head">
            <h2>日常管理</h2>
            <span>場次、用戶與審核</span>
          </div>
          <div className="overview-grid">
            <Module primary to="/admin/elections" title={t("pollsShort")} text={t("modulePolls")} />
            <Module primary to="/admin/users" title={t("deskUsers")} text={t("moduleUsers")} />
            <Module primary to="/reviews" title={t("deskReviews")} text={t("moduleReviews")} />
          </div>
        </div>
        <div className="home-section">
          <h2>其他</h2>
          <div className="link-grid">
            <Module compact to="/" title={t("backHome")} text={t("moduleHome")} />
            <Module compact to="/polls" title={t("polls")} text={t("modulePolls")} />
            <Module compact to="/announcements" title={t("notices")} text={t("moduleNotices")} />
            <Module compact to="/admin/accounts" title={t("deskAccounts")} text={t("moduleAdminAccounts")} />
            <Module compact to="/admin/records" title={t("deskRecords")} text={t("moduleRecords")} />
            <Module compact to="/messages" title={t("messages")} text={t("moduleMessages")} />
            <Module compact to="/admin/registration-check" title={t("checkTitle")} text={t("publishCheckLead")} />
          </div>
        </div>
      </div>
    );
  }

  if (account) {
    const name = account.nameZh || account.nameEn;
    const canPublish = ["district_councilor", "government_official", "legislative_council", "chief_executive"].includes(
      account.group?.key ?? "",
    );
    return (
      <div className="signed-home">
        <div className="home-hero">
          <div>
            <p className="eyebrow">選舉事務處 · 選民服務</p>
            <h1>{t("signedHello", { name })}</h1>
            <p>{t("signedInHomeLead")}</p>
          </div>
          <div className="hero-actions">
            <Link className="btn-primary" to="/ballots">
              {t("myBallots")}
            </Link>
            <Link className="btn-secondary" to="/messages">
              {t("messages")}
            </Link>
          </div>
        </div>
        <div className="home-section">
          <div className="home-section-head">
            <h2>帳戶與表決</h2>
            <span>資料、核對與投票</span>
          </div>
          <div className="overview-grid">
            <Module primary to="/profile" title={t("profile")} text={t("moduleProfile")} />
            <Module primary to="/check" title={t("checkTitle")} text={t("moduleCheck")} />
            <Module primary to="/ballots" title={t("myBallots")} text={t("moduleBallots")} />
          </div>
        </div>
        <div className="home-section">
          <h2>閱讀與資訊</h2>
          <div className="link-grid">
            <Module compact to="/announcements" title={t("notices")} text={t("moduleNotices")} />
            <Module compact to="/updates" title={t("updates")} text={t("moduleUpdates")} />
            <Module compact to="/polls" title={t("polls")} text={t("modulePolls")} />
            <Module compact to="/messages" title={t("messages")} text={t("moduleMessages")} />
            {canPublish ? (
              <Module compact to="/publish" title={t("publishTitle")} text={t("publishLead")} />
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const votingPolls = (feed?.polls ?? [])
    .filter((poll) => poll.status === "voting")
    .slice(0, 3);
  const finishedPolls = (feed?.polls ?? [])
    .filter((poll) => poll.status === "confirmed" || poll.status === "ended" || poll.status === "closed")
    .sort(
      (a, b) =>
        Number(Boolean(b.resultsPublishedAt)) - Number(Boolean(a.resultsPublishedAt)) ||
        Number(b.status === "confirmed") - Number(a.status === "confirmed") ||
        Number(b.id) - Number(a.id),
    )
    .slice(0, 6);
  const otherPolls = (feed?.polls ?? [])
    .filter((poll) => poll.status !== "voting" && poll.status !== "confirmed" && poll.status !== "ended" && poll.status !== "closed")
    .slice(0, 3);
  const shownPolls = [...votingPolls, ...finishedPolls, ...otherPolls].slice(0, 9);

  return (
    <div>
      <article className="card home-hero">
        <div>
          <p className="eyebrow">{t("officeShort")}</p>
          <h1>{t("systemName")}</h1>
          <p>{t("homeLead")}</p>
        </div>
        <div className="hero-actions">
          <Link className="btn-primary" to="/register">{t("registerAction")}</Link>
          <Link className="btn-secondary" to="/sign-in">{t("signIn")}</Link>
        </div>
      </article>

      <section className="home-section">
        <div className="home-section-head">
          <h2>{t("publishedHeading")}</h2>
          <Link to="/announcements">{t("viewAll")}</Link>
        </div>
        <div className="grid-list">
          {feed?.notices.slice(0, 3).map((notice) => (
            <Link className="item-card" key={`notice-${notice.id}`} to={`/announcements/${notice.id}`}>
              <div>
                <span className="badge">{t("notices")}</span>
                <span className="item-title">{pick(language, notice.titleZh, notice.titleEn)}</span>
                <span className="item-desc">{pick(language, notice.bodyZh, notice.bodyEn)}</span>
              </div>
              <span className="more">{t("readMore")}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-section">
        <div className="home-section-head">
          <h2>{t("polls")}</h2>
          <Link to="/polls">{t("viewAll")}</Link>
        </div>
        <div className="grid-list">
          {shownPolls.map((poll) => (
            <div className="item-card item-card-status" key={`poll-${poll.id}`} data-status={poll.status}>
              <span className="badge" data-status={poll.status}>
                {t(`status.${poll.status}`)}
                {" · "}
                {t(`category.${poll.category}`)}
              </span>
              <Link className="item-main" to={`/polls/${poll.id}`}>
                <div>
                  <span className="item-title">{pick(language, poll.titleZh, poll.titleEn)}</span>
                  <span className="item-desc">
                    {t("votingPeriod")}
                    {": "}
                    {formatWhen(language, poll.votingOpensAt)} – {formatWhen(language, poll.votingClosesAt)}
                  </span>
                </div>
              </Link>
              <div className="item-actions">
                <Link className="btn-secondary" to={`/polls/${poll.id}`}>{t("viewPoll")}</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {feed?.updates.length ? (
        <section className="home-section">
          <div className="home-section-head">
            <h2>{t("updates")}</h2>
            <Link to="/updates">{t("viewAll")}</Link>
          </div>
          <div className="grid-list">
            {feed.updates.slice(0, 6).map((update) => (
              <Link className="item-card" key={`update-${update.id}`} to={`/updates/${update.id}`}>
                <div>
                  <span className="badge">{pick(language, update.districtZh ?? "", update.districtEn ?? "")}</span>
                  <span className="item-title">{pick(language, update.titleZh, update.titleEn)}</span>
                  <span className="item-desc">{pick(language, update.bodyZh, update.bodyEn)}</span>
                </div>
                <span className="more">{t("readMore")}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
