import { Router } from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../db/pool.js";
import { countReviews, decideReview, listReviews, readReview, reviewerLevel } from "../services/reviews.js";

export const reviewRouter = Router();

const signInRequired: ApiErrorBody = {
  code: "sign_in_required",
  messageZh: "請先登入。",
  messageEn: "Sign in first.",
};

const noLevel: ApiErrorBody = {
  code: "review_not_allowed",
  messageZh: "你沒有審核權限。",
  messageEn: "You do not have review rights.",
};

const decisionBody = z.object({
  confirm: z.literal(true),
  action: z.enum(["approved", "returned", "rejected"]),
  reasons: z.array(z.string()).max(10).default([]),
  note: z.string().max(600).default(""),
  constituencyCode: z.string().max(8).default(""),
});

reviewRouter.get("/reviews", async (request, response) => {
  const level = await reviewerLevel(request.session);
  if (level < 1) {
    response.status(request.session.accountId || request.session.adminId ? 403 : 401).json(
      request.session.accountId || request.session.adminId ? noLevel : signInRequired,
    );
    return;
  }
  response.json({ level, items: await listReviews(level) });
});

reviewRouter.get("/reviews/summary", async (request, response) => {
  const level = await reviewerLevel(request.session);
  if (level < 1) {
    response.json({ level: 0, counts: { name: 0, address: 0, candidacy: 0 } });
    return;
  }
  response.json({ level, counts: await countReviews(level) });
});

reviewRouter.get("/reviews/:kind/:id", async (request, response) => {
  const level = await reviewerLevel(request.session);
  if (level < 1) {
    response.status(request.session.accountId || request.session.adminId ? 403 : 401).json(
      request.session.accountId || request.session.adminId ? noLevel : signInRequired,
    );
    return;
  }
  const detail = await readReview(request.params.kind, request.params.id, level);
  if (!detail) {
    const body: ApiErrorBody = {
      code: "not_found",
      messageZh: "找不到這份申請，或你沒有處理它的權限。",
      messageEn: "This application was not found, or you cannot handle it.",
    };
    response.status(404).json(body);
    return;
  }
  response.json(detail);
});

reviewRouter.post("/reviews/:kind/:id", async (request, response) => {
  const level = await reviewerLevel(request.session);
  if (level < 1) {
    response.status(request.session.accountId || request.session.adminId ? 403 : 401).json(
      request.session.accountId || request.session.adminId ? noLevel : signInRequired,
    );
    return;
  }
  const parsed = decisionBody.safeParse(request.body);
  if (!parsed.success) {
    const body: ApiErrorBody = {
      code: "confirmation_required",
      messageZh: "請再次確認這個處理結果。",
      messageEn: "Confirm the decision once more.",
    };
    response.status(400).json(body);
    return;
  }
  const outcome = await decideReview(
    request.params.kind,
    request.params.id,
    {
      action: parsed.data.action,
      reasons: parsed.data.reasons,
      note: parsed.data.note,
      constituencyCode: parsed.data.constituencyCode,
    },
    request.session,
    level,
  );
  if (!outcome.ok) {
    response.status(outcome.status).json(outcome.body);
    return;
  }
  response.json({ done: true });
});

/** 證明文件只給有權限處理那份申請的人看，見 FR-64、FR-65。 */
const proofDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/proofs");

reviewRouter.get("/reviews/proofs/:id", async (request, response) => {
  const level = await reviewerLevel(request.session);
  if (level < 1) {
    response.status(403).json(noLevel);
    return;
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT owner_kind, owner_id, stored_name, media_type, original_name
       FROM proof_files WHERE id = ?`,
    [request.params.id],
  );
  const row = rows[0];
  if (!row) {
    response.status(404).json({ code: "not_found", messageZh: "找不到這個檔案。", messageEn: "This file was not found." } satisfies ApiErrorBody);
    return;
  }
  const ownerLevel = row.owner_kind === "name" || row.owner_kind === "address" ? 1 : 3;
  if (level < ownerLevel) {
    response.status(403).json(noLevel);
    return;
  }
  const file = path.join(proofDirectory, path.basename(String(row.stored_name)));
  response.type(String(row.media_type));
  response.setHeader(
    "Content-Disposition",
    `inline; filename*=UTF-8''${encodeURIComponent(String(row.original_name))}`,
  );
  response.send(await readFile(file));
});
