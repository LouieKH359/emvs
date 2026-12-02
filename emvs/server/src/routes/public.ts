import { Router } from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { readHome, readNotice, readPoll, readUpdate } from "../services/publicContent.js";
import { buildPolicySummary } from "../services/policySummary.js";

export const publicRouter = Router();

const notFound: ApiErrorBody = {
  code: "not_found",
  messageZh: "找不到此項目。",
  messageEn: "This item was not found.",
};

publicRouter.get("/home", async (_request, response) => {
  response.json(await readHome());
});

publicRouter.get("/announcements/:id", async (request, response) => {
  const notice = await readNotice(request.params.id);
  if (!notice) {
    response.status(404).json(notFound);
    return;
  }
  response.json(notice);
});

publicRouter.get("/updates", async (_request, response) => {
  const home = await readHome();
  response.json(home.updates);
});

publicRouter.get("/updates/:id", async (request, response) => {
  const update = await readUpdate(request.params.id);
  if (!update) {
    response.status(404).json(notFound);
    return;
  }
  response.json(update);
});

publicRouter.get("/polls/:id/summary", async (request, response) => {
  const summary = await buildPolicySummary(request.params.id);
  if (!summary) {
    response.status(404).json(notFound);
    return;
  }
  response.json(summary);
});

publicRouter.get("/polls/:id", async (request, response) => {
  const poll = await readPoll(request.params.id);
  if (!poll) {
    response.status(404).json(notFound);
    return;
  }
  response.json(poll);
});
