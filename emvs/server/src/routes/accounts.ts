import { Router } from "express";
import type { RowDataPacket } from "mysql2/promise";
import { z } from "zod";
import type { AccountGroup, AccountGroupKey, ApiErrorBody } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { acceptCode, issueCode, registerAccount } from "../auth/registration.js";

export const accountRouter = Router();

/** 沒有功能組別的一般帳戶按「一般帳戶」顯示；到期未處理的顯示為暫停，見 FR-71。 */
function groupOf(row: RowDataPacket): AccountGroup {
  if (!row.role_key) {
    return { key: "general", level: null, titleZh: null, titleEn: null, paused: false };
  }
  const expiresAt = row.expires_at ? new Date(row.expires_at as string | Date).getTime() : null;
  return {
    key: row.role_key as AccountGroupKey,
    level: row.level === null || row.level === undefined ? null : Number(row.level),
    titleZh: (row.title_zh as string | null) ?? null,
    titleEn: (row.title_en as string | null) ?? null,
    paused: expiresAt !== null && expiresAt <= Date.now(),
  };
}

const channelBody = z.object({
  channel: z.enum(["phone", "email"]),
  target: z.string().min(1),
});

const checkBody = channelBody.extend({ code: z.string().min(1) });

const registrationBody = z.object({
  nameZh: z.string().default(""),
  nameEn: z.string().default(""),
  noChineseName: z.boolean().default(false),
  hkid: z.string().default(""),
  sex: z.enum(["male", "female"]),
  birthDate: z.string().default(""),
  phone: z.string().default(""),
  email: z.string().default(""),
  phonePass: z.string().default(""),
  emailPass: z.string().default(""),
  districtCode: z.string().default(""),
  flat: z.string().default(""),
  floor: z.string().default(""),
  block: z.string().default(""),
  building: z.string().default(""),
  estate: z.string().default(""),
  street: z.string().default(""),
  password: z.string().default(""),
  passwordConfirm: z.string().default(""),
});

accountRouter.get("/session", async (request, response) => {
  const adminId = request.session.adminId;
  if (adminId) {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT id, account_name FROM administrators WHERE id = ?",
      [adminId],
    );
    const row = rows[0];
    response.json({
      account: row
        ? {
            id: String(row.id),
            nameZh: null,
            nameEn: row.account_name,
            kind: "admin",
            group: { key: "admin", level: null, titleZh: null, titleEn: null, paused: false },
          }
        : null,
    });
    return;
  }
  const accountId = request.session.accountId;
  if (!accountId) {
    response.json({ account: null });
    return;
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.id, a.name_zh, a.name_en,
            r.role_key, r.level, r.title_zh, r.title_en, r.expires_at
       FROM accounts a
       LEFT JOIN account_roles r ON r.account_id = a.id
      WHERE a.id = ?`,
    [accountId],
  );
  const row = rows[0];
  response.json({
    account: row
      ? {
          id: String(row.id),
          nameZh: row.name_zh,
          nameEn: row.name_en,
          kind: "general",
          group: groupOf(row),
        }
      : null,
  });
});

accountRouter.post("/session/end", (request, response) => {
  request.session.destroy(() => {
    response.clearCookie("emvs.sid");
    response.json({ ended: true });
  });
});

accountRouter.post("/verification-codes", async (request, response) => {
  const parsed = channelBody.safeParse(request.body);
  if (!parsed.success) {
    const body: ApiErrorBody = { code: "invalid_request", messageZh: "請填寫聯絡資料。", messageEn: "Enter the contact detail." };
    response.status(400).json(body);
    return;
  }
  const issued = await issueCode(parsed.data.channel, parsed.data.target);
  if (typeof issued !== "string") {
    response.status(400).json(issued);
    return;
  }
  response.json({ code: issued });
});

accountRouter.post("/verification-codes/check", async (request, response) => {
  const parsed = checkBody.safeParse(request.body);
  if (!parsed.success) {
    const body: ApiErrorBody = { code: "code_invalid", messageZh: "驗證碼不正確或已失效。", messageEn: "The code is incorrect or has expired." };
    response.status(400).json(body);
    return;
  }
  const token = await acceptCode(parsed.data.channel, parsed.data.target, parsed.data.code);
  if (typeof token !== "string") {
    response.status(400).json(token);
    return;
  }
  response.json({ token });
});

accountRouter.post("/registrations", async (request, response) => {
  const parsed = registrationBody.safeParse(request.body);
  if (!parsed.success) {
    const body: ApiErrorBody = { code: "invalid_request", messageZh: "請填寫註冊資料。", messageEn: "Enter the registration details." };
    response.status(400).json(body);
    return;
  }
  const created = await registerAccount(parsed.data);
  if ("code" in created && "messageZh" in created) {
    response.status(400).json(created);
    return;
  }
  request.session.accountId = created.id;
  response.status(201).json({ id: String(created.id), nameZh: created.nameZh, nameEn: created.nameEn });
});
