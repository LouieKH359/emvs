import { Router } from "express";
import { z } from "zod";
import type { ApiErrorBody } from "@emvs/shared";
import { castBallot, notePageTimeout, readBallotPaper, readMyChoice, recordPageOpen } from "../services/ballots.js";
import { consumeTicket, validTicket } from "../services/humanCheck.js";

export const ballotRouter = Router();

const signedOut: ApiErrorBody = {
  code: "not_signed_in",
  messageZh: "請先登入，才可以投票。",
  messageEn: "Sign in before voting.",
};

const humanCheckRequired: ApiErrorBody = {
  code: "human_check_required",
  messageZh: "請先完成人機驗證。",
  messageEn: "Please complete the human check first.",
};

const invalid: ApiErrorBody = {
  code: "invalid_request",
  messageZh: "請填寫所需資料。",
  messageEn: "Enter the required details.",
};

function sendFailure(
  response: import("express").Response,
  failure: { status: number; body: ApiErrorBody },
): void {
  response.status(failure.status).json(failure.body);
}

ballotRouter.get("/polls/:id/ballot", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  const result = await readBallotPaper(accountId, request.params.id);
  if (!result.ok) {
    sendFailure(response, result);
    return;
  }
  response.json(result.value);
});

ballotRouter.post("/polls/:id/page-open", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  response.json(await recordPageOpen(accountId, request.params.id));
});

ballotRouter.post("/polls/:id/page-timeout", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  const timeouts = await notePageTimeout(accountId, request.params.id);
  response.json({ timeouts, locked: timeouts >= 2 });
});

ballotRouter.post("/polls/:id/ballots", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  // The human check must have produced a live ticket before a ballot can be cast.
  // The ticket is spent on acceptance; a rejected shape does not spend it.
  const parsed = z
    .object({ optionIds: z.array(z.string()), ticket: z.string().min(1) })
    .safeParse(request.body);
  if (!parsed.success) {
    const ticketMissing = parsed.error.issues.some((issue) => issue.path[0] === "ticket");
    response.status(400).json(ticketMissing ? humanCheckRequired : invalid);
    return;
  }
  if (!validTicket(parsed.data.ticket)) {
    response.status(400).json(humanCheckRequired);
    return;
  }
  const result = await castBallot(accountId, request.params.id, parsed.data.optionIds);
  if (!result.ok) {
    sendFailure(response, result);
    return;
  }
  // 選票已寫入才花掉通行證；數量不符、重複選項等被拒時可以改完再交。
  consumeTicket(parsed.data.ticket);
  response.status(201).json(result.value);
});

ballotRouter.post("/polls/:id/my-choice", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  const parsed = z.object({ last4: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const result = await readMyChoice(accountId, request.params.id, parsed.data.last4);
  if (!result.ok) {
    sendFailure(response, result);
    return;
  }
  response.json(result.value);
});
