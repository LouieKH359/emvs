import { Router } from "express";
import type { ApiErrorBody, AdminGroupInput, AdminUserCorrection } from "@emvs/shared";
import { z } from "zod";
import {
  correctUser,
  createAdmin,
  listAdmins,
  listUsers,
  readUser,
  resetAdminPassword,
  setGroup,
} from "../services/adminAccounts.js";

export const adminAccountsRouter = Router();

const notAdmin: ApiErrorBody = {
  code: "admin_only",
  messageZh: "只有系統管理員可以這樣做。",
  messageEn: "Only a system administrator can do that.",
};

/** 用戶與管理員帳戶都只由系統管理員處理，見 FR-54、FR-28。 */
adminAccountsRouter.use(["/admin/users", "/admin/admins"], (request, response, next) => {
  if (!request.session.adminId) {
    response.status(403).json(notAdmin);
    return;
  }
  next();
});

const addressBody = z.object({
  flat: z.string().max(40).nullable().default(null),
  floor: z.string().max(40).nullable().default(null),
  block: z.string().max(40).nullable().default(null),
  building: z.string().max(120).nullable().default(null),
  estate: z.string().max(120).nullable().default(null),
  street: z.string().max(160).nullable().default(null),
});

const correctionBody = z.object({
  confirm: z.literal(true),
  nameZh: z.string().max(100).default(""),
  nameEn: z.string().max(150),
  noChineseName: z.boolean(),
  sex: z.enum(["male", "female"]),
  birthDate: z.string().max(10),
  phone: z.string().max(32),
  email: z.string().max(200),
  districtCode: z.string().max(8),
  constituencyCode: z.string().max(8),
  address: addressBody,
});

const groupBody = z.object({
  confirm: z.literal(true),
  role: z.enum([
    "general",
    "reviewer",
    "district_councilor",
    "government_official",
    "legislative_council",
    "chief_executive",
  ]),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().default(null),
  titleZh: z.string().max(120).nullable().default(null),
  titleEn: z.string().max(120).nullable().default(null),
  districtCode: z.string().max(8).nullable().default(null),
  expiresAt: z.string().max(10).nullable().default(null),
});

adminAccountsRouter.get("/admin/users", async (request, response) => {
  const query = typeof request.query.q === "string" ? request.query.q : "";
  response.json({ items: await listUsers(query) });
});

adminAccountsRouter.get("/admin/users/:id", async (request, response) => {
  const result = await readUser(request.params.id);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminAccountsRouter.put("/admin/users/:id", async (request, response) => {
  const parsed = correctionBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "user_invalid",
      messageZh: "送來的資料不完整，或沒有確認。",
      messageEn: "The details are incomplete, or were not confirmed.",
    } satisfies ApiErrorBody);
    return;
  }
  const result = await correctUser(
    request.params.id,
    parsed.data as AdminUserCorrection,
    Number(request.session.adminId),
  );
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminAccountsRouter.post("/admin/users/:id/group", async (request, response) => {
  const parsed = groupBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "group_invalid",
      messageZh: "送來的組別資料不完整，或沒有確認。",
      messageEn: "The group details are incomplete, or were not confirmed.",
    } satisfies ApiErrorBody);
    return;
  }
  const result = await setGroup(
    request.params.id,
    parsed.data as AdminGroupInput,
    Number(request.session.adminId),
  );
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminAccountsRouter.get("/admin/admins", async (_request, response) => {
  response.json({ items: await listAdmins() });
});

const createAdminBody = z.object({
  confirm: z.literal(true),
  accountName: z.string().max(80),
  password: z.string().max(200),
});

adminAccountsRouter.post("/admin/admins", async (request, response) => {
  const parsed = createAdminBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "admin_invalid",
      messageZh: "送來的管理員資料不完整，或沒有確認。",
      messageEn: "The administrator details are incomplete, or were not confirmed.",
    } satisfies ApiErrorBody);
    return;
  }
  const result = await createAdmin(
    { accountName: parsed.data.accountName, password: parsed.data.password },
    Number(request.session.adminId),
  );
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.status(201).json({ items: result.value });
});

const passwordBody = z.object({
  confirm: z.literal(true),
  password: z.string().max(200),
});

adminAccountsRouter.post("/admin/admins/:id/password", async (request, response) => {
  const parsed = passwordBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "admin_invalid",
      messageZh: "送來的密碼不完整，或沒有確認。",
      messageEn: "The password is incomplete, or was not confirmed.",
    } satisfies ApiErrorBody);
    return;
  }
  const result = await resetAdminPassword(
    request.params.id,
    parsed.data.password,
    Number(request.session.adminId),
  );
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json({ items: result.value });
});
