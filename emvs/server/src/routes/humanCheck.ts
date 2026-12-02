import { Router } from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { issueChallenge, passChallenge } from "../services/humanCheck.js";

export const humanCheckRouter = Router();

/** Unknown and expired challenges lead to the same retry, so they share one answer. */
const challengeNotFound: ApiErrorBody = {
  code: "challenge_not_found",
  messageZh: "這個驗證已經失效，請再試一次。",
  messageEn: "This check has expired. Try again.",
};

/**
 * Public on purpose: the check runs before the voter reaches the ballot page, and
 * the ticket it produces is what the ballot submission checks.
 */
humanCheckRouter.post("/human-check/challenges", (_request, response) => {
  response.status(201).json(issueChallenge());
});

humanCheckRouter.post("/human-check/challenges/:id/pass", (request, response) => {
  const passed = passChallenge(String(request.params.id));
  if (!passed) {
    response.status(404).json(challengeNotFound);
    return;
  }
  response.json(passed);
});
