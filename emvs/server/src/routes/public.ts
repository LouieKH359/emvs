import { Router } from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { readHome, readNotice, readPoll, readUpdate } from "../services/publicContent.js";

export const publicRouter = Router();

const notFound: ApiErrorBody = {
  code: "not_found",
  messageZh: "找不到此項目。",
  messageEn: "This item was not found.",
};

publicRouter.get("/home", async (request, response) => {
  response.json(await readHome(request.session.accountId ?? 0));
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

publicRouter.get("/polls/:id", async (request, response) => {
  const poll = await readPoll(request.params.id, request.session.accountId ?? 0);
  if (!poll) {
    response.status(404).json(notFound);
    return;
  }
  response.json(poll);
});
