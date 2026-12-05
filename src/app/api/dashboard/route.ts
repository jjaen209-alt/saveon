import { requireUserId } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { currentMonthKey } from "@/lib/dates";
import { monthParam } from "@/lib/validators";
import { buildMonthAnalysis, type SampleMode } from "@/lib/server/data";
import { prisma } from "@/lib/db";

export const GET = handle(async (req: Request) => {
  const userId = await requireUserId();
  const sp = new URL(req.url).searchParams;
  const month = monthParam.parse(sp.get("month") ?? currentMonthKey());
  const s = sp.get("sample");
  const mode: SampleMode = s === "exclude" || s === "only" ? s : "include";
  const analysis = await buildMonthAnalysis(userId, month, mode);
  const latestAi = await prisma.aiReport.findFirst({
    where: { userId, month, kind: "ANALYSIS" },
    orderBy: { createdAt: "desc" },
    select: { result: true, createdAt: true },
  });
  return json({ ...analysis, ai: latestAi ? { result: latestAi.result, createdAt: latestAi.createdAt } : null });
});
