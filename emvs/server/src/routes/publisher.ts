import { Router } from "express";
import type { Response } from "express";
import { z } from "zod";
import type { ApiErrorBody } from "@emvs/shared";
import { readPublisher } from "../services/publishers.js";
import { listMyUpdates, submitUpdate } from "../services/updates.js";
import { closeMyPoll, createMicroPoll, listMyPolls, rescheduleMyPoll } from "../services/publisherPolls.js";

const notSignedIn: ApiErrorBody = {
  code: "not_signed_in",
  messageZh: "請先登入。",
  messageEn: "Sign in first.",
};

const draftSchema = z.object({
  confirm: z.literal(true),
  titleZh: z.string(),
  titleEn: z.string(),
  bodyZh: z.string(),
  bodyEn: z.string(),
  districtCode: z.string().nullable(),
  electionId: z.string().nullable(),
});

const pollSchema = z.object({
  confirm: z.literal(true),
  titleZh: z.string(),
  titleEn: z.string(),
  descriptionZh: z.string(),
  descriptionEn: z.string(),
  votingOpensAt: z.string(),
  votingClosesAt: z.string(),
  districtCode: z.string().nullable(),
  maxChoices: z.number(),
  mustFill: z.boolean(),
  allowBlank: z.boolean(),
  randomOrder: z.boolean(),
  pageLimitMinutes: z.number(),
  options: z
    .array(
      z.object({
        id: z.string().nullable(),
        nameZh: z.string().nullable(),
        nameEn: z.string(),
        summaryZh: z.string(),
        summaryEn: z.string(),
      }),
    )
    .min(1),
});

function sendFailure(response: Response, status: number, body: ApiErrorBody): void {
  response.status(status).json(body);
}

const invalidDraft: ApiErrorBody = {
  code: "update_invalid",
  messageZh: "請檢查填寫的內容，二次確認後再提交。",
  messageEn: "Check the form, confirm, and submit again.",
};

const invalidPoll: ApiErrorBody = {
  code: "poll_invalid",
  messageZh: "請檢查填寫的內容，二次確認後再提交。",
  messageEn: "Check the form, confirm, and submit again.",
};

export const publisherRouter = Router();

publisherRouter.get("/publisher/me", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const accountId = String(signedIn);
  const publisher = await readPublisher(accountId);
  response.json({
    publisher: publisher
      ? {
          group: publisher.group,
          districtCode: publisher.districtCode,
          paused: publisher.paused,
        }
      : null,
  });
});

publisherRouter.get("/publisher/updates", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const accountId = String(signedIn);
  response.json({ items: await listMyUpdates(accountId) });
});

publisherRouter.post("/publisher/updates", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const accountId = String(signedIn);
  const parsed = draftSchema.safeParse(request.body);
  if (!parsed.success) return sendFailure(response, 400, invalidDraft);
  const result = await submitUpdate(accountId, parsed.data);
  if (!result.ok) return sendFailure(response, result.status, result.body);
  response.status(201).json(result.value);
});

publisherRouter.get("/publisher/polls", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const accountId = String(signedIn);
  response.json({ items: await listMyPolls(accountId) });
});

publisherRouter.put("/publisher/polls/:id", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const parsed = z
    .object({ confirm: z.literal(true), status: z.enum(["cancelled", "ended"]) })
    .safeParse(request.body);
  if (!parsed.success) return sendFailure(response, 400, invalidPoll);
  const result = await closeMyPoll(
    String(signedIn),
    request.params.id,
    parsed.data.status === "cancelled" ? "cancel" : "end",
  );
  if (!result.ok) return sendFailure(response, result.status, result.body);
  response.json(result.value);
});

publisherRouter.put("/publisher/polls/:id/schedule", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const parsed = z
    .object({
      confirm: z.literal(true),
      candidacyOpensAt: z.string().datetime().nullable(),
      candidacyClosesAt: z.string().datetime().nullable(),
      votingOpensAt: z.string().datetime(),
      votingClosesAt: z.string().datetime(),
    })
    .safeParse(request.body);
  if (!parsed.success) return sendFailure(response, 400, invalidPoll);
  const result = await rescheduleMyPoll(signedIn, request.params.id, parsed.data);
  if (!result.ok) return sendFailure(response, result.status, result.body);
  response.json(result.value);
});

publisherRouter.post("/publisher/polls", async (request, response) => {
  const signedIn = request.session.accountId;
  if (!signedIn) return sendFailure(response, 401, notSignedIn);
  const accountId = String(signedIn);
  const parsed = pollSchema.safeParse(request.body);
  if (!parsed.success) return sendFailure(response, 400, invalidPoll);
  const result = await createMicroPoll(accountId, parsed.data);
  if (!result.ok) return sendFailure(response, result.status, result.body);
  response.status(201).json(result.value);
});
