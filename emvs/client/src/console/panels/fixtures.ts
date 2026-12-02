import type { DistrictCode } from "@emvs/shared";

/**
 * 分區二「本頁」代填用的材料，見 TL-05。
 * 這個檔案只放資料和型別，不碰頁面、不寫入任何東西。
 */

export type TemplateBase = {
  id: string;
  labelZh: string;
  labelEn: string;
};

/** FR-63 的六個住址欄位，加上所屬區。 */
export type AddressFields = {
  districtCode: DistrictCode;
  flat: string;
  floor: string;
  block: string;
  building: string;
  estate: string;
  street: string;
};

/** 住址欄位在頁面上的 `name`，次序跟 FR-63 一致。 */
export const ADDRESS_FIELDS = [
  { name: "districtCode", labelZh: "區", labelEn: "District" },
  { name: "flat", labelZh: "室", labelEn: "Flat" },
  { name: "floor", labelZh: "樓", labelEn: "Floor" },
  { name: "block", labelZh: "座", labelEn: "Block" },
  { name: "building", labelZh: "大廈名稱", labelEn: "Building" },
  { name: "estate", labelZh: "屋苑名稱", labelEn: "Estate" },
  {
    name: "street",
    labelZh: "門牌號數及街道名稱",
    labelEn: "Street and number",
  },
] as const;

export type AddressFieldName = (typeof ADDRESS_FIELDS)[number]["name"];

export type AddressTemplate = TemplateBase & AddressFields;

