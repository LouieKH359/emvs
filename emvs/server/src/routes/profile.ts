import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import type { ApiErrorBody } from "@emvs/shared";
import { randomToken } from "../auth/secrets.js";
import { loadProfile, saveAddressChange, saveNameChange, type ProofRecord } from "../auth/profile.js";

export const profileRouter = Router();

const signInRequired: ApiErrorBody = {
  code: "sign_in_required",
  messageZh: "請先登入。",
  messageEn: "Sign in first.",
};

const proofInvalid: ApiErrorBody = {
  code: "proof_invalid",
  messageZh: "證明檔案須為 PDF、JPEG 或 PNG，每個不超過 5 MB，一次最多 3 個。PDF 不能有打開密碼。",
  messageEn: "Proof files must be PDF, JPEG or PNG, at most 5 MB each, and at most 3 files. A PDF cannot have an open password.",
};

type Uploaded = { originalname: string; mimetype: string; size: number; buffer: Buffer };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
});

const proofDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/proofs");

function accepted(file: Uploaded): boolean {
  const type = file.mimetype;
  if (type !== "application/pdf" && type !== "image/jpeg" && type !== "image/png") return false;
  if (type === "application/pdf" && file.buffer.includes(Buffer.from("/Encrypt"))) return false;
  return file.size > 0 && file.size <= 5 * 1024 * 1024;
}

async function keepProofs(files: Uploaded[]): Promise<ProofRecord[] | null> {
  if (files.length < 1 || files.length > 3 || files.some((file) => !accepted(file))) return null;
  await mkdir(proofDirectory, { recursive: true });
  const proofs: ProofRecord[] = [];
  for (const file of files) {
    const extension = file.mimetype === "application/pdf" ? "pdf" : file.mimetype === "image/png" ? "png" : "jpg";
    const storedName = `${randomToken()}.${extension}`;
    await writeFile(path.join(proofDirectory, storedName), file.buffer);
    proofs.push({
      originalName: path.basename(file.originalname).slice(0, 200) || `proof.${extension}`,
      storedName,
      mediaType: file.mimetype,
      sizeBytes: file.size,
    });
  }
  return proofs;
}

profileRouter.get("/profile", async (request, response) => {
  const accountId = request.session.accountId;
  if (!accountId) {
    response.status(401).json(signInRequired);
    return;
  }
  const profile = await loadProfile(accountId);
  if (!profile) {
    response.status(401).json(signInRequired);
    return;
  }
  response.json(profile);
});

profileRouter.post("/profile/name", upload.array("proofs", 3), async (request, response) => {
  const accountId = request.session.accountId;
  const files = (request.files ?? []) as Uploaded[];
  if (!accountId) {
    response.status(401).json(signInRequired);
    return;
  }
  const proofs = await keepProofs(files);
  if (!proofs) {
    response.status(400).json(proofInvalid);
    return;
  }
  const saved = await saveNameChange(accountId, {
    nameZh: String(request.body.nameZh ?? ""),
    nameEn: String(request.body.nameEn ?? ""),
    noChineseName: request.body.noChineseName === "true" || request.body.noChineseName === true,
  }, proofs);
  if ("code" in saved) {
    response.status(400).json(saved);
    return;
  }
  response.status(201).json(saved);
});

profileRouter.post("/profile/address", upload.array("proofs", 3), async (request, response) => {
  const accountId = request.session.accountId;
  const files = (request.files ?? []) as Uploaded[];
  if (!accountId) {
    response.status(401).json(signInRequired);
    return;
  }
  const proofs = await keepProofs(files);
  if (!proofs) {
    response.status(400).json(proofInvalid);
    return;
  }
  const saved = await saveAddressChange(accountId, {
    districtCode: String(request.body.districtCode ?? ""),
    flat: String(request.body.flat ?? ""),
    floor: String(request.body.floor ?? ""),
    block: String(request.body.block ?? ""),
    building: String(request.body.building ?? ""),
    estate: String(request.body.estate ?? ""),
    street: String(request.body.street ?? ""),
  }, proofs);
  if ("code" in saved) {
    response.status(400).json(saved);
    return;
  }
  response.status(201).json(saved);
});

profileRouter.use((error: unknown, _request: unknown, response: { status: (code: number) => { json: (body: ApiErrorBody) => void } }, next: (error?: unknown) => void) => {
  if (error instanceof multer.MulterError) {
    response.status(400).json(proofInvalid);
    return;
  }
  next(error);
});
