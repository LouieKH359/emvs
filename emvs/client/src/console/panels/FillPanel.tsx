import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ADDRESS_FIELDS,
  ADDRESS_TEMPLATES,
  CANDIDACY_CONTACT,
  CANDIDACY_TEMPLATES,
  NAME_TEMPLATES,
  PROFILE_TEMPLATE,
  REGISTRATION_TEMPLATES,
  type AddressTemplate,
  type ManifestoTemplate,
  type NameTemplate,
  type ProfileTemplate,
  type RegistrationTemplate,
} from "./fixtures";
import {
  fillHkid,
  fillManifesto,
  manifestoCount,
  presentFields,
  setChoice,
  setField,
  setToggle,
} from "./fillExtra";
import "./fill.css";

/**
 * 分區二「本頁」：把這一頁的欄位填成測試資料，見 TL-05。
 *
 * 只寫欄位，從不按下提交、確認、通過、拒絕等按鈕，填完由本人自己按（TL-01）。
 * 頁面上沒有的欄位不會被憑空補上；整組都找不到時按鈕置灰。
 */

const NO_FIELD = "這一頁沒有這個欄位";
const FILLED = "已填入，請自己按提交";

const ADDRESS_NAMES = ADDRESS_FIELDS.map((field) => field.name);

const REGISTRATION_NAMES: readonly string[] = [
  "nameEn",
  "nameZh",
  "noChineseName",
  "hkidPrefix",
  "hkidDigits",
  "hkidCheck",
  "sex",
  "birthDate",
  "phone",
  "email",
  ...ADDRESS_NAMES,
  "password",
  "passwordConfirm",
];

const NAME_NAMES: readonly string[] = ["nameEn", "nameZh"];
const CONTACT_NAMES: readonly string[] = ["phone", "email"];
const IAM_NAMES: readonly string[] = [
  "phone",
  "email",
  ...ADDRESS_NAMES,
  "password",
  "passwordConfirm",
];

const FIELD_LABELS: Record<string, string> = {
  districtCode: "區",
  flat: "室",
  floor: "樓",
  block: "座",
  building: "大廈名稱",
  estate: "屋苑名稱",
  street: "門牌號數及街道名稱",
  nameEn: "英文姓名",
  nameZh: "中文姓名",
  noChineseName: "沒有中文姓名",
  hkid: "身份證號碼",
  hkidPrefix: "身份證英文字母",
  hkidDigits: "身份證數字",
  hkidCheck: "身份證校驗碼",
  birthDate: "出生日期",
  sex: "性別",
  phone: "手提電話",
  email: "電郵",
  password: "密碼",
  passwordConfirm: "確認密碼",
  manifestoZh: "中文政綱",
  manifestoEn: "英文政綱",
};

function labelOf(name: string): string {
  return FIELD_LABELS[name] ?? name;
}

type Presence = {
  address: string[];
  registration: string[];
  name: string[];
  iam: string[];
  contact: string[];
  manifestos: number;
};

function readPresence(): Presence {
  return {
    address: presentFields(ADDRESS_NAMES),
    registration: presentFields(REGISTRATION_NAMES),
    name: presentFields(NAME_NAMES),
    iam: presentFields(IAM_NAMES),
    contact: presentFields(CONTACT_NAMES),
    manifestos: manifestoCount(),
  };
}

function missingOf(
  found: readonly string[],
  needed: readonly string[],
): string[] {
  return needed.filter((name) => !found.includes(name));
}

/** 只認這幾條路徑；其他頁面沒有可代填的範本。 */
type RouteKind =
  "sign-in" | "register" | "check" | "address" | "name" | "candidacy" | "iam" | "iam-smart";

function routeOf(pathname: string): RouteKind | null {
  if (pathname === "/sign-in") return "sign-in";
  if (pathname === "/register") return "register";
  if (pathname === "/check") return "check";
  if (pathname === "/profile/address") return "address";
  if (pathname === "/profile/name") return "name";
  if (/^\/polls\/[^/]+\/candidacy$/.test(pathname)) return "candidacy";
  if (pathname === "/iam-smart") return "iam-smart";
  if (pathname === "/iam-smart/profile") return "iam";
  return null;
}

function fillAddress(template: AddressTemplate): string[] {
  const skipped: string[] = [];
  for (const field of ADDRESS_FIELDS) {
    if (!setField(field.name, template[field.name])) skipped.push(field.name);
  }
  return skipped;
}

function fillRegistrationTemplate(template: RegistrationTemplate): string[] {
  const skipped: string[] = [];
  const write = (name: string, value: string) => {
    if (!setField(name, value)) skipped.push(name);
  };
  // 先處理「沒有中文姓名」，讓中文姓名欄先解除停用。
  setToggle('[name="noChineseName"]', template.noChineseName);
  write("nameEn", template.nameEn);
  write("nameZh", template.noChineseName ? "" : template.nameZh);
  if (!fillHkid(template.hkid)) skipped.push("hkid");
  setChoice("sex", template.sex);
  write("birthDate", template.birthDate);
  write("phone", template.phone);
  write("email", template.email);
  const { address } = template;
  for (const field of ADDRESS_FIELDS) {
    write(field.name, address[field.name]);
  }
  write("password", template.password);
  write("passwordConfirm", template.password);
  return skipped;
}

