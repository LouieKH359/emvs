import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AdminRecord } from "@emvs/shared";

function when(iso: string): string {
  const language = document.documentElement.lang === "en" ? "en-GB" : "zh-HK";
  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Hong_Kong",
  }).format(new Date(iso));
}

type RecordPage = { items: AdminRecord[]; total: number };

const ACTION_LABELS: Record<string, string> = {
  "election.status": "場次狀態",
  "election.updated": "修改場次",
  "election.confirmed": "確認場次",
  "election.candidates_confirmed": "確認參選人",
  "election.assignment": "賦予類別",
  "ballot.cast": "提交選票",
  "review.decided": "審核決定",
  "notice.published": "發布公告",
  "notice.withdrawn": "撤回公告",
  "user.corrected": "糾正帳戶",
  "user.group": "更改組別",
  "admin.created": "建立管理員",
  "admin.password": "重設管理員密碼",
  "poll.publisher_reschedule": "發布者改期",
  "poll.publisher_status": "發布者取消或結束",
  "poll.results": "公布結果",
};

export function AdminRecordsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [data, setData] = useState<RecordPage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch(`/api/v1/admin/records?page=${page}`, { credentials: "include" }).then(async (response) => {
      if (!response.ok) {
        setError(t("auditNoPermission"));
        return;
      }
      setError("");
      setData((await response.json()) as RecordPage);
    });
  }, [page, t]);

  const pages = data ? Math.max(1, Math.ceil(data.total / 40)) : 1;

  return (
    <>
      <header className="page-head">
        <h1>{t("deskRecords")}</h1>
        <p>{t("auditLead")}</p>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {data ? (
        <>
          <table className="audit-table">
            <thead>
              <tr>
                <th>{t("auditWhen")}</th>
                <th>{t("auditActor")}</th>
                <th>{t("auditAction")}</th>
                <th>{t("auditTarget")}</th>
                <th>{t("auditDetail")}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <td className="audit-when">{when(item.createdAt)}</td>
                  <td>
                    {item.actorNameZh || item.actorNameEn || `#${item.actorId}`}
                    <span className="audit-kind">
                      {item.actorKind === "admin" ? t("auditActorAdmin") : t("auditActorAccount")}
                    </span>
                  </td>
                  <td title={item.action}>
                    {ACTION_LABELS[item.action] ?? t("auditActionOther")}
                  </td>
                  <td>
                    {item.targetKind ? `${item.targetKind} #${item.targetId ?? ""}` : "—"}
                  </td>
                  <td>{document.documentElement.lang === "en" ? item.detailEn : item.detailZh}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.items.length === 0 ? <p className="review-empty">{t("auditEmpty")}</p> : null}
          <div className="audit-pager">
            <button
              className="btn-secondary"
              type="button"
              disabled={page === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
            >
              {t("auditPrev")}
            </button>
            <span>
              {t("auditPage", { page: page + 1, pages })}
            </span>
            <button
              className="btn-secondary"
              type="button"
              disabled={page + 1 >= pages}
              onClick={() => setPage((value) => value + 1)}
            >
              {t("auditNext")}
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}
