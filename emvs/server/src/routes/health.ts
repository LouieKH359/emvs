import { Router } from "express";
import type { ApiErrorBody, HealthResponse } from "@emvs/shared";
import { pool } from "../db/pool.js";

export const healthRouter = Router();

const databaseUnavailable: ApiErrorBody = {
  code: "database_unavailable",
  messageZh: "暫時未能連接資料庫。",
  messageEn: "The database is not available right now.",
};

healthRouter.get("/health", async (_request, response) => {
  try {
    await pool.query("SELECT 1");
    const body: HealthResponse = { status: "ok", database: "ok" };
    response.json(body);
  } catch {
    response.status(503).json(databaseUnavailable);
  }
});