/** 香港 18 區各一條住址，只用於代填，不是任何人的真實住址。 */
export const ADDRESS_TEMPLATES: readonly AddressTemplate[] = [
  {
    id: "address-cw",
    labelZh: "中西區・德輔道中",
    labelEn: "Central and Western · Des Voeux Road Central",
    districtCode: "CW",
    flat: "12",
    floor: "18",
    block: "A",
    building: "永安中心",
    estate: "",
    street: "德輔道中 211 號",
  },
  {
    id: "address-wc",
    labelZh: "灣仔區・軒尼詩道",
    labelEn: "Wan Chai · Hennessy Road",
    districtCode: "WC",
    flat: "8",
    floor: "23",
    block: "B",
    building: "伊利莎伯大廈",
    estate: "",
    street: "軒尼詩道 250 號",
  },
  {
    id: "address-e",
    labelZh: "東區・太古城道",
    labelEn: "Eastern · Tai Koo Shing Road",
    districtCode: "E",
    flat: "5",
    floor: "12",
    block: "",
    building: "太古城高山台",
    estate: "太古城",
    street: "太古城道 18 號",
  },
  {
    id: "address-s",
    labelZh: "南區・香港仔大道",
    labelEn: "Southern · Aberdeen Main Road",
    districtCode: "S",
    flat: "3",
    floor: "8",
    block: "C",
    building: "香港仔中心",
    estate: "",
    street: "香港仔大道 180 號",
  },
  {
    id: "address-ytm",
    labelZh: "油尖旺區・彌敦道",
    labelEn: "Yau Tsim Mong · Nathan Road",
    districtCode: "YTM",
    flat: "7",
    floor: "15",
    block: "",
    building: "恒豐中心",
    estate: "",
    street: "彌敦道 228 號",
  },
  {
    id: "address-ssp",
    labelZh: "深水埗區・欽州街",
    labelEn: "Sham Shui Po · Yen Chow Street",
    districtCode: "SSP",
    flat: "9",
    floor: "6",
    block: "D",
    building: "西九龍中心",
    estate: "",
    street: "欽州街 37 號",
  },
  {
    id: "address-kc",
    labelZh: "九龍城區・德安街",
    labelEn: "Kowloon City · Tak On Street",
    districtCode: "KC",
    flat: "2",
    floor: "11",
    block: "",
    building: "黃埔花園百合苑",
    estate: "黃埔花園",
    street: "德安街 11 號",
  },
  {
    id: "address-wts",
    labelZh: "黃大仙區・毓華街",
    labelEn: "Wong Tai Sin · Yuk Wah Street",
    districtCode: "WTS",
    flat: "14",
    floor: "9",
    block: "B",
    building: "慈雲山中心",
    estate: "",
    street: "毓華街 23 號",
  },
  {
    id: "address-kt",
    labelZh: "觀塘區・觀塘道",
    labelEn: "Kwun Tong · Kwun Tong Road",
    districtCode: "KT",
    flat: "6",
    floor: "20",
    block: "",
    building: "觀塘廣場",
    estate: "",
    street: "觀塘道 336 號",
  },
  {
    id: "address-tw",
    labelZh: "荃灣區・大壩街",
    labelEn: "Tsuen Wan · Tai Pa Street",
    districtCode: "TW",
    flat: "1",
    floor: "5",
    block: "A",
    building: "荃灣廣場",
    estate: "",
    street: "大壩街 4 號",
  },
  {
    id: "address-tm",
    labelZh: "屯門區・屯門鄉事會路",
    labelEn: "Tuen Mun · Tuen Mun Heung Sze Wui Road",
    districtCode: "TM",
    flat: "11",
    floor: "17",
    block: "",
    building: "屯門市廣場第 2 座",
    estate: "屯門市廣場",
    street: "屯門鄉事會路 2 號",
  },
  {
    id: "address-yl",
    labelZh: "元朗區・青山公路元朗段",
    labelEn: "Yuen Long · Castle Peak Road (Yuen Long)",
    districtCode: "YL",
    flat: "10",
    floor: "3",
    block: "E",
    building: "元朗廣場",
    estate: "",
    street: "青山公路元朗段 99 號",
  },
  {
    id: "address-n",
    labelZh: "北區・彩園路",
    labelEn: "North · Choi Yuen Road",
    districtCode: "N",
    flat: "704",
    floor: "7",
    block: "彩麗樓",
    building: "",
    estate: "彩園邨",
    street: "彩園路 2 號",
  },
  {
    id: "address-tp",
    labelZh: "大埔區・安慈路",
    labelEn: "Tai Po · On Chee Road",
    districtCode: "TP",
    flat: "8",
    floor: "12",
    block: "A",
    building: "大埔中心第 5 座",
    estate: "大埔中心",
    street: "安慈路 2 號",
  },
  {
    id: "address-sk",
    labelZh: "西貢區・唐德街",
    labelEn: "Sai Kung · Tong Tak Street",
    districtCode: "SK",
    flat: "6",
    floor: "25",
    block: "",
    building: "將軍澳中心",
    estate: "",
    street: "唐德街 9 號",
  },
  {
    id: "address-st",
    labelZh: "沙田區・沙田正街",
    labelEn: "Sha Tin · Sha Tin Centre Street",
    districtCode: "ST",
    flat: "3",
    floor: "15",
    block: "B",
    building: "沙田中心",
    estate: "",
    street: "沙田正街 1 號",
  },
  {
    id: "address-kw",
    labelZh: "葵青區・青敬路",
    labelEn: "Kwai Tsing · Tsing King Road",
    districtCode: "KW",
    flat: "9",
    floor: "28",
    block: "",
    building: "青衣城",
    estate: "",
    street: "青敬路 33 號",
  },
  {
    id: "address-is",
    labelZh: "離島區・達東路",
    labelEn: "Islands · Tat Tung Road",
    districtCode: "IS",
    flat: "2",
    floor: "12",
    block: "",
    building: "東堤灣畔第 2 座",
    estate: "東堤灣畔",
    street: "達東路 20 號",
  },
];

export type RegistrationTemplate = TemplateBase & {
  nameEn: string;
  nameZh: string;
  /** 聲明身份證上沒有中文姓名。 */
  noChineseName: boolean;
  /** 格式同登記頁：A123456(7)。三組都通過身份證檢查碼規則。 */
  hkid: string;
  sex: "male" | "female";
  birthDate: string;
  phone: string;
  email: string;
  password: string;
  address: AddressFields;
};

