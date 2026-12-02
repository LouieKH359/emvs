import { Router } from "express";
import { z } from "zod";
import type { ApiErrorBody } from "@emvs/shared";
import { confirmCheck, loadCheck, publishCheck } from "../auth/registrationCheck.js";

export const registrationCheckRouter = Router();

const signInRequired: ApiErrorBody = {
  code: "sign_in_required",
  messageZh: "請先登入。",
  messageEn: "Sign in first.",
};

const adminRequired: ApiErrorBody = {
  code: "admin_required",
  messageZh: "請以系統管理員登入。",
  messageEn: "Sign in as a system administrator.",
};

registrationCheckRouter.get("/registration-check", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signInRequired);
    return;
  }
  const body = await loadCheck(accountId);
  if (!body) {
    response.status(401).json(signInRequired);
    return;
  }
  response.json(body);
});

registrationCheckRouter.post("/registration-check/confirmations", async (request, response) => {
  const accountId = request.session.accountId;
  const parsed = z.object({
    phone: z.string(),
    email: z.string(),
    phonePass: z.string().default(""),
    emailPass: z.string().default(""),
  }).safeParse(request.body);
  if (!accountId || !parsed.success) {
    response.status(401).json(signInRequired);
    return;
  }
  const result = await confirmCheck(accountId, parsed.data);
  if ("code" in result) {
    response.status(400).json(result);
    return;
  }
  response.json(result);
});

registrationCheckRouter.post("/registration-checks", async (request, response) => {
  if (!request.session.adminId) {
    response.status(401).json(adminRequired);
    return;
  }
  const parsed = z.object({ closesAt: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ code: "deadline_invalid", messageZh: "請填寫確認截止時間。", messageEn: "Enter a confirmation deadline." });
    return;
  }
  const result = await publishCheck(new Date(parsed.data.closesAt));
  if ("code" in result) {
    response.status(400).json(result);
    return;
  }
  response.status(201).json(result);
});
