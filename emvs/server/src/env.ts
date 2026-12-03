import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const here = path.dirname(fileURLToPath(import.meta.url));
// 根目錄的 .env 是正式的一份；tools/launcher/local.env 只放這台機器自己的值
// （隧道 token、公網來源），不進 Git。同名的鍵以 .env 為準。
dotenv.config({
  path: [
    path.resolve(here, "../../../.env"),
    path.resolve(here, "../../../tools/launcher/local.env"),
  ],
});

const envSchema = z.object({
  API_PORT: z.coerce.number().default(4000),
  MYSQL_HOST: z.string().default("127.0.0.1"),
  MYSQL_PORT: z.coerce.number().default(3306),
  MYSQL_DATABASE: z.string().min(1),
  MYSQL_USER: z.string().min(1),
  MYSQL_PASSWORD: z.string().min(1),
  // An empty line in .env (the shipped .env.example leaves this blank) must behave
  // like "not set", otherwise a fresh copy of the example refuses to boot.
  SESSION_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(16).default("emvs-local-session-secret"),
  ),
  ADMIN_ACCOUNT: z.string().min(1).default("admin"),
  ADMIN_PASSWORD: z.string().min(8).default("Admin123!"),
  MYSQL_ROOT_PASSWORD: z.string().optional(),
  POLICY_MODEL_URL: z.string().optional(),
  POLICY_MODEL_KEY: z.string().optional(),
  POLICY_MODEL_NAME: z.string().default("gpt-4o-mini"),
  PUBLIC_ORIGINS: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // 只列出出錯的項目名稱，不打印任何值，避免把密碼寫進日誌。
  const keys = parsed.error.issues.map((issue) => issue.path.join(".") || "(root)");
  throw new Error(`Missing database settings in the root .env file: ${[...new Set(keys)].join(", ")}`);
}

// Comma separated list of full origins (scheme://host[:port]) that the browser
// may use, e.g. "https://emvs.example.com". A trailing slash is dropped so the
// value compares equal to window.location.origin.
const parseOrigins = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);

export const env = {
  port: parsed.data.API_PORT,
  databaseHost: parsed.data.MYSQL_HOST,
  databasePort: parsed.data.MYSQL_PORT,
  databaseName: parsed.data.MYSQL_DATABASE,
  databaseUser: parsed.data.MYSQL_USER,
  databasePassword: parsed.data.MYSQL_PASSWORD,
  sessionSecret: parsed.data.SESSION_SECRET,
  adminAccount: parsed.data.ADMIN_ACCOUNT,
  adminPassword: parsed.data.ADMIN_PASSWORD,
  rootPassword: parsed.data.MYSQL_ROOT_PASSWORD,
  policyModelUrl: parsed.data.POLICY_MODEL_URL,
  policyModelKey: parsed.data.POLICY_MODEL_KEY,
  policyModelName: parsed.data.POLICY_MODEL_NAME,
  publicOrigins: parseOrigins(parsed.data.PUBLIC_ORIGINS),
};
