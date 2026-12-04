import type { RowDataPacket } from "mysql2";
import { pool } from "../db/pool.js";

/**
 * 示範內容庫：一次寫入十則已發布公告或十則已審核社區近況，供錄影與試用，
 * 屬工具層，正式上架刪掉操作枱後不再存在，見 TL-02。
 */

type Notice = {
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
};

const NOTICES: Notice[] = [
  {
    titleZh: "選民登記核對下月展開",
    titleEn: "Voter registration checks open next month",
    bodyZh: "合資格選民可在指定期間內核對姓名、住址和聯絡資料。核對不等於重新登記，資料無變更也應確認一次。",
    bodyEn:
      "Eligible voters can check their name, address and contact details during the stated period. A check is not a new registration; confirm even when nothing has changed.",
  },
  {
    titleZh: "立法會換屆選舉提名期結束",
    titleEn: "Nomination period for the Legislative Council election closes",
    bodyZh: "提名期已結束，選舉事務處正核對提名表格。獲有效提名的候選人名單將於憲報公布。",
    bodyEn:
      "The nomination period has closed and the Registration and Electoral Office is checking the forms. The list of validly nominated candidates will be published in the Gazette.",
  },
  {
    titleZh: "投票站無障礙設施安排",
    titleEn: "Accessibility arrangements at polling stations",
    bodyZh: "各投票站設有無障礙通道、優先排隊安排及點字投票指南。有需要人士可聯絡選舉事務處預約協助。",
    bodyEn:
      "Polling stations provide step-free access, priority queues and braille voting guides. Voters who need assistance may contact the Registration and Electoral Office in advance.",
  },
  {
    titleZh: "電子選民登記冊使用指引",
    titleEn: "Guide to the electronic register of voters",
    bodyZh: "投票站人員會以電子選民登記冊核對身份。選民只需出示身份證，不需要列印登記通知書。",
    bodyEn:
      "Polling staff check identity against the electronic register of voters. Voters only need their identity card; a printed polling notice is not required.",
  },
  {
    titleZh: "社區民意微投票結果公布",
    titleEn: "Community micro-poll result published",
    bodyZh: "海濱長廊寵物公園的社區民意微投票已完成點算，結果已上載至選舉與微投票頁面。微投票不產生當選。",
    bodyEn:
      "The community micro-poll on the waterfront pet park has been counted and the result is available on the elections and micro-polls page. A micro-poll does not elect anyone.",
  },
  {
    titleZh: "智方便登入服務維護",
    titleEn: "iAM Smart sign-in maintenance",
    bodyZh: "智方便將於本星期六凌晨進行系統維護，期間以智方便登入可能暫停。選民仍可使用身份證號碼和密碼登入。",
    bodyEn:
      "iAM Smart will undergo maintenance in the early hours of this Saturday. Sign-in with iAM Smart may be unavailable; voters can still sign in with their identity card number and password.",
  },
  {
    titleZh: "投票日交通及特別安排",
    titleEn: "Polling day transport and special arrangements",
    bodyZh: "投票日部分道路會實施臨時交通安排，公共運輸營辦商將加開班次。請預留時間前往所屬投票站。",
    bodyEn:
      "Temporary traffic arrangements will apply on polling day and public transport operators will add services. Allow extra time to reach your polling station.",
  },
  {
    titleZh: "候選人簡介資料更正",
    titleEn: "Correction to candidate information",
    bodyZh: "一名候選人的政綱摘要已按更正後的文本更新。較早前下載的版本可能與現時網頁不同。",
    bodyEn:
      "One candidate's platform summary has been updated with the corrected text. Copies downloaded earlier may differ from the current page.",
  },
  {
    titleZh: "選舉事務處辦公時間調整",
    titleEn: "Registration and Electoral Office opening hours",
    bodyZh: "選舉事務處在投票日前一星期延長服務時間，星期六上午亦開放查詢。查詢熱線維持不變。",
    bodyEn:
      "The Registration and Electoral Office extends its hours in the week before polling day and opens on Saturday morning for enquiries. The enquiry hotline is unchanged.",
  },
  {
    titleZh: "點票中心開放安排",
    titleEn: "Counting station arrangements",
    bodyZh: "點票中心在點票期間開放予公眾觀察，名額有限，須預先登記並遵守現場秩序。",
    bodyEn:
      "Counting stations are open to public observers while counting takes place. Places are limited; register in advance and follow the rules on site.",
  },
];

type Update = {
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  districtZh: string;
  districtEn: string;
};

