import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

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
  return date.toLocaleString(language.startsWith("zh") ? "zh-HK" : "en-HK", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MessagesPage() {
  const { t, i18n } = useTranslation();
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [failed, setFailed] = useState(false);
  const language = i18n.language;

  useEffect(() => {
    let live = true;
    void fetch("/api/v1/messages", { credentials: "include" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Inbox>;
      })
      .then((body) => {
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

  return (
    <div className="inbox">
      <h1>{t("messages")}</h1>
      <p className="page-lead">{t("messagesLead")}</p>

      <section className="inbox-section">
        <h2>{t("messagesPending")}</h2>
        {inbox.pending.length === 0 ? (
          <p className="empty-note">{t("messagesEmptyPending")}</p>
        ) : (
          inbox.pending.map((item) => (
            <article className="inbox-item" key={`pending-${item.kind}-${item.id}`}>
              <div className="inbox-head">
                <strong>{title(item)}</strong>
                <span className="status-pill">{t("messagesWaiting")}</span>
              </div>
              <time className="inbox-date">{when(item.createdAt, language)}</time>
            </article>
          ))
        )}
      </section>

      <section className="inbox-section">
        <h2>{t("messagesDecisions")}</h2>
        {inbox.decisions.length === 0 ? (
          <p className="empty-note">{t("messagesEmptyDecisions")}</p>
        ) : (
          inbox.decisions.map((item) => (
            <article className="inbox-item" key={`decision-${item.id}`}>
              <div className="inbox-head">
                <strong>{title(item)}</strong>
              </div>
              <time className="inbox-date">{when(item.createdAt, language)}</time>
              {body(item) ? <p className="inbox-body">{body(item)}</p> : null}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
