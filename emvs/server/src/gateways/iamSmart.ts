export type IamPerson = {
  id: string;
  nameZh: string | null;
  nameEn: string;
  sex: "male" | "female";
  birthDate: string;
  hkid: string;
  phone: string;
  email: string;
  districtCode: string;
  flat: string;
  floor: string;
  block: string;
  building: string;
  estate: string;
  street: string;
};

export const IAM_PEOPLE: IamPerson[] = [
  {
    id: "chan",
    nameZh: "陳大文",
    nameEn: "CHAN Tai Man",
    sex: "male",
    birthDate: "2000-01-01",
    hkid: "A123456(7)",
    phone: "61234567",
    email: "chan.taiman@example.test",
    districtCode: "WC",
    flat: "5A",
    floor: "12",
    block: "A",
    building: "示例大廈",
    estate: "",
    street: "示例街 1 號",
  },
  {
    id: "lee",
    nameZh: "李小玲",
    nameEn: "LEE Siu Ling",
    sex: "female",
    birthDate: "1975-06-15",
    hkid: "B234567(1)",
    phone: "62345678",
    email: "lee.siu.ling@example.test",
    districtCode: "CW",
    flat: "8B",
    floor: "3",
    block: "B",
    building: "示例大廈",
    estate: "",
    street: "示例街 2 號",
  },
  {
    id: "cheung",
    nameZh: "張俊傑",
    nameEn: "CHEUNG Chun Kit",
    sex: "male",
    birthDate: "1988-11-02",
    hkid: "C345678(A)",
    phone: "63456789",
    email: "cheung.chun.kit@example.test",
    districtCode: "KT",
    flat: "12",
    floor: "20",
    block: "C",
    building: "示例大廈",
    estate: "",
    street: "示例街 3 號",
  },
  {
    id: "smith",
    nameZh: null,
    nameEn: "John Smith",
    sex: "male",
    birthDate: "1990-04-18",
    hkid: "D456789(8)",
    phone: "64567890",
    email: "john.smith@example.test",
    districtCode: "YTM",
    flat: "3",
    floor: "8",
    block: "D",
    building: "示例大廈",
    estate: "",
    street: "示例街 4 號",
  },
  {
    id: "wong",
    nameZh: "黃小童",
    nameEn: "WONG Siu Tung",
    sex: "female",
    birthDate: "2012-09-01",
    hkid: "E567890(4)",
    phone: "65678901",
    email: "wong.siu.tung@example.test",
    districtCode: "ST",
    flat: "7",
    floor: "15",
    block: "E",
    building: "示例大廈",
    estate: "",
    street: "示例街 5 號",
  },
  {
    id: "lam",
    nameZh: "林可兒",
    nameEn: "LAM Ho Yee",
    sex: "female",
    birthDate: "2007-02-14",
    hkid: "K123456(0)",
    phone: "66789012",
    email: "lam.ho.yee@example.test",
    districtCode: "IS",
    flat: "2",
    floor: "1",
    block: "F",
    building: "示例大廈",
    estate: "",
    street: "示例街 6 號",
  },
];

export function iamPerson(id: string): IamPerson | undefined {
  return IAM_PEOPLE.find((person) => person.id === id);
}
