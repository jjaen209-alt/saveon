import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { currentMonthKey } from "@/lib/dates";
import { monthParam } from "@/lib/validators";
import { buildMonthAnalysis } from "@/lib/server/data";
import { AI_MODEL, analyzeSpending } from "@/lib/ai/claude";

export const maxDuration = 120;

// 같은 사용자의 과도한 반복 호출 방지 (비용 보호)
const COOLDOWN_MS = 30_000;

export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = (await readJson(req).catch(() => ({}))) as { month?: string; sample?: string };
  const month = monthParam.parse(body.month ?? currentMonthKey());

  const last = await prisma.aiReport.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (last && Date.now() - last.createdAt.getTime() < COOLDOWN_MS) {
    throw new ApiError(429, "방금 분석을 실행했습니다. 30초 후 다시 시도해주세요.");
  }

  const analysis = await buildMonthAnalysis(userId, month, body.sample === "exclude" ? "exclude" : "include");
  if (analysis.summary.count === 0 && analysis.subscriptions.count === 0) {
    throw new ApiError(400, "분석할 소비 내역이 없습니다. 소비 내역이나 정기 결제를 먼저 등록해주세요.");
  }

  const result = await analyzeSpending(analysis);
  const report = await prisma.aiReport.create({
    data: { userId, month, kind: "ANALYSIS", result, model: AI_MODEL },
    select: { id: true, createdAt: true, model: true },
  });
  return json({ report: { ...report, month, result } }, 201);
});
