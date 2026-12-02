export const DISTRICTS = [
  { code: "CW", zh: "中西區", en: "Central and Western" },
  { code: "WC", zh: "灣仔區", en: "Wan Chai" },
  { code: "E", zh: "東區", en: "Eastern" },
  { code: "S", zh: "南區", en: "Southern" },
  { code: "YTM", zh: "油尖旺區", en: "Yau Tsim Mong" },
  { code: "SSP", zh: "深水埗區", en: "Sham Shui Po" },
  { code: "KC", zh: "九龍城區", en: "Kowloon City" },
  { code: "WTS", zh: "黃大仙區", en: "Wong Tai Sin" },
  { code: "KT", zh: "觀塘區", en: "Kwun Tong" },
  { code: "TW", zh: "荃灣區", en: "Tsuen Wan" },
  { code: "TM", zh: "屯門區", en: "Tuen Mun" },
  { code: "YL", zh: "元朗區", en: "Yuen Long" },
  { code: "N", zh: "北區", en: "North" },
  { code: "TP", zh: "大埔區", en: "Tai Po" },
  { code: "SK", zh: "西貢區", en: "Sai Kung" },
  { code: "ST", zh: "沙田區", en: "Sha Tin" },
  { code: "KW", zh: "葵青區", en: "Kwai Tsing" },
  { code: "IS", zh: "離島區", en: "Islands" },
] as const;

export type DistrictCode = (typeof DISTRICTS)[number]["code"];

export function districtByCode(code: string) {
  return DISTRICTS.find((district) => district.code === code) ?? null;
}

/**
 * FR-55：2023 年区议会地方选区的名称和代号，每个只属于一个区。
 * 审核人员通过住址时，只能从该账户所选的那个区里面指定一个。
 */
export const CONSTITUENCIES = [
  { code: "A1", districtCode: "CW", zh: "中区", en: "Central" },
  { code: "A2", districtCode: "CW", zh: "西区", en: "Western" },
  { code: "B1", districtCode: "WC", zh: "湾仔", en: "Wan Chai" },
  { code: "C1", districtCode: "E", zh: "太北", en: "Tai Pak" },
  { code: "C2", districtCode: "E", zh: "康湾", en: "Hong Wan" },
  { code: "C3", districtCode: "E", zh: "柴湾", en: "Chai Wan" },
  { code: "D1", districtCode: "S", zh: "南区东南", en: "South East" },
  { code: "D2", districtCode: "S", zh: "南区西北", en: "South West" },
  { code: "E1", districtCode: "YTM", zh: "油尖旺南", en: "Yau Tsim Mong South" },
  { code: "E2", districtCode: "YTM", zh: "油尖旺北", en: "Yau Tsim Mong North" },
  { code: "F1", districtCode: "SSP", zh: "深水埗西", en: "Sham Shui Po West" },
  { code: "F2", districtCode: "SSP", zh: "深水埗东", en: "Sham Shui Po East" },
  { code: "G1", districtCode: "KC", zh: "九龙城北", en: "Kowloon City North" },
  { code: "G2", districtCode: "KC", zh: "九龙城南", en: "Kowloon City South" },
  { code: "H1", districtCode: "WTS", zh: "黄大仙东", en: "Wong Tai Sin East" },
  { code: "H2", districtCode: "WTS", zh: "黄大仙西", en: "Wong Tai Sin West" },
  { code: "J1", districtCode: "KT", zh: "观塘东南", en: "Kwun Tong South East" },
  { code: "J2", districtCode: "KT", zh: "观塘中", en: "Kwun Tong Central" },
  { code: "J3", districtCode: "KT", zh: "观塘北", en: "Kwun Tong North" },
  { code: "J4", districtCode: "KT", zh: "观塘西", en: "Kwun Tong West" },
  { code: "K1", districtCode: "TW", zh: "荃湾西北", en: "Tsuen Wan North West" },
  { code: "K2", districtCode: "TW", zh: "荃湾东南", en: "Tsuen Wan South East" },
  { code: "L1", districtCode: "TM", zh: "屯门东", en: "Tuen Mun East" },
  { code: "L2", districtCode: "TM", zh: "屯门西", en: "Tuen Mun West" },
  { code: "L3", districtCode: "TM", zh: "屯门北", en: "Tuen Mun North" },
  { code: "M1", districtCode: "YL", zh: "元朗市中心", en: "Yuen Long Central" },
  { code: "M2", districtCode: "YL", zh: "元朗乡郊东", en: "Yuen Long Rural East" },
  { code: "M3", districtCode: "YL", zh: "天水围南及屏厦", en: "Tin Shui Wai South and Ping Ha" },
  { code: "M4", districtCode: "YL", zh: "天水围北", en: "Tin Shui Wai North" },
  { code: "N1", districtCode: "N", zh: "蝴蝶山", en: "Butterfly Hill" },
  { code: "N2", districtCode: "N", zh: "红花岭", en: "Robin's Nest" },
  { code: "P1", districtCode: "TP", zh: "大埔南", en: "Tai Po South" },
  { code: "P2", districtCode: "TP", zh: "大埔北", en: "Tai Po North" },
  { code: "Q1", districtCode: "SK", zh: "西贡及坑口", en: "Sai Kung and Hang Hau" },
  { code: "Q2", districtCode: "SK", zh: "将军澳南", en: "Tseung Kwan O South" },
  { code: "Q3", districtCode: "SK", zh: "将军澳北", en: "Tseung Kwan O North" },
  { code: "R1", districtCode: "ST", zh: "沙田西", en: "Sha Tin West" },
  { code: "R2", districtCode: "ST", zh: "沙田东", en: "Sha Tin East" },
  { code: "R3", districtCode: "ST", zh: "沙田南", en: "Sha Tin South" },
  { code: "R4", districtCode: "ST", zh: "沙田北", en: "Sha Tin North" },
  { code: "S1", districtCode: "KW", zh: "青衣", en: "Tsing Yi" },
  { code: "S2", districtCode: "KW", zh: "葵涌东", en: "Kwai Chung East" },
  { code: "S3", districtCode: "KW", zh: "葵涌西", en: "Kwai Chung West" },
  { code: "T1", districtCode: "IS", zh: "离岛", en: "Islands" },
] as const;

export type ConstituencyCode = (typeof CONSTITUENCIES)[number]["code"];

export function constituencyByCode(code: string) {
  return CONSTITUENCIES.find((item) => item.code === code) ?? null;
}

/** 只列出属于这个区的地方选区。 */
export function constituenciesOfDistrict(districtCode: string) {
  return CONSTITUENCIES.filter((item) => item.districtCode === districtCode);
}