function fillNameTemplate(template: NameTemplate): string[] {
  // 姓名頁的「沒有中文姓名」核取方塊沒有 name，用位置找。
  setToggle('.name-zh-field input[type="checkbox"]', false);
  const skipped: string[] = [];
  if (!setField("nameEn", template.nameEn)) skipped.push("nameEn");
  if (!setField("nameZh", template.nameZh)) skipped.push("nameZh");
  return skipped;
}

function fillManifestoTemplate(template: ManifestoTemplate): string[] {
  const skipped: string[] = [];
  if (!fillManifesto(0, template.manifestoZh)) skipped.push("manifestoZh");
  if (!fillManifesto(1, template.manifestoEn)) skipped.push("manifestoEn");
  return skipped;
}

function fillContactTemplate(): string[] {
  const skipped: string[] = [];
  if (!setField("phone", CANDIDACY_CONTACT.phone)) skipped.push("phone");
  if (!setField("email", CANDIDACY_CONTACT.email)) skipped.push("email");
  return skipped;
}

function fillProfileTemplate(template: ProfileTemplate): string[] {
  const skipped: string[] = [];
  const write = (name: string, value: string) => {
    if (!setField(name, value)) skipped.push(name);
  };
  write("phone", template.phone);
  write("email", template.email);
  const { address } = template;
  for (const field of ADDRESS_FIELDS) {
    write(field.name, address[field.name]);
  }
  write("password", template.password);
  write("passwordConfirm", template.password);
  return skipped;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="fill-group">
      <h4>{title}</h4>
      <div className="fill-list">{children}</div>
    </div>
  );
}

type FillItemProps = {
  label: string;
  /** 整組欄位都不在這一頁。 */
  blocked: boolean;
  /** 這一頁缺哪幾欄，空陣列表示全部都找得到。 */
  missing: string[];
  title?: string;
  onFill: () => void;
};

function FillItem({ label, blocked, missing, title, onFill }: FillItemProps) {
  return (
    <div className="fill-item">
      <button type="button" disabled={blocked} title={title} onClick={onFill}>
        {label}
      </button>
      {blocked ? (
        <span className="fill-item-note">{NO_FIELD}</span>
      ) : missing.length > 0 ? (
        <span className="fill-item-note">{`缺 ${missing.map(labelOf).join("、")}`}</span>
      ) : null}
    </div>
  );
}

/**
 * 換頁時整個面板重掛，提示和「更多」自然回到初始狀態，不必在 effect 裡重設。
 * 這也讓每個路徑各自持有一份欄位判斷，不會把上一頁的結果帶過來。
 */
export function FillPanel() {
  const { pathname } = useLocation();
  return <FillPage key={pathname} pathname={pathname} />;
}

