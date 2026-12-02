import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export async function hashSecret(value: string): Promise<string> {
  const salt = randomBytes(16).toString("base64url");
  const derived = (await scrypt(value, salt, 32)) as Buffer;
  return `${salt}.${derived.toString("base64url")}`;
}

export async function verifySecret(value: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(".");
  if (!salt || !hash) return false;
  const derived = (await scrypt(value, salt, 32)) as Buffer;
  const expected = Buffer.from(hash, "base64url");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

export function randomToken(): string {
  return randomBytes(24).toString("base64url");
}

export function sixDigitCode(): string {
  return String(randomBytes(4).readUInt32BE(0) % 1000000).padStart(6, "0");
}
