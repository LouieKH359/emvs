import express from "express";
import type { ApiErrorBody } from "@emvs/shared";
import { idleTimeout } from "./auth/idle.js";
import { sessionMiddleware } from "./auth/session.js";
import { accountRouter } from "./routes/accounts.js";
import { auditRouter } from "./routes/audit.js";
import { adminAccountsRouter } from "./routes/adminAccounts.js";
import { publisherRouter } from "./routes/publisher.js";
import { adminContentRouter } from "./routes/adminContent.js";
import { ballotRouter } from "./routes/ballots.js";
import { candidacyRouter } from "./routes/candidacy.js";
import { iamSmartRouter } from "./routes/iamSmart.js";
import { profileRouter } from "./routes/profile.js";
import { registrationCheckRouter } from "./routes/registrationCheck.js";
import { reviewRouter } from "./routes/reviews.js";
import { signInRouter } from "./routes/signIn.js";
import { consoleRouter } from "./console/router.js";
import { healthRouter } from "./routes/health.js";
import { humanCheckRouter } from "./routes/humanCheck.js";
import { messagesRouter } from "./routes/messages.js";
import { pollTotalsRouter } from "./routes/pollTotals.js";
import { publicRouter } from "./routes/public.js";

const notFound: ApiErrorBody = {
  code: "not_found",
  messageZh: "找不到此項目。",
  messageEn: "This item was not found.",
};

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use(sessionMiddleware);
  // NFR-04：已登入後連續 15 分鐘沒有新的操作，就結束會話。
  app.use(idleTimeout);
  app.use("/api/v1", healthRouter);
  app.use("/api/v1", publicRouter);
  app.use("/api/v1", accountRouter);
  app.use("/api/v1", humanCheckRouter);
  app.use("/api/v1", ballotRouter);
app.use("/api/v1", candidacyRouter);
  app.use("/api/v1", signInRouter);
  app.use("/api/v1", iamSmartRouter);
  app.use("/api/v1", profileRouter);
  app.use("/api/v1", registrationCheckRouter);
  app.use("/api/v1", reviewRouter);
  app.use("/api/v1", messagesRouter);
app.use("/api/v1", publisherRouter);
app.use("/api/v1", adminContentRouter);
app.use("/api/v1", adminAccountsRouter);
app.use("/api/v1", auditRouter);
  app.use("/api/v1", pollTotalsRouter);
  app.use("/api/v1/console", consoleRouter);
  app.use("/api", (_request, response) => {
    response.status(404).json(notFound);
  });
  return app;
}
