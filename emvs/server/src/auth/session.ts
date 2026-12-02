import session from "express-session";
import MySQLStoreFactory from "express-mysql-session";
import { env } from "../env.js";

const MySQLStore = MySQLStoreFactory(session);

export const sessionMiddleware = session({
  name: "emvs.sid",
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  // 讓瀏覽器端的 cookie 跟著最近的請求續期；真正的閒置判定在 auth/idle.ts，見 NFR-04。
  rolling: true,
  store: new MySQLStore({
    host: env.databaseHost,
    port: env.databasePort,
    user: env.databaseUser,
    password: env.databasePassword,
    database: env.databaseName,
  }),
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8,
  },
});

declare module "express-session" {
  interface SessionData {
    accountId?: number;
    adminId?: number;
    pendingAccountId?: number;
    resetAccountId?: number;
    /** 最後一次算操作的請求時間（毫秒），用於 NFR-04 的閒置逾時。 */
    lastSeenAt?: number;
  }
}
