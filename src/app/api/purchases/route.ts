import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json } from "@/lib/api";
import { readJson } from "@/lib/api";
import { currentMonthKey } from "@/lib/dates";
import { buildMonthAnalysis } from "@/lib/server/data";
import { AI_MODEL } from "@/lib/ai/claude";
import { analyzePurchase } from "@/lib/ai/purchase";
import { MAX_PURCHASE_INPUT, extractKrwPrice, purchaseAnalysisSchema } from "@/lib/ai/purchase-schema";
import { serializePurchase } from "@/lib/server/serialize";

export const maxDuration = 120;

const COOLDOWN_MS = 10_000; // 연타 방지
const DAILY_LIMIT = 30; // 사용자당 하루 분석 횟수 (API 비용 보호)

const bodySchema = z.object({
  text: z
    .string()
    .trim()
    .min(5, "구매하려는 상품과 상황을 조금 더 자세히 적어주세요.")
    .max(MAX_PURCHASE_INPUT, `${MAX_PURCHASE_INPUT}자 이내로 입력해주세요.`),
});

export const GET = handle(async (req: Request) => {
  const userId = await requireUserId();
  const status = new URL(req.url).searchParams.get("status");
  const items = await prisma.purchaseAnalysis.findMany({
    where: { userId, ...(status === "WISHLIST" ? { status: "WISHLIST" } : {}) },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const wishlist = items.filter((i) => i.status === "WISHLIST");
  return json({
    items: items.map(serializePurchase),
    wishlistTotal: wishlist.reduce((s, i) => s + (i.price ?? 0), 0),
    wishlistCount: wishlist.length,
  });
});

/** 자연어 입력 → Claude 분석 → Zod 검증 → DB 저장 */
export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const { text } = bodySchema.parse(await readJson(req));

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await prisma.purchaseAnalysis.findMany({
    where: { userId, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (recent[0] && Date.now() - recent[0].createdAt.getTime() < COOLDOWN_MS) {
    throw new ApiError(429, "잠시 후 다시 시도해주세요.");
  }
  if (recent.length >= DAILY_LIMIT) {
    throw new ApiError(429, `하루 ${DAILY_LIMIT}회까지 분석할 수 있어요. 내일 다시 시도해주세요.`);
  }

  const [analysis, wishlist] = await Promise.all([
    buildMonthAnalysis(userId, currentMonthKey(), "include"),
    prisma.purchaseAnalysis.findMany({
      where: { userId, status: "WISHLIST" },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { itemName: true, price: true },
    }),
  ]);

  const raw = await analyzePurchase(text, { analysis, wishlist });
  // Claude 응답을 서버에서 한 번 더 스키마 검증 (구조화 출력 + Zod)
  const result = purchaseAnalysisSchema.parse(raw);
  const aiPrice = result.price !== null && Number.isFinite(result.price) && result.price > 0 && result.price < 2_000_000_000 ? Math.round(result.price) : null;
  // AI 가 가격을 놓친 경우 입력 문장에서 직접 추출
  const price = aiPrice ?? extractKrwPrice(text);

  const saved = await prisma.purchaseAnalysis.create({
    data: {
      userId,
      input: text,
      itemName: result.itemName.slice(0, 100),
      price,
      verdict: result.verdict,
      result: { ...result, price },
      model: AI_MODEL,
    },
  });
  return json({ item: serializePurchase(saved) }, 201);
});