/**
 * 三套完整登記資料，見 TL-05。
 * A123456(7) 是系統的測試號碼，須配男、2000-01-01，見 `emvs/server/src/auth/registration.ts`。
 */
export const REGISTRATION_TEMPLATES: readonly RegistrationTemplate[] = [
  {
    id: "registration-chinese",
    labelZh: "有中文姓名",
    labelEn: "With a Chinese name",
    nameEn: "CHAN Tai Man",
    nameZh: "陳大文",
    noChineseName: false,
    hkid: "A123456(7)",
    sex: "male",
    birthDate: "2000-01-01",
    phone: "91234567",
    email: "chan.taiman@example.com",
    password: "Password1!",
    address: {
      districtCode: "WC",
      flat: "8",
      floor: "23",
      block: "B",
      building: "伊利莎伯大廈",
      estate: "",
      street: "軒尼詩道 250 號",
    },
  },
  {
    id: "registration-no-chinese",
    labelZh: "聲明身份證上沒有中文姓名",
    labelEn: "Declare no Chinese name on the identity card",
    nameEn: "LEE Wing Yan",
    nameZh: "",
    noChineseName: true,
    hkid: "B234567(1)",
    sex: "female",
    birthDate: "1985-11-02",
    phone: "62345678",
    email: "lee.wingyan@example.com",
    password: "Password1!",
    address: {
      districtCode: "E",
      flat: "5",
      floor: "12",
      block: "",
      building: "太古城高山台",
      estate: "太古城",
      street: "太古城道 18 號",
    },
  },
  {
    id: "registration-building-only",
    labelZh: "住址只填大廈名",
    labelEn: "Address with the building name only",
    nameEn: "WONG Ka Ming",
    nameZh: "黃嘉明",
    noChineseName: false,
    hkid: "C345678(A)",
    sex: "male",
    birthDate: "1978-09-27",
    phone: "96781234",
    email: "wong.kaming@example.com",
    password: "Password1!",
    address: {
      districtCode: "ST",
      flat: "",
      floor: "",
      block: "",
      building: "沙田中心",
      estate: "",
      street: "",
    },
  },
];

export type NameTemplate = TemplateBase & {
  nameEn: string;
  nameZh: string;
  noteZh: string;
  noteEn: string;
};

/** 三個姓名變體，第三個是事後補上中文姓名。 */
export const NAME_TEMPLATES: readonly NameTemplate[] = [
  {
    id: "name-original",
    labelZh: "原名",
    labelEn: "Original name",
    nameEn: "CHAN Tai Man",
    nameZh: "陳大文",
    noteZh: "與登記時相同。",
    noteEn: "The same as at registration.",
  },
  {
    id: "name-changed",
    labelZh: "改名",
    labelEn: "Changed name",
    nameEn: "CHAN Tai Tung",
    nameZh: "陳大同",
    noteZh: "中文姓名和英文姓名一併改。",
    noteEn: "Changes the Chinese and English names together.",
  },
  {
    id: "name-add-chinese",
    labelZh: "事後補上中文姓名",
    labelEn: "Add a Chinese name afterwards",
    nameEn: "LEE Wing Yan",
    nameZh: "李詠欣",
    noteZh: "登記時只有英文姓名，現在補上中文姓名。",
    noteEn:
      "Only an English name at registration; the Chinese name is added now.",
  },
];

export type ManifestoTemplate = TemplateBase & {
  manifestoZh: string;
  manifestoEn: string;
};

