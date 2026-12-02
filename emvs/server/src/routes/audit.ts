import { Router } from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { listRecords } from "../services/audit.js";

export const auditRouter = Router();

const adminOnly: ApiErrorBody = {
  code: "admin_only",
  messageZh: "只有系統管理員可以看這一頁。",
  messageEn: "Only the system administrator can open this page.",
};

auditRouter.get("/admin/records", async (request, response) => {
  if (!request.session.adminId) {
    response.status(403).json(adminOnly);
    return;
  }
  const page = Number(request.query.page ?? 0);
  response.json(await listRecords(Number.isFinite(page) ? page : 0));
});
