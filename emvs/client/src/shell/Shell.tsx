import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { AccountGroup } from "@emvs/shared";
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate } from "react-router-dom";
import { ConsoleDock } from "../console/ConsoleDock";
import "./shell.css";
import "./refresh.css";

type Account = {
  nameZh: string | null;
  nameEn: string;
  kind: "general" | "admin";
  group: AccountGroup;
};

// 每個功能組別一個色，頁頭標籤用同一套色值，見 docs/design.md「按帳戶分色」。
const GROUP_TONE: Record<string, { fg: string; bg: string }> = {
  general: { fg: "#2d5a27", bg: "#e6efe2" },
  reviewer: { fg: "#0369a1", bg: "#e0f2fe" },
  district_councilor: { fg: "#0f766e", bg: "#ccfbf1" },
  legislative_council: { fg: "#4338ca", bg: "#e0e7ff" },
  chief_executive: { fg: "#6b21a8", bg: "#f3e8ff" },
  government_official: { fg: "#334155", bg: "#e2e8f0" },
  admin: { fg: "#c2410c", bg: "#ffe4cc" },
};

function groupLabel(t: (key: string) => string, group: AccountGroup): string {
  switch (group.key) {
    case "reviewer":
      return t(`groupReviewer${group.level ?? 1}`);
    case "chief_executive":
      return t("groupChiefExecutive");
    case "legislative_council":
      return t("groupLegislativeCouncil");
    case "district_councilor":
      return t("groupDistrictCouncilor");
    case "government_official":
      return group.titleZh ?? group.titleEn ?? t("groupGovernmentOfficial");
    case "admin":
      return t("groupAdmin");
    default:
      return t("groupGeneral");
  }
}

export function Shell() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-Hant";
  const location = useLocation();
  const narrow = useMatch("/accessibility");
  const navigate = useNavigate();
  const [account, setAccount] = useState<Account | null>(null);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    void fetch("/api/v1/session", { credentials: "include" })
      .then((response) => response.json())
      .then((body: { account: Account | null }) => {
        setAccount(body.account);
      });
  }, [location.pathname]);

  const canReview = Boolean(account && (account.kind === "admin" || (account.group.level ?? 0) >= 1));

  // 只有四類發布者看得到「發布」，見 FR-23、FR-67。
  const publisher = Boolean(
    account &&
      ["chief_executive", "legislative_council", "government_official", "district_councilor"].includes(
        account.group.key,
      ),
  );

  useEffect(() => {
    if (!canReview) {
      setPending(0);
      return;
    }
    void fetch("/api/v1/reviews/summary", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { counts?: Record<string, number> } | null) => {
        if (!body?.counts) {
          setPending(0);
          return;
        }
        setPending(
          body.counts.name +
            body.counts.address +
            body.counts.candidacy +
            (body.counts.update ?? 0) +
            (body.counts.poll_text ?? 0),
        );
      });
  }, [canReview, location.pathname]);

  async function logout(): Promise<void> {
    await fetch("/api/v1/session/end", { method: "POST", credentials: "include" });
    setAccount(null);
    navigate("/");
  }

  const tone = account ? GROUP_TONE[account.group.key] ?? GROUP_TONE.general : null;
  // 一般帳戶與未登入都用預設的淺色線，只有持有功能組別的帳戶才換線色。
  const lineTone = account && account.group.key !== "general" ? tone : null;

  return (
    <div className={account?.kind === "admin" ? "shell admin-theme" : account ? "shell signed-in" : "shell"}>
      <a className="skip" href="#content">
        {t("skip")}
      </a>
      <header>
        <div
          className="masthead"
          style={lineTone ? ({ "--group-line": lineTone.fg } as CSSProperties) : undefined}
        >
          <div className="masthead-inner">
            <div className="masthead-main">
              <Link className="brand" to="/">
                {t("systemName")}
              </Link>
              <nav className="nav-links">
                {account?.kind === "admin" ? (
                  <>
                    <span className="nav-cluster">
                      <NavLink className="nav-link" to="/admin/elections">{t("pollsShort")}</NavLink>
                      <NavLink className="nav-link" to="/admin/notices">{t("notices")}</NavLink>
                      <NavLink className="nav-link" to="/admin/users">{t("deskUsers")}</NavLink>
                      <NavLink className="nav-link" to="/admin/accounts">{t("deskAccounts")}</NavLink>
                      <NavLink className="nav-link" to="/admin/records">{t("deskRecords")}</NavLink>
                      <NavLink className="nav-link" to="/messages">{t("navMessages")}</NavLink>
                    </span>
                    <span className="nav-split" aria-hidden="true" />
                    <NavLink className="nav-link nav-review" to="/reviews">
                      {t("deskReviews")}
                      {pending > 0 ? <span className="nav-count">{pending}</span> : null}
                    </NavLink>
                  </>
                ) : (
                  <>
                    <span className="nav-cluster">
                      <NavLink className="nav-link" to="/" end>{t("navHome")}</NavLink>
                      <NavLink className="nav-link" to="/announcements">{t("notices")}</NavLink>
                      <NavLink className="nav-link" to="/updates">{t("updates")}</NavLink>
                      {account ? (
                        <NavLink className="nav-link" to="/ballots">{t("myBallots")}</NavLink>
                      ) : (
                        <NavLink className="nav-link" to="/polls">{t("polls")}</NavLink>
                      )}
                      {account ? (
                        <NavLink className="nav-link" to="/messages">{t("navMessages")}</NavLink>
                      ) : null}
                      {publisher ? (
                        <NavLink className="nav-link" to="/publish">{t("navPublish")}</NavLink>
                      ) : null}
                    </span>
                    {account && (account.group.level ?? 0) >= 1 ? (
                      <>
                        <span className="nav-split" aria-hidden="true" />
                        <NavLink className="nav-link nav-review" to="/reviews">
                          {t("deskReviews")}
                          {pending > 0 ? <span className="nav-count">{pending}</span> : null}
                        </NavLink>
                      </>
                    ) : null}
                  </>
                )}
              </nav>
            </div>
            <div className="nav-account">
              {account ? (
                <>
                  <Link className="who" to={account.kind === "admin" ? "/admin" : "/profile"}>
                    <span
                      className="who-group"
                      style={{ color: tone?.fg, backgroundColor: tone?.bg }}
                    >
                      {groupLabel(t, account.group)}
                      {account.group.paused ? ` · ${t("groupPaused")}` : ""}
                    </span>
                    <span className="who-name">{account.nameZh || account.nameEn}</span>
                  </Link>
                  <button className="logout" type="button" onClick={() => void logout()}>
                    {t("logout")}
                  </button>
                </>
              ) : (
                <NavLink className="sign-in" to="/sign-in">{t("signIn")}</NavLink>
              )}
            </div>
          </div>
        </div>
      </header>
      <main id="content" className={narrow ? "content content-narrow" : "content"}>
        <Outlet />
      </main>
      <footer className="footer">
        <div className="footer-inner">
          <span className="office">
            <span className="office-zh">選舉事務處</span>
            <span className="office-en">Registration and Electoral Office</span>
          </span>
          <div className="footer-side">
            <NavLink to="/accessibility">{t("accessibility")}</NavLink>
            <div className="languages">
              <button
                type="button"
                aria-pressed={language === "zh-Hant"}
                onClick={() => void i18n.changeLanguage("zh-Hant")}
              >
                繁體中文
              </button>
              <span className="lang-rule" aria-hidden="true" />
              <button
                type="button"
                aria-pressed={language === "en"}
                onClick={() => void i18n.changeLanguage("en")}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </footer>
      <ConsoleDock />
    </div>
  );
}
