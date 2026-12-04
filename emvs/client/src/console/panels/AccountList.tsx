import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 「資料」分頁最底的帳戶一覽。測試時每個人拿到的帳戶不同，這裏列出全部，
 * 可按姓名或身份證號碼搜尋，點一行把號碼複製到剪貼板。
 */

type AccountRow = {
  id: string;
  nameZh: string;
  nameEn: string;
  hkid: string;
  districtCode: string | null;
  role: string | null;
  level: number | null;
  titleZh: string | null;
  titleEn: string | null;
  expiresAt: string | null;
};

function roleLabel(row: AccountRow): string {
  if (!row.role) return "一般帳戶";
  if (row.role === "reviewer") return `${row.level ?? 1} 級審核人員`;
  if (row.role === "district_councilor") return "區議員";
  if (row.titleZh) return row.titleZh;
  if (row.role === "chief_executive") return "行政長官";
  if (row.role === "legislative_council") return "立法會議員";
  if (row.role === "government_official") return "政府官員";
  return row.role;
}

export function AccountList() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async (value: string) => {
    setLoading(true);
    try {
      const response = await fetch(`/api/v1/console/users?q=${encodeURIComponent(value)}`, {
        credentials: "include",
      });
      if (!response.ok) {
        setRows([]);
        return;
      }
      const body = (await response.json()) as { total: number; accounts: AccountRow[] };
      setRows(body.accounts);
      setTotal(body.total);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void load(q), q ? 250 : 0);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [q, load]);

  const copy = async (hkid: string) => {
    try {
      await navigator.clipboard.writeText(hkid);
    } catch {
      /* 剪貼板不可用時仍顯示已選中的號碼 */
    }
    setCopied(hkid);
    window.setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="console-group account-list">
      <h4>
        帳戶一覽 <span className="console-count">{total}</span>
      </h4>
      <input
        type="search"
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="搜尋姓名或身份證號碼"
        aria-label="搜尋帳戶"
      />
      <p className="console-hint">點一行可複製身份證號碼，貼到登入頁使用。</p>
      <ul className="account-rows">
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" onClick={() => void copy(row.hkid)} title="複製身份證號碼">
              <span className="account-name">{row.nameZh || row.nameEn}</span>
              <span className="account-hkid">{copied === row.hkid ? "已複製" : row.hkid}</span>
              <span className="account-role">{roleLabel(row)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!loading && rows.length === 0 ? <p className="console-hint">沒有符合的帳戶。</p> : null}
      {rows.length === 400 ? <p className="console-hint">只顯示首 400 個，請用搜尋收窄。</p> : null}
    </div>
  );
}