function FillPage({ pathname }: { pathname: string }) {
  const navigate = useNavigate();
  const [said, setSaid] = useState<string | null>(null);
  const [scanSaid, setScanSaid] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [presence, setPresence] = useState<Presence>(readPresence);

  useEffect(() => {
    // 頁面可能比操作枱晚渲染（例如個人資料要讀取後才出現），欄位一出現就更新按鈕。
    // 第一次讀取放在下一個影格，等這一批 DOM 改動真的落地。
    let timer = 0;
    const sync = () => {
      const next = readPresence();
      setPresence((current) =>
        JSON.stringify(current) === JSON.stringify(next) ? current : next,
      );
    };
    const frame = window.requestAnimationFrame(sync);
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 120);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  function run(action: () => string[]): void {
    const skipped = action();
    setSaid(
      skipped.length === 0
        ? FILLED
        : `${FILLED}（這一頁沒有 ${skipped.map(labelOf).join("、")}）`,
    );
  }

  /** 等同用手機掃描這一頁的二維碼：在新分頁打開確認頁，並把這一頁標成已掃描。 */
  async function scanQr(): Promise<void> {
    const image = document.querySelector<HTMLImageElement>(".iam-qr[data-iam-url]");
    const url = image?.dataset.iamUrl;
    if (!url) {
      setScanSaid("這一頁還沒有二維碼，請稍等或按「刷新二維碼」。");
      return;
    }
    let token = "";
    try {
      token = new URL(url).searchParams.get("token") ?? "";
    } catch {
      token = "";
    }
    if (!token) {
      setScanSaid("二維碼沒有有效連結，請刷新後再試。");
      return;
    }
    const tab = window.open(url, "_blank");
    if (!tab) {
      setScanSaid("瀏覽器攔截了新分頁，請允許這個網站彈出視窗。");
      return;
    }
    const response = await fetch("/api/v1/iam-smart/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    setScanSaid(
      response.ok
        ? "已掃描，確認頁已在新分頁打開。"
        : "掃描沒有完成，請刷新二維碼後再試。",
    );
  }

  const route = routeOf(pathname);

  const saidLine = said ? (
    <p className="fill-said" role="status">
      {said}
    </p>
  ) : null;

  if (route === "sign-in") {
    return (
      <section className="console-panel fill-panel">
        <h3>本頁</h3>
        <p className="console-hint">這一頁請用上面的「切換身分」。</p>
        <div className="console-actions">
          <div className="console-row">
            <button type="button" onClick={() => navigate("/admin/sign-in")}>
              切到管理員登入
            </button>
            <button type="button" onClick={() => navigate("/iam-smart")}>
              切到智方便
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (route === "iam-smart") {
    return (
      <section className="console-panel fill-panel">
        <h3>本頁</h3>
        <div className="console-actions">
          <div className="console-row">
            <button type="button" onClick={() => void scanQr()}>
              掃描本頁二維碼
            </button>
          </div>
        </div>
        <p className="console-hint">
          {scanSaid ?? "等同用手機掃描這一頁的二維碼，會在新分頁打開確認頁。"}
        </p>
      </section>
    );
  }

  if (route === null) {
    return (
      <section className="console-panel fill-panel">
        <h3>本頁</h3>
        <p className="console-empty">這一頁沒有可代填的資料</p>
        {saidLine}
      </section>
    );
  }

  const addressMissing = missingOf(presence.address, ADDRESS_NAMES);
  const addressBlocked = presence.address.length === 0;
  const addressItems = (
    showAll ? ADDRESS_TEMPLATES : ADDRESS_TEMPLATES.slice(0, 4)
  ).map((template) => (
    <FillItem
      key={template.id}
      label={template.labelZh}
      blocked={addressBlocked}
      missing={addressMissing}
      onFill={() => run(() => fillAddress(template))}
    />
  ));

  const manifestoMissing: string[] =
    presence.manifestos >= 2
      ? []
      : presence.manifestos === 1
        ? ["manifestoEn"]
        : ["manifestoZh", "manifestoEn"];

  return (
    <section className="console-panel fill-panel">
      <h3>本頁</h3>
      {saidLine}

      {route === "register" ? (
        <Group title="登記資料">
          {REGISTRATION_TEMPLATES.map((template) => (
            <FillItem
              key={template.id}
              label={template.labelZh}
              blocked={presence.registration.length === 0}
              missing={missingOf(presence.registration, REGISTRATION_NAMES)}
              onFill={() => run(() => fillRegistrationTemplate(template))}
            />
          ))}
        </Group>
      ) : null}

      {route === "check" ? (
        <>
          <p className="console-hint">
            這一頁把住址顯示成文字，沒有住址欄位；要改住址請用「更改住址」頁。
          </p>
          <Group title="住址模板（18 區）">{addressItems}</Group>
          <button
            type="button"
            className="fill-more"
            onClick={() => setShowAll((current) => !current)}
          >
            {showAll ? "收起" : "更多"}
          </button>
        </>
      ) : null}

      {route === "address" ? (
        <>
          <Group title="住址模板（18 區）">{addressItems}</Group>
          <button
            type="button"
            className="fill-more"
            onClick={() => setShowAll((current) => !current)}
          >
            {showAll ? "收起" : "更多"}
          </button>
          <p className="console-hint">住址證明要自己選檔，這裡不代填。</p>
        </>
      ) : null}

      {route === "name" ? (
        <>
          <Group title="姓名">
            {NAME_TEMPLATES.map((template) => (
              <FillItem
                key={template.id}
                label={template.labelZh}
                title={template.noteZh}
                blocked={presence.name.length === 0}
                missing={missingOf(presence.name, NAME_NAMES)}
                onFill={() => run(() => fillNameTemplate(template))}
              />
            ))}
          </Group>
          <p className="console-hint">證明文件要自己選檔，這裡不代填。</p>
        </>
      ) : null}

      {route === "candidacy" ? (
        <>
          <Group title="政綱">
            {CANDIDACY_TEMPLATES.map((template) => (
              <FillItem
                key={template.id}
                label={template.labelZh}
                blocked={presence.manifestos === 0}
                missing={manifestoMissing}
                onFill={() => run(() => fillManifestoTemplate(template))}
              />
            ))}
          </Group>
          <Group title="聯絡資料">
            <FillItem
              label={CANDIDACY_CONTACT.labelZh}
              blocked={presence.contact.length === 0}
              missing={missingOf(presence.contact, CONTACT_NAMES)}
              onFill={() => run(fillContactTemplate)}
            />
          </Group>
        </>
      ) : null}

      {route === "iam" ? (
        <Group title="個人資料">
          <FillItem
            label={PROFILE_TEMPLATE.labelZh}
            blocked={presence.iam.length === 0}
            missing={missingOf(presence.iam, IAM_NAMES)}
            onFill={() => run(() => fillProfileTemplate(PROFILE_TEMPLATE))}
          />
        </Group>
      ) : null}
    </section>
  );
}
