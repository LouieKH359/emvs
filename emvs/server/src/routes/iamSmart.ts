import { Router } from "express";
import { z } from "zod";
import type { ApiErrorBody } from "@emvs/shared";
import { IAM_PEOPLE } from "../gateways/iamSmart.js";
import { bindIdentity } from "../auth/profile.js";
import {
  bindUnbound,
  challengeState,
  confirmIdentity,
  markScanned,
  readBindPreview,
  recordChallenge,
  saveProfile,
  startChallenge,
} from "../auth/iamSmart.js";
import { issueCode } from "../auth/registration.js";
import { env } from "../env.js";

export const iamSmartRouter = Router();

const invalid: ApiErrorBody = {
  code: "invalid_request",
  messageZh: "請再試一次。",
  messageEn: "Try again.",
};

// The browser sends window.location.origin. The two local addresses stay allowed
// so development is unchanged; PUBLIC_ORIGINS adds the tunnel origin from .env.
const allowedPageOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  ...env.publicOrigins,
]);

iamSmartRouter.post("/iam-smart/challenges", async (request, response) => {
  const parsed = z.object({
    returnPath: z.string().default("/sign-in"),
    pageOrigin: z.string().url(),
    purpose: z.enum(["sign_in", "bind"]).default("sign_in"),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const pageOrigin = parsed.data.pageOrigin.replace(/\/+$/, "");
  if (!allowedPageOrigins.has(pageOrigin)) {
    response.status(400).json(invalid);
    return;
  }
  if (parsed.data.purpose === "bind" && !request.session.accountId) {
    response.status(401).json({ code: "sign_in_required", messageZh: "請先登入。", messageEn: "Sign in first." });
    return;
  }
  const started = await startChallenge(
    parsed.data.purpose === "bind" ? "/profile" : parsed.data.returnPath,
    parsed.data.pageOrigin,
    parsed.data.purpose,
  );
  response.json(started);
});

iamSmartRouter.get("/iam-smart/challenges/:token", async (request, response) => {
  const state = await challengeState(String(request.params.token));
  if (!state) {
    response.status(404).json({ code: "challenge_expired", messageZh: "請重新掃描二維碼。", messageEn: "Scan the code again." });
    return;
  }
  response.json(state);
});

iamSmartRouter.post("/iam-smart/scans", async (request, response) => {
  const parsed = z.object({ token: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const ok = await markScanned(parsed.data.token);
  if (!ok) {
    response.status(400).json({ code: "challenge_expired", messageZh: "請重新掃描二維碼。", messageEn: "Scan the code again." });
    return;
  }
  response.json({ scanned: true });
});
iamSmartRouter.get("/iam-smart/people", (_request, response) => {
  response.json({
    people: IAM_PEOPLE.map((person) => ({
      id: person.id,
      nameZh: person.nameZh,
      nameEn: person.nameEn,
      sex: person.sex,
      birthDate: person.birthDate,
      hkid: person.hkid,
    })),
  });
});

iamSmartRouter.post("/iam-smart/confirmations", async (request, response) => {
  const parsed = z.object({ token: z.string(), choice: z.string() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const known = await challengeState(parsed.data.token);
  if (!known && parsed.data.choice !== "cancel") {
    response.status(400).json({ code: "challenge_expired", messageZh: "請重新掃描二維碼。", messageEn: "Scan the code again." });
    return;
  }
  if (known?.purpose === "bind") {
    if ((parsed.data.choice === "cancel" || parsed.data.choice === "incomplete")) {
      await recordChallenge(parsed.data.token, parsed.data.choice === "cancel" ? "cancelled" : "incomplete");
      response.json(parsed.data.choice === "cancel" ? { status: "cancel", returnPath: "/profile" } : { status: "incomplete" });
      return;
    }
    const accountId = request.session.accountId;
    if (!accountId) {
      response.status(401).json({ code: "sign_in_required", messageZh: "請先登入。", messageEn: "Sign in first." });
      return;
    }
    const bound = await bindIdentity(accountId, parsed.data.choice);
    if ("code" in bound) {
      response.status(400).json(bound);
      return;
    }
    await recordChallenge(parsed.data.token, "bound");
    response.json(bound);
    return;
  }
  const result = await confirmIdentity(parsed.data.choice, parsed.data.token);
  if ("code" in result) {
    response.status(400).json(result);
    return;
  }
  if (result.status === "signed_in") {
    request.session.accountId = result.accountId;
    request.session.adminId = undefined;
    request.session.pendingAccountId = undefined;
    await recordChallenge(parsed.data.token, "signed_in", result.needsProfile);
  } else if (result.status === "bind_offer") {
    // FR-46：已註冊但未綁定。先問本人是否綁定，這裡不設定 session。
    response.json({ status: "bind_offer", token: parsed.data.token });
    return;
  } else if (result.status === "cancel") {
    await recordChallenge(parsed.data.token, "cancelled");
  } else if (result.status === "incomplete") {
    await recordChallenge(parsed.data.token, "incomplete");
  }
  response.json(result);
});

iamSmartRouter.post("/iam-smart/profile", async (request, response) => {
  const accountId = request.session.accountId;
  const parsed = z.object({
    phone: z.string(),
    email: z.string(),
    phonePass: z.string(),
    emailPass: z.string(),
    districtCode: z.string(),
    flat: z.string().default(""),
    floor: z.string().default(""),
    block: z.string().default(""),
    building: z.string().default(""),
    estate: z.string().default(""),
    street: z.string().default(""),
    password: z.string(),
    passwordConfirm: z.string(),
  }).safeParse(request.body);
  if (!accountId || !parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const saved = await saveProfile(accountId, parsed.data);
  if (saved) {
    response.status(400).json(saved);
    return;
  }
  response.json({ saved: true });
});

iamSmartRouter.post("/iam-smart/codes", async (request, response) => {
  const parsed = z.object({ channel: z.enum(["phone", "email"]), target: z.string() }).safeParse(request.body);
  if (!request.session.accountId || !parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const issued = await issueCode(parsed.data.channel, parsed.data.target);
  if (typeof issued !== "string") {
    response.status(400).json(issued);
    return;
  }
  response.json({ code: issued });
});

iamSmartRouter.get("/iam-smart/bindings/:token", async (request, response) => {
  const preview = await readBindPreview(String(request.params.token));
  if ("code" in preview) {
    response.status(400).json(preview);
    return;
  }
  response.json(preview);
});

iamSmartRouter.post("/iam-smart/bindings", async (request, response) => {
  const parsed = z.object({
    token: z.string(),
    phone: z.string().optional(),
    email: z.string().optional(),
    districtCode: z.string().optional(),
    building: z.string().optional(),
    street: z.string().optional(),
    password: z.string(),
    confirm: z.literal(true),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json(invalid);
    return;
  }
  const bound = await bindUnbound(parsed.data.token, parsed.data);
  if ("code" in bound) {
    response.status(400).json(bound);
    return;
  }
  request.session.accountId = bound.accountId;
  request.session.adminId = undefined;
  request.session.pendingAccountId = undefined;
  response.json({ status: "bound", accountId: bound.accountId });
});