import { handle, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { reportAggregates } from "@/lib/reports";

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "view_reports");
  return json(await reportAggregates());
});
