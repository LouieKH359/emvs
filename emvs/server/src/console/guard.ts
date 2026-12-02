import type { Request } from "express";

/**
 * 分區三「資料」將來要用：只有系統管理員的會話才可以讀寫審核資料，見 FR-28。
 * 這一個判斷目前只放在這裡，等分區三接上去再用。
 */
export function requireAdmin(request: Request): boolean {
  return request.session.adminId !== undefined && request.session.adminId !== null;
}