/** 兩套中英政綱，各約二百多字。 */
export const CANDIDACY_TEMPLATES: readonly ManifestoTemplate[] = [
  {
    id: "candidacy-community",
    labelZh: "社區民生政綱",
    labelEn: "Community and livelihood manifesto",
    manifestoZh:
      "各位街坊，我是陳大文。我在這個社區住了二十年，最關心的是每天的出行、街市物價和長者的醫療。若各位支持我參選，我會先做三件事：一，督促運輸署在繁忙時段加密巴士班次，並在主要路口增設行人過路燈；二，要求房屋署加快檢查本區舊樓的消防設備與升降機，把維修時間表公開；三，與地區康健中心合作，為長者提供每月一次的免費健康諮詢和陪診安排。我亦會每兩個月辦一次街頭諮詢，把居民意見整理成書面跟進，並在網上公布進度。我不會開空頭支票，只會做得到、看得見的事。請把您的一票給我，讓我代您在議會裡把這些事跟進到底。",
    manifestoEn:
      "Neighbours, my name is CHAN Tai Man. I have lived in this district for twenty years, and what matters most to me is getting around, the price of food, and healthcare for older residents. If you support me, I will do three things first. I will press the Transport Department to add buses at peak hours and to install pedestrian lights at the busiest junctions. I will ask the Housing Department to inspect fire equipment and lifts in older buildings faster, and to publish the repair schedule. I will work with the district health centre to offer free monthly health consultations and escort services for older people. I will also hold a street consultation every two months, write down what residents tell me, and publish progress online. I will not make promises I cannot keep. I will do what can be done and what can be seen. Please give me your vote so that I can follow these matters through in the council.",
  },
  {
    id: "candidacy-youth",
    labelZh: "青年與小商戶政綱",
    labelEn: "Young people and small businesses manifesto",
    manifestoZh:
      "我是李詠欣，在本區長大，現職社區規劃師。我參選，是因為看見很多青年畢業後找不到穩定的工作，小店亦在租金壓力下相繼結業。我主張三項工作：第一，與職業訓練局合辦夜間課程，讓在職青年免費學人工智能、數據整理和項目管理；第二，要求政府在公共屋邨和街市騰出空置舖位，以較低租金租給本地小商戶和青年創業者，租約條款公開；第三，把區內閒置的球場和社區中心延長開放時間，並提供功課輔導和情緒支援。我會每季發表工作報告，列出做了什麼、未做到什麼、為什麼。政治不是口號，是每天把小事做好。請支持我，讓本區的年輕人和小店有一條走得通的路。",
    manifestoEn:
      "My name is LEE Wing Yan. I grew up in this district and I work as a community planner. I am standing because many young people cannot find steady work after graduation, and small shops are closing under rent pressure. I propose three things. First, I will run evening courses with the Vocational Training Council so that working young people can study artificial intelligence, data handling and project management free of charge. Second, I will ask the Government to release vacant stalls in public estates and markets at a lower rent for local small businesses and young entrepreneurs, with the terms published. Third, I will extend the opening hours of unused sports grounds and community centres, and provide homework support and emotional support there. I will publish a report every quarter: what I did, what I did not do, and why. Politics is not a slogan; it is doing small things well every day. Please support me so that young people and small shops here have a road they can take.",
  },
];

export type ContactTemplate = TemplateBase & {
  phone: string;
  email: string;
};

/** 參選申請的聯絡資料；這一頁目前沒有這兩個欄位。 */
export const CANDIDACY_CONTACT: ContactTemplate = {
  id: "candidacy-contact",
  labelZh: "競選辦事處聯絡資料",
  labelEn: "Campaign office contact",
  phone: "91234567",
  email: "chan.taiman@example.com",
};

export type ProfileTemplate = TemplateBase & {
  phone: string;
  email: string;
  password: string;
  address: AddressFields;
};

/** 智方便首次填寫個人資料用的一套完整資料。 */
export const PROFILE_TEMPLATE: ProfileTemplate = {
  id: "profile-full",
  labelZh: "完整個人資料",
  labelEn: "Complete profile",
  phone: "60123456",
  email: "iam.profile@example.com",
  password: "Password1!",
  address: {
    districtCode: "E",
    flat: "5",
    floor: "12",
    block: "",
    building: "太古城高山台",
    estate: "太古城",
    street: "太古城道 18 號",
  },
};
