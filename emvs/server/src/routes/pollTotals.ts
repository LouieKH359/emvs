import { Router } from "express";
import { requireAdmin } from "../console/guard.js";
import { readTotals } from "../console/results.js";

/** 合計表，見 TL-07；管理員會話一律可看，其他人要等結果公佈。 */
export const pollTotalsRouter = Router();

pollTotalsRouter.get("/polls/:id/totals", async (request, response) => {
  const result = await readTotals(
    request.params.id,
    requireAdmin(request),
    request.session.accountId,
  );
  if ("status" in result) {
    response.status(result.status).json(result.body);
    return;
  }
  response.json(result);
});
