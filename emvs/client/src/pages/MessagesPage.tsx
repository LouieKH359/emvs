import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { BackHome } from "../shell/BackHome";

type Item = {
  id: string;
  kind: string;
  titleZh: string;
  titleEn: string;
  status: "pending" | "approved" | "returned" | "rejected";
  createdAt: string;
  bodyZh: string | null;
  bodyEn: string | null;
};

type Inbox = { pending: Item[]; decisions: Item[]; unread: number };

function when(value: string, language: string): string {
  const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language.startsWith("zh") ? "zh-HK" : "en-HK", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function MessagesPage() {
  const { t, i18n } = useTranslation();
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [failed, setFailed] = useState(false);
  const language = i18n.language;
  const navigate = useNavigate();

  useEffect(() => {
    let live = true;
    void fetch("/api/v1/messages", { credentials: "include" })
      .then((response) => {
        if (response.status === 401) {
          navigate("/sign-in", { replace: true });
          return null;
        }
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Inbox>;
      })
      .then((body) => {
        if (!body || !live) return;
        if (!live) return;
        setInbox(body);
        void fetch("/api/v1/messages/read", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  if (failed) return <p className="form-error">{t("messagesLead")}</p>;
  if (!inbox) return null;

  const title = (item: Item) => (language.startsWith("zh") ? item.titleZh : item.titleEn);
  const body = (item: Item) => {
    if (item.status === "pending") return null;
    return (language.startsWith("zh") ? item.bodyZh : item.bodyEn) ?? null;
  };
  const statusLabel = (status: Item["status"]) =>
    status === "approved"
      ? t("reviewStatusApproved")
      : status === "returned"
        ? t("reviewStatusReturned")
        : status === "rejected"
          ? t("reviewStatusRejected")
          : t("messagesWaiting");

  return (
    <article className="card inbox-card">
      <BackHome />
      <h1>{t("messages")}</h1>
      <p className="page-lead">{t("messagesLead")}</p>

      <section className="inbox-section">
        <h2>{t("messagesPending")}</h2>
        {inbox.pending.length === 0 ? (
          <p className="empty-note">{t("messagesEmptyPending")}</p>
        ) : (
          inbox.pending.map((item) => (
            <div className="message-card" key={`pending-${item.kind}-${item.id}`}>
              <div className="message-head">
                <span className="message-title">{title(item)}</span>
                <span className="status-pill">{statusLabel("pending")}</span>
              </div>
              <span className="message-meta">{when(item.createdAt, language)}</span>
            </div>
          ))
        )}
      </section>

      <section className="inbox-section">
        <h2>{t("messagesDecisions")}</h2>
        {inbox.decisions.length === 0 ? (
          <p className="empty-note">{t("messagesEmptyDecisions")}</p>
        ) : (
          inbox.decisions.map((item) => (
            <div className="message-card" key={`decision-${item.id}`}>
              <div className="message-head">
                <span className="message-title">{title(item)}</span>
                <span className={`status-pill status-${item.status}`}>{statusLabel(item.status)}</span>
              </div>
              <span className="message-meta">{when(item.createdAt, language)}</span>
              {body(item) ? <p>{body(item)}</p> : null}
            </div>
          ))
        )}
      </section>
    </article>
  );
}
