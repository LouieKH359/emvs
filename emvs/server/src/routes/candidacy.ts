import { Router } from "express";
import type { RequestHandler } from "express";
import multer from "multer";
import type { ApiErrorBody } from "@emvs/shared";
import {
  blockMessages,
  readCandidacy,
  submitCandidacy,
  withdrawCandidacy,
  type CandidacyPhoto,
} from "../services/candidacy.js";

export const candidacyRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

/** 照片是選填的 multipart 欄位；JSON 提交（沒有照片）照樣放行。 */
const receivePhoto: RequestHandler = (request, response, next) => {
  upload.single("photo")(request, response, (error: unknown) => {
    if (error) {
      response.status(400).json(blockMessages.candidacy_photo_invalid);
      return;
    }
    next();
  });
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const notSignedIn: ApiErrorBody = {
  code: "not_signed_in",
  messageZh: "請先登入。",
  messageEn: "Sign in first.",
};

function send(response: import("express").Response, failure: { status: number; body: ApiErrorBody }): void {
  response.status(failure.status).json(failure.body);
}

candidacyRouter.get("/polls/:id/candidacy", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    // 系統管理員是另一套帳戶，沒有一般帳戶的參選身分（FR-28）。
    if (request.session.adminId) {
      send(response, {
        status: 409,
        body: {
          code: "candidacy_group_blocked",
          messageZh: "系統管理員帳戶不能申請參選，見 FR-28。",
          messageEn: "An administrator account cannot apply for candidacy.",
        },
      });
      return;
    }
    send(response, { status: 401, body: notSignedIn });
    return;
  }
  const result = await readCandidacy(accountId, String(request.params.id));
  if (!result.ok) {
    send(response, result);
    return;
  }
  response.json(result.value);
});

candidacyRouter.post("/polls/:id/candidacy", receivePhoto, async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    if (request.session.adminId) {
      send(response, {
        status: 409,
        body: {
          code: "candidacy_group_blocked",
          messageZh: "系統管理員帳戶不能申請參選，見 FR-28。",
          messageEn: "An administrator account cannot apply for candidacy.",
        },
      });
      return;
    }
    send(response, { status: 401, body: notSignedIn });
    return;
  }
  const body = request.body as {
    manifestoZh?: unknown;
    manifestoEn?: unknown;
    contactPhone?: unknown;
    contactEmail?: unknown;
    confirm?: unknown;
  };
  const file = request.file as
    | { originalname: string; mimetype: string; size: number; buffer: Buffer }
    | undefined;
  const photo: CandidacyPhoto | null = file
    ? {
        buffer: file.buffer,
        originalName: file.originalname,
        mediaType: file.mimetype,
        sizeBytes: file.size,
      }
    : null;
  const result = await submitCandidacy(
    accountId,
    String(request.params.id),
    {
      manifestoZh: text(body.manifestoZh),
      manifestoEn: text(body.manifestoEn),
      contactPhone: text(body.contactPhone),
      contactEmail: text(body.contactEmail),
      photo,
      confirm: body.confirm === true || body.confirm === "true",
    },
    request.session,
  );
  if (!result.ok) {
    send(response, result);
    return;
  }
  response.status(201).json(result.value);
});

candidacyRouter.post("/polls/:id/candidacy/withdraw", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    send(response, { status: 401, body: notSignedIn });
    return;
  }
  const body = request.body as { confirm?: unknown };
  const result = await withdrawCandidacy(
    accountId,
    String(request.params.id),
    { confirm: body.confirm === true },
    request.session,
  );
  if (!result.ok) {
    send(response, result);
    return;
  }
  response.json(result.value);
});
