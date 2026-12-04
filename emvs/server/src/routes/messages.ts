import { Router } from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { markMessagesRead, readMessages } from "../services/messages.js";

export const messagesRouter = Router();

const signedOut: ApiErrorBody = {
  code: "not_signed_in",
  messageZh: "請先登入，才可以查看訊息。",
  messageEn: "Sign in to see your messages.",
};

messagesRouter.get("/messages", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  response.json(await readMessages(accountId));
});

messagesRouter.post("/messages/read", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signedOut);
    return;
  }
  await markMessagesRead(accountId);
  response.json({ ok: true });
});
