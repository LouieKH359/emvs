import { Router } from "express";
import type {
  ApiErrorBody,
  ElectionConfirmInput,
  ElectionDraft,
  ElectionStatus,
  NoticeDraft,
} from "@emvs/shared";
import { z } from "zod";
import {
  confirmCandidates,
  confirmElection,
  createElection,
  createNotice,
  listElections,
  listNotices,
  readElection,
  readNotice,
  setElectionStatus,
  setNoticeStatus,
  updateElection,
  updateNotice,
} from "../services/adminContent.js";

export const adminContentRouter = Router();

const notAdmin: ApiErrorBody = {
  code: "admin_only",
  messageZh: "只有系統管理員可以這樣做。",
  messageEn: "Only a system administrator can do that.",
};

const notFound: ApiErrorBody = {
  code: "not_found",
  messageZh: "找不到這一項。",
  messageEn: "That item does not exist.",
};

/** 选举配置与公告都只由系统管理员做，见 FR-21、FR-33。 */
adminContentRouter.use(["/admin/elections", "/admin/notices"], (request, response, next) => {
  if (!request.session.adminId) {
    response.status(403).json(notAdmin);
    return;
  }
  next();
});

const optionBody = z.object({
  id: z.string().max(20).nullable().default(null),
  nameZh: z.string().max(200).nullable().default(null),
  nameEn: z.string().max(200),
  summaryZh: z.string().max(400).default(""),
  summaryEn: z.string().max(400).default(""),
});

const electionBody = z.object({
  confirm: z.literal(true),
  category: z.enum(["chief_executive", "legislative_council", "district_council", "micro_poll"]),
  districtCode: z.string().max(8).nullable().default(null),
  titleZh: z.string().max(200),
  titleEn: z.string().max(200),
  descriptionZh: z.string().max(4000),
  descriptionEn: z.string().max(4000),
  candidacyOpensAt: z.string().max(40).nullable().default(null),
  candidacyClosesAt: z.string().max(40).nullable().default(null),
  votingOpensAt: z.string().max(40),
  votingClosesAt: z.string().max(40),
  maxChoices: z.number().int(),
  mustFill: z.boolean(),
  allowBlank: z.boolean(),
  randomOrder: z.boolean(),
  pageLimitMinutes: z.number().int(),
  requireIamBound: z.boolean().default(false),
  requireRegistrationCheck: z.boolean().default(false),
  requiresPhoto: z.boolean().default(false),
  showTotalsToVoters: z.boolean().default(false),
  allowList: z.array(z.string().min(1).max(40)).max(500).default([]),
  excludeList: z.array(z.string().min(1).max(40)).max(500).default([]),
  options: z.array(optionBody).max(40).optional(),
});

const statusBody = z.object({
  confirm: z.literal(true),
  status: z.enum(["not_started", "voting", "closed", "ended", "confirmed", "cancelled"]),
});

const assignmentBody = z.object({
  accountId: z.string().min(1).max(20),
  role: z.enum([
    "reviewer",
    "chief_executive",
    "legislative_council",
    "government_official",
    "district_councilor",
  ]),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  titleZh: z.string().max(120).optional(),
  titleEn: z.string().max(120).optional(),
  districtCode: z.string().max(8).optional(),
  expiresAt: z.string().max(10),
});

const confirmBody = z.object({
  confirm: z.literal(true),
  assignments: z.array(assignmentBody).max(500),
});

const noticeBody = z.object({
  confirm: z.literal(true),
  titleZh: z.string().max(200),
  titleEn: z.string().max(200),
  bodyZh: z.string().max(8000),
  bodyEn: z.string().max(8000),
});

const noticeStatusBody = z.object({
  confirm: z.literal(true),
  status: z.enum(["published", "withdrawn"]),
});

adminContentRouter.get("/admin/elections", async (_request, response) => {
  response.json({ items: await listElections() });
});

adminContentRouter.get("/admin/elections/:id", async (request, response) => {
  const election = await readElection(request.params.id);
  if (!election) {
    response.status(404).json(notFound);
    return;
  }
  response.json(election);
});

adminContentRouter.post("/admin/elections", async (request, response) => {
  const parsed = electionBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "election_invalid",
      messageZh: "送來的選舉資料不完整。",
      messageEn: "The election details are incomplete.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await createElection(parsed.data as ElectionDraft, actorId);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.status(201).json(result.value);
});

adminContentRouter.put("/admin/elections/:id", async (request, response) => {
  const parsed = electionBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "election_invalid",
      messageZh: "送來的選舉資料不完整。",
      messageEn: "The election details are incomplete.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await updateElection(request.params.id, parsed.data as ElectionDraft, actorId);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminContentRouter.post("/admin/elections/:id/status", async (request, response) => {
  const parsed = statusBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "election_status_invalid",
      messageZh: "要先確認才改狀態。",
      messageEn: "Confirm before changing the status.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await setElectionStatus(
    request.params.id,
    parsed.data.status as ElectionStatus,
    actorId,
  );
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminContentRouter.post("/admin/elections/:id/confirm-candidates", async (request, response) => {
  if (request.body?.confirm !== true) {
    response.status(400).json({
      code: "confirm_required",
      messageZh: "要先確認才可確認參選人名單。",
      messageEn: "Confirm before closing the candidate list.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await confirmCandidates(request.params.id, actorId);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminContentRouter.post("/admin/elections/:id/confirm", async (request, response) => {
  const parsed = confirmBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "invalid_assignment",
      messageZh: "這一項的類別設定不完整。",
      messageEn: "This assignment is incomplete.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await confirmElection(
    request.params.id,
    parsed.data as ElectionConfirmInput,
    actorId,
  );
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminContentRouter.get("/admin/notices", async (_request, response) => {
  response.json({ items: await listNotices() });
});

adminContentRouter.get("/admin/notices/:id", async (request, response) => {
  const notice = await readNotice(request.params.id);
  if (!notice) {
    response.status(404).json(notFound);
    return;
  }
  response.json(notice);
});

adminContentRouter.post("/admin/notices", async (request, response) => {
  const parsed = noticeBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "notice_invalid",
      messageZh: "送來的公告資料不完整。",
      messageEn: "The notice details are incomplete.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await createNotice(parsed.data as NoticeDraft, actorId);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.status(201).json(result.value);
});

adminContentRouter.put("/admin/notices/:id", async (request, response) => {
  const parsed = noticeBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "notice_invalid",
      messageZh: "送來的公告資料不完整。",
      messageEn: "The notice details are incomplete.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await updateNotice(request.params.id, parsed.data as NoticeDraft, actorId);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});

adminContentRouter.post("/admin/notices/:id/status", async (request, response) => {
  const parsed = noticeStatusBody.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: "notice_status_invalid",
      messageZh: "要先確認才改狀態。",
      messageEn: "Confirm before changing the status.",
    } satisfies ApiErrorBody);
    return;
  }
  const actorId = Number(request.session.adminId);
  const result = await setNoticeStatus(request.params.id, parsed.data.status, actorId);
  if (!result.ok) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result.value);
});