const UPDATES: Update[] = [
  {
    titleZh: "灣仔街市通風改善",
    titleEn: "Better ventilation at Wan Chai market",
    bodyZh: "街市走廊已加裝抽風機，繁忙時段加開側門，減少積熱和異味。",
    bodyEn: "Extractors have been added along the market corridor and a side door opens at busy times to reduce heat and odours.",
    districtZh: "灣仔區",
    districtEn: "Wan Chai District",
  },
  {
    titleZh: "銅鑼灣行人路擴闊",
    titleEn: "Wider pavement in Causeway Bay",
    bodyZh: "近巴士總站一段行人路已擴闊，並重鋪路面，方便輪椅和嬰兒車通過。",
    bodyEn: "A section of pavement near the bus terminus has been widened and resurfaced for wheelchairs and pushchairs.",
    districtZh: "灣仔區",
    districtEn: "Wan Chai District",
  },
  {
    titleZh: "北角海濱長廊寵物公園",
    titleEn: "Waterfront pet park in North Point",
    bodyZh: "海濱長廊新增寵物公園，設飲水點和圍欄，開放時間與長廊一致。",
    bodyEn: "A new pet park with water points and fencing has opened along the waterfront promenade, keeping the same hours as the promenade.",
    districtZh: "東區",
    districtEn: "Eastern District",
  },
  {
    titleZh: "鰂魚涌長者中心加開時段",
    titleEn: "Extra sessions at Quarry Bay elderly centre",
    bodyZh: "長者中心逢星期三下午加開健體班，名額四十個，可致電中心報名。",
    bodyEn: "The elderly centre now runs an extra exercise class on Wednesday afternoons with 40 places; call the centre to register.",
    districtZh: "東區",
    districtEn: "Eastern District",
  },
  {
    titleZh: "天后巴士站候車亭",
    titleEn: "New bus shelter at Tin Hau",
    bodyZh: "巴士站已加建候車亭和座椅，並補上夜間照明。",
    bodyEn: "A shelter and seating have been added at the bus stop, together with lighting for the evening.",
    districtZh: "灣仔區",
    districtEn: "Wan Chai District",
  },
  {
    titleZh: "跑馬地垃圾收集點改善",
    titleEn: "Improved refuse point in Happy Valley",
    bodyZh: "垃圾收集點已改為密封式設計，並加密清理班次，減少氣味。",
    bodyEn: "The refuse point has been enclosed and collection rounds increased to reduce odours.",
    districtZh: "灣仔區",
    districtEn: "Wan Chai District",
  },
  {
    titleZh: "堅尼地城海旁照明",
    titleEn: "Waterfront lighting in Kennedy Town",
    bodyZh: "海旁一段行人路加裝照明，夜間步行更安全。",
    bodyEn: "Lighting has been added along a section of the waterfront walkway to make evening walks safer.",
    districtZh: "中西區",
    districtEn: "Central and Western District",
  },
  {
    titleZh: "香港仔避風塘清淤",
    titleEn: "Dredging at Aberdeen typhoon shelter",
    bodyZh: "避風塘已完成清淤，泊位水深回復，工程期間的臨時安排已取消。",
    bodyEn: "Dredging at the typhoon shelter is complete, berth depths have recovered, and the temporary arrangements during works have ended.",
    districtZh: "南區",
    districtEn: "Southern District",
  },
  {
    titleZh: "觀塘順利邨籃球場翻新",
    titleEn: "Refurbished basketball court in Shun Lee",
    bodyZh: "籃球場已重鋪地面和更換籃架，夜間照明時間延長至晚上十時。",
    bodyEn: "The court has a new surface and hoops, and evening lighting now runs until 10 pm.",
    districtZh: "觀塘區",
    districtEn: "Kwun Tong District",
  },
  {
    titleZh: "沙田單車徑連接段",
    titleEn: "New cycle track link in Sha Tin",
    bodyZh: "一段新單車徑已接駁現有網絡，沿線加設指示牌和減速標記。",
    bodyEn: "A new section of cycle track now links to the existing network, with signs and slow-down markings along the route.",
    districtZh: "沙田區",
    districtEn: "Sha Tin District",
  },
];

export async function writeDemoContent(kind: "notices" | "updates"): Promise<{ inserted: number }> {
  const connection = await pool.getConnection();
  let inserted = 0;
  try {
    await connection.beginTransaction();
    if (kind === "notices") {
      for (const item of NOTICES) {
        const [result] = await connection.query(
          `INSERT INTO announcements (title_zh, title_en, body_zh, body_en, status, published_at)
           SELECT ?, ?, ?, ?, 'published', UTC_TIMESTAMP()
            WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title_zh = ?)`,
          [item.titleZh, item.titleEn, item.bodyZh, item.bodyEn, item.titleZh],
        );
        inserted += Number((result as { affectedRows?: number }).affectedRows ?? 0);
      }
    } else {
      const [owners] = await connection.query<RowDataPacket[]>(
        `SELECT a.id FROM accounts a
           JOIN account_roles r ON r.account_id = a.id AND r.role_key = 'district_councilor'
          ORDER BY a.id LIMIT 1`,
      );
      const ownerId = owners[0] ? Number(owners[0].id) : null;
      if (ownerId === null) {
        await connection.rollback();
        throw new Error("沒有區議員帳戶可以作為發布者。");
      }
      for (const item of UPDATES) {
        const [result] = await connection.query(
          `INSERT INTO community_updates
             (title_zh, title_en, body_zh, body_en, district_zh, district_en, status, published_at, account_id, decided_at)
           SELECT ?, ?, ?, ?, ?, ?, 'approved', UTC_TIMESTAMP(), ?, UTC_TIMESTAMP()
            WHERE NOT EXISTS (SELECT 1 FROM community_updates WHERE title_zh = ?)`,
          [item.titleZh, item.titleEn, item.bodyZh, item.bodyEn, item.districtZh, item.districtEn, ownerId, item.titleZh],
        );
        inserted += Number((result as { affectedRows?: number }).affectedRows ?? 0);
      }
    }
    await connection.commit();
    return { inserted };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
