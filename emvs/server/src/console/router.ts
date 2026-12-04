import { Router, type Request, type Response } from "express";
import type { RowDataPacket } from "mysql2";
import type {
  ApiErrorBody,
  ConsolePollDisplayResult,
  ConsolePollResetResult,
  ConsolePresetResult,
  ConsoleStatus,
  ConsoleVotesClearedResult,
  ConsoleWriteResult,
} from "@emvs/shared";
import { z } from "zod";
import { maintenancePool, pool } from "../db/pool.js";
import { ensureOpenCheck } from "../auth/registrationCheck.js";
import { loadHomeMaterials } from "../services/publicContent.js";
import { requireAdmin } from "./guard.js";
import {
  clearBallot,
  clearBinding,
  readConsoleState,
  setAddress,
  setRegistration,
  setRole,
  type WriteFailure,
} from "./state.js";
import { ROLE_SEEDS, ensureSeedRole, standInAccount } from "./seeds.js";
import { clearVotes, resetGlobal, resetPoll } from "./reset.js";
import { listPresets, writePreset } from "./presets.js";
import { publishResults, setDisplay } from "./results.js";
import { writeDemoContent } from "./demoContent.js";

export const consoleRouter = Router();

consoleRouter.get("/status", async (_request, response) => {
  try {
    await pool.query("SELECT 1");
    const body: ConsoleStatus = { connected: true };
    response.json(body);
  } catch {
    const body: ConsoleStatus = { connected: false };
    response.status(503).json(body);
  }
});

const confirmBody = z.object({ confirm: z.literal(true) });

const needsConfirm: ApiErrorBody = {
  code: "confirmation_required",
  messageZh: "請再確認一次。",
  messageEn: "Confirm once more.",
};

consoleRouter.post("/home-materials", async (request, response) => {
  if ((await beginAdminWrite(request, response)) === null) return;
  await loadHomeMaterials(maintenancePool);
  response.json({ loaded: true });
});

consoleRouter.post("/registration-check", async (request, response) => {
  if ((await beginAdminWrite(request, response)) === null) return;
  response.json(await ensureOpenCheck());
});

const demoContentBody = z.object({
  confirm: z.literal(true),
  kind: z.enum(["notices", "updates"]),
});

consoleRouter.post("/demo-content", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  const parsed = demoContentBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  response.json(await writeDemoContent(parsed.data.kind));
});

const signInRequired: ApiErrorBody = {
  code: "sign_in_required",
  messageZh: "請先登入。",
  messageEn: "Sign in first.",
};

const invalidStateInput: ApiErrorBody = {
  code: "invalid_request",
  messageZh: "請填寫所需資料。",
  messageEn: "Enter the required details.",
};

/** 分區一的寫入端點共用：先看會話，再看 confirm。回傳 null 表示已經回應過。 */
function beginWrite(request: Request, response: Response): number | null {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signInRequired);
    return null;
  }
  if (!confirmBody.safeParse(request.body).success) {
    response.status(400).json(needsConfirm);
    return null;
  }
  return accountId;
}

function sendWriteFailure(response: Response, failure: WriteFailure | null): void {
  if (failure) response.status(failure.status).json(failure.body);
}

consoleRouter.get("/state", async (request, response) => {
  response.json(await readConsoleState(request.session.accountId, request.session.adminId));
});

