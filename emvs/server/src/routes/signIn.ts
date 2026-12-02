import { Router } from "express";
import { z } from "zod";
import type { ApiErrorBody } from "@emvs/shared";
import {
  beginReset,
  channelsOf,
  confirmPendingCode,
  finishReset,
  lockStateOf,
  sendPendingCode,
  signInAdmin,
  signInVoter,
  trustBrowser,
} from "../auth/signIn.js";
import { pool } from "../db/pool.js";
import type { RowDataPacket } from "mysql2/promise";

export const signInRouter = Router();

const DEVICE = "emvs.device";

function deviceToken(header: string | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === DEVICE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function rememberDevice(response: import("express").Response, token: string): void {
  response.cookie(DEVICE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 1000 * 60 * 60 * 24 * 365,
  });
}

function invalid(): ApiErrorBody {
  return { code: "invalid_request", messageZh: "請填寫登入資料。", messageEn: "Enter the sign-in details." };
}

signInRouter.post("/password-sessions", async (request, response) => {
  const parsed = z.object({ hkid: z.string(), password: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const result = await signInVoter(parsed.data.hkid, parsed.data.password, deviceToken(request.headers.cookie));
  if ("code" in result) {
    response.status(result.code === "password_locked" ? 403 : 400).json(result);
    return;
  }
  if (result.status === "verify") {
    request.session.pendingAccountId = result.accountId;
    request.session.accountId = undefined;
    response.json({ status: "verify", channels: result.channels });
    return;
  }
  request.session.accountId = result.accountId;
  request.session.pendingAccountId = undefined;
  request.session.adminId = undefined;
  response.json({ status: "signed_in" });
});

signInRouter.post("/password-sessions/lock", async (request, response) => {
  const parsed = z.object({ hkid: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  response.json(await lockStateOf(parsed.data.hkid));
});

signInRouter.post("/password-sessions/codes", async (request, response) => {
  const accountId = request.session.pendingAccountId ?? request.session.resetAccountId;
  const parsed = z.object({ channel: z.enum(["phone", "email"]) }).safeParse(request.body);
  if (!accountId || !parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const issued = await sendPendingCode(accountId, parsed.data.channel);
  if (typeof issued !== "string") {
    response.status(400).json(issued);
    return;
  }
  response.json({ code: issued });
});

signInRouter.post("/password-sessions/verify", async (request, response) => {
  const accountId = request.session.pendingAccountId;
  const parsed = z.object({ channel: z.enum(["phone", "email"]), code: z.string() }).safeParse(request.body);
  if (!accountId || !parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const confirmed = await confirmPendingCode(accountId, parsed.data.channel, parsed.data.code);
  if (confirmed !== true) {
    response.status(400).json(confirmed);
    return;
  }
  request.session.accountId = accountId;
  request.session.pendingAccountId = undefined;
  rememberDevice(response, await trustBrowser(accountId));
  response.json({ status: "signed_in" });
});

signInRouter.post("/admin-sessions", async (request, response) => {
  const parsed = z.object({ accountName: z.string(), password: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const result = await signInAdmin(parsed.data.accountName, parsed.data.password);
  if ("code" in result) {
    response.status(result.code === "password_locked" ? 403 : 400).json(result);
    return;
  }
  request.session.adminId = result.adminId;
  request.session.accountId = undefined;
  request.session.pendingAccountId = undefined;
  response.json({ status: "signed_in" });
});

signInRouter.post("/password-resets", async (request, response) => {
  const parsed = z.object({ hkid: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const result = await beginReset(parsed.data.hkid);
  if ("code" in result) {
    response.status(400).json(result);
    return;
  }
  request.session.resetAccountId = result.accountId;
  response.json({ channels: result.channels });
});

signInRouter.post("/password-resets/verify", async (request, response) => {
  const accountId = request.session.resetAccountId;
  const parsed = z.object({ channel: z.enum(["phone", "email"]), code: z.string() }).safeParse(request.body);
  if (!accountId || !parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const confirmed = await confirmPendingCode(accountId, parsed.data.channel, parsed.data.code);
  if (confirmed !== true) {
    response.status(400).json(confirmed);
    return;
  }
  response.json({ verified: true });
});

signInRouter.post("/password-resets/complete", async (request, response) => {
  const accountId = request.session.resetAccountId;
  const parsed = z.object({ password: z.string(), passwordConfirm: z.string() }).safeParse(request.body);
  if (!accountId || !parsed.success) {
    response.status(400).json(invalid());
    return;
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT token FROM verification_passes
     WHERE expires_at > UTC_TIMESTAMP()
       AND target IN (
         SELECT phone FROM accounts WHERE id = ?
         UNION
         SELECT email FROM accounts WHERE id = ?
       )
     LIMIT 1`,
    [accountId, accountId],
  );
  if (rows.length === 0) {
    const body: ApiErrorBody = {
      code: "verification_required",
      messageZh: "請先完成驗證。",
      messageEn: "Verify the code first.",
    };
    response.status(400).json(body);
    return;
  }
  const invalidPassword = await finishReset(accountId, parsed.data.password, parsed.data.passwordConfirm);
  if (invalidPassword) {
    response.status(400).json(invalidPassword);
    return;
  }
  request.session.resetAccountId = undefined;
  response.json({ reset: true });
});

signInRouter.get("/password-sessions/pending", async (request, response) => {
  const accountId = request.session.pendingAccountId;
  if (!accountId) {
    response.json({ channels: [] });
    return;
  }
  const [rows] = await pool.query<RowDataPacket[]>("SELECT phone, email FROM accounts WHERE id = ?", [accountId]);
  response.json({ channels: rows[0] ? channelsOf({ phone: String(rows[0].phone ?? ""), email: String(rows[0].email ?? "") }) : [] });
});
