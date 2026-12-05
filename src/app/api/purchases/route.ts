import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { serializePurchase } from "@/lib/server/serialize";

// 구매 분석은 이제 챗봇(/api/chat)이 만든다. 여기서는 저장된 기록(구매 예정 목록)을 조회한다.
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
