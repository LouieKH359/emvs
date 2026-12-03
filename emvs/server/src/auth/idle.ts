import type { NextFunction, Request, Response } from "express";
import type { ApiErrorBody } from "@emvs/shared";

/** NFR-04：已登入後連續 15 分鐘沒有新的操作，就結束這次會話。 */
export const IDLE_TIMEOUT_MS = 1000 * 60 * 15;

/** 操作枱自己的輪詢不算操作，只檢查、不續期。見 NFR-04。 */
function isConsolePoll(request: Request): boolean {
  // 只認 GET：操作枱上按下去的動作（換身分、改狀態、跑預設）是真的操作，要續期。
  if (request.method !== "GET") return false;
  return (
    request.path === "/api/v1/console" ||
    request.path.startsWith("/api/v1/console/")
  );
}

const signInAgain: ApiErrorBody = {
  code: "sign_in_required",
  messageZh: "請重新登入。",
  messageEn: "Please sign in again.",
};

/**
 * 閒置逾時的中間件，要放在 sessionMiddleware 之後、路由之前。
 * 只處理已登入的會話（一般帳戶或系統管理員）；未登入的請求照常交給路由判斷。
 */
export function idleTimeout(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  // 會話存放區暫時斷線時，express-session 不會建立 request.session，交給路由自己判斷。
  if (!request.session) {
    next();
    return;
  }

  const { accountId, adminId } = request.session;
  if (accountId === undefined && adminId === undefined) {
    next();
    return;
  }

  const now = Date.now();
  const lastSeenAt = request.session.lastSeenAt;

  // 舊會話沒有這個欄位時，從現在開始計。
  if (lastSeenAt === undefined) {
    request.session.lastSeenAt = now;
    next();
    return;
  }

  if (now - lastSeenAt >= IDLE_TIMEOUT_MS) {
    // 先銷毀會話再回應；destroy 會一併刪掉 request.session，回應結束時不會再存回空會話。
    request.session.destroy(() => {
      response.clearCookie("emvs.sid");
      response.status(401).json(signInAgain);
    });
    return;
  }

  if (!isConsolePoll(request)) {
    request.session.lastSeenAt = now;
  }
  next();
}
