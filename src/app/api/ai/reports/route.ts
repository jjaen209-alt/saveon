import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { isMonthKey } from "@/lib/dates";

/** AI 분석 이력 (월 지정 시 해당 월만) */
export const GET = handle(async (req: Request) => {
  const userId = await requireUserId();
  const month = new URL(req.url).searchParams.get("month");
  const reports = await prisma.aiReport.findMany({
    where: { userId, ...(month && isMonthKey(month) ? { month } : {}) },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: { id: true, month: true, kind: true, result: true, model: true, createdAt: true },
  });
  return json({ reports });
});