consoleRouter.get("/users", async (request, response) => {
  if (!request.session.accountId && !requireAdmin(request)) {
    response.status(401).json({
      code: "sign_in_required",
      messageZh: "請先登入。",
      messageEn: "Sign in first.",
    } satisfies ApiErrorBody);
    return;
  }
  const q = String(request.query.q ?? "").trim();
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.id, a.name_zh, a.name_en, a.hkid, a.district_code,
            r.role_key, r.level, r.title_zh, r.title_en, r.expires_at
       FROM accounts a
       LEFT JOIN account_roles r ON r.account_id = a.id
      WHERE ? = '' OR a.name_zh LIKE ? OR a.name_en LIKE ? OR a.hkid LIKE ?
      ORDER BY (r.role_key IS NOT NULL) DESC, a.name_zh, a.id
      LIMIT 400`,
    [q, pattern, pattern, pattern],
  );
  const [countRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM accounts");
  response.json({
    total: Number(countRows[0]?.total ?? 0),
    accounts: rows.map((row) => ({
      id: String(row.id),
      nameZh: String(row.name_zh ?? ""),
      nameEn: String(row.name_en ?? ""),
      hkid: String(row.hkid ?? ""),
      districtCode: row.district_code ? String(row.district_code) : null,
      role: row.role_key ? String(row.role_key) : null,
      level: row.level === null || row.level === undefined ? null : Number(row.level),
      titleZh: row.title_zh ? String(row.title_zh) : null,
      titleEn: row.title_en ? String(row.title_en) : null,
      expiresAt: row.expires_at ? new Date(row.expires_at as Date).toISOString() : null,
    })),
  });
});

const stateRegistrationBody = z.object({
  confirm: z.literal(true),
  status: z.enum(["confirmed", "pending", "new"]),
});

consoleRouter.post("/state/registration", async (request, response) => {
  const accountId = beginWrite(request, response);
  if (accountId === null) return;
  const parsed = stateRegistrationBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const failure = await setRegistration(accountId, parsed.data.status);
  if (failure) {
    sendWriteFailure(response, failure);
    return;
  }
  response.json({ ok: true } satisfies ConsoleWriteResult);
});

const stateAddressBody = z.object({
  confirm: z.literal(true),
  status: z.enum(["approved", "pending", "rejected"]),
});

consoleRouter.post("/state/address", async (request, response) => {
  const accountId = beginWrite(request, response);
  if (accountId === null) return;
  const parsed = stateAddressBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const failure = await setAddress(accountId, parsed.data.status);
  if (failure) {
    sendWriteFailure(response, failure);
    return;
  }
  response.json({ ok: true } satisfies ConsoleWriteResult);
});

const stateRoleBody = z.object({
  confirm: z.literal(true),
  role: z.enum([
    "none",
    "reviewer",
    "district_councilor",
    "government_official",
    "legislative_council",
    "chief_executive",
  ]),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  titleZh: z.string().max(60).optional(),
  titleEn: z.string().max(120).optional(),
  expiresAt: z.string().nullish(),
});

consoleRouter.post("/state/role", async (request, response) => {
  const accountId = beginWrite(request, response);
  if (accountId === null) return;
  const parsed = stateRoleBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const failure = await setRole(accountId, parsed.data);
  if (failure) {
    sendWriteFailure(response, failure);
    return;
  }
  response.json({ ok: true } satisfies ConsoleWriteResult);
});

const stateBindingBody = z.object({
  confirm: z.literal(true),
  bound: z.literal(false),
});

consoleRouter.post("/state/binding", async (request, response) => {
  const accountId = beginWrite(request, response);
  if (accountId === null) return;
  const parsed = stateBindingBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const failure = await clearBinding(accountId);
  if (failure) {
    sendWriteFailure(response, failure);
    return;
  }
  response.json({ ok: true } satisfies ConsoleWriteResult);
});

const stateBallotBody = z.object({
  confirm: z.literal(true),
  pollId: z.string().min(1),
  clear: z.literal(true),
});

consoleRouter.post("/state/ballot", async (request, response) => {
  const accountId = beginWrite(request, response);
  if (accountId === null) return;
  const parsed = stateBallotBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const failure = await clearBallot(accountId, parsed.data.pollId);
  if (failure) {
    sendWriteFailure(response, failure);
    return;
  }
  response.json({ ok: true } satisfies ConsoleWriteResult);
});

const adminOnly: ApiErrorBody = {
  code: "sign_in_required",
  messageZh: "先以任何身分登入，才可以使用操作台。",
  messageEn: "Sign in as any account before using the console.",
};

/**
 * 操作台是本機工具層：任何已登入的帳戶都可以改這台機器的示範資料，
 * 不必先切成系統管理員。記錄仍以系統管理員的身分寫入操作記錄。
 * 完全未登入時才拒絕，見 TL-02、TL-06。
 */
async function operatorId(request: Request): Promise<number | null> {
  if (requireAdmin(request)) return Number(request.session.adminId);
  if (!request.session.accountId) return null;
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM administrators ORDER BY id LIMIT 1",
  );
  return rows[0] ? Number(rows[0].id) : null;
}

async function beginAdminWrite(request: Request, response: Response): Promise<number | null> {
  const adminId = await operatorId(request);
  if (adminId === null) {
    response.status(403).json(adminOnly);
    return null;
  }
  if (!confirmBody.safeParse(request.body).success) {
    response.status(400).json(needsConfirm);
    return null;
  }
  return adminId;
}

const pollIdBody = z.object({ confirm: z.literal(true), pollId: z.string().min(1) });

consoleRouter.get("/presets", async (request, response) => {
  response.json(await listPresets((await operatorId(request)) !== null));
});

const presetBody = z.object({
  confirm: z.literal(true),
  category: z.enum(["chief_executive", "legislative_council", "district_council", "micro_poll"]),
  stage: z.enum([
    "not_started",
    "candidacy",
    "awaiting_confirm",
    "voting",
    "closed",
    "ended",
    "confirmed",
    "cancelled",
  ]),
  districtCode: z.string().max(8).nullish(),
});

consoleRouter.post("/presets", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  const parsed = presetBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const result = await writePreset(adminId, {
    confirm: true,
    category: parsed.data.category,
    stage: parsed.data.stage,
    districtCode: parsed.data.districtCode ?? null,
  });
  if ("status" in result) {
    sendWriteFailure(response, result);
    return;
  }
  response.json(result satisfies ConsolePresetResult);
});

consoleRouter.post("/reset/global", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  response.json(await resetGlobal(adminId));
});

consoleRouter.post("/reset/poll", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  const parsed = pollIdBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const failure = await resetPoll(adminId, parsed.data.pollId);
  if (failure) {
    sendWriteFailure(response, failure);
    return;
  }
  response.json({ ok: true, pollId: parsed.data.pollId } satisfies ConsolePollResetResult);
});

consoleRouter.post("/reset/votes", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  const parsed = pollIdBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const result = await clearVotes(adminId, parsed.data.pollId);
  if ("status" in result) {
    sendWriteFailure(response, result);
    return;
  }
  response.json(result satisfies ConsoleVotesClearedResult);
});

const publishBody = z.object({
  confirm: z.literal(true),
  pollId: z.string().min(1),
  publish: z.boolean(),
});

consoleRouter.post("/publish-results", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  const parsed = publishBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const result = await publishResults(adminId, parsed.data.pollId, parsed.data.publish);
  if ("status" in result) {
    sendWriteFailure(response, result);
    return;
  }
  response.json(result);
});

const displayBody = z.object({
  confirm: z.literal(true),
  pollId: z.string().min(1),
  display: z.enum(["count", "percent"]),
});

consoleRouter.post("/poll-display", async (request, response) => {
  const adminId = await beginAdminWrite(request, response);
  if (adminId === null) return;
  const parsed = displayBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalidStateInput);
    return;
  }
  const result = await setDisplay(adminId, parsed.data.pollId, parsed.data.display);
  if ("status" in result) {
    sendWriteFailure(response, result);
    return;
  }
  response.json(result satisfies ConsolePollDisplayResult);
});

const roleBody = z.object({
  role: z.enum([
    "general",
    "reviewer1",
    "reviewer2",
    "reviewer3",
    "district_councilor",
    "government_official",
    "legislative_council",
    "chief_executive",
    "admin",
    "signed_out",
  ]),
  confirm: z.literal(true),
});

consoleRouter.post("/sessions", async (request, response) => {
  const parsed = roleBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(needsConfirm);
    return;
  }
  const role = parsed.data.role;
  if (role === "signed_out") {
    request.session.accountId = undefined;
    request.session.adminId = undefined;
    response.json({ role });
    return;
  }
  if (role === "admin") {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM administrators ORDER BY id LIMIT 1",
    );
    if (rows.length === 0) {
      response.status(409).json({
        code: "no_administrator",
        messageZh: "資料庫裡還沒有管理員帳戶。",
        messageEn: "There is no administrator account yet.",
      } satisfies ApiErrorBody);
      return;
    }
    request.session.adminId = Number(rows[0].id);
    request.session.accountId = undefined;
    response.json({ role });
    return;
  }

  const seed = ROLE_SEEDS[role];
  const connection = await pool.getConnection();
  let accountId: number;
  try {
    accountId = await standInAccount(connection, seed);
    await ensureSeedRole(connection, accountId, seed);
    request.session.accountId = accountId;
    request.session.adminId = undefined;
    // 換身分之後頁面會立刻重新載入，先等會話存好，否則第一個請求可能讀不到新身分。
    await new Promise<void>((resolve, reject) => {
      request.session.save((error) => (error ? reject(error) : resolve()));
    });
  } finally {
    connection.release();
  }
  response.json({ role, accountId });
});
