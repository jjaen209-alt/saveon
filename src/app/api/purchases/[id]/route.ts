import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { serializePurchase } from "@/lib/server/serialize";

const patchSchema = z.object({ status: z.enum(["ANALYZED", "WISHLIST", "PURCHASED", "DROPPED"]) });

async function getOwn(userId: string, id: string) {
  const p = await prisma.purchaseAnalysis.findFirst({ where: { id, userId } });
  if (!p) throw new ApiError(404, "구매 분석 기록을 찾을 수 없습니다.");
  return p;
}

/** 구매 예정 목록 추가/제외, 구매 여부 표시 */
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/purchases/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwn(userId, id);
  const body = patchSchema.parse(await readJson(req));
  const item = await prisma.purchaseAnalysis.update({ where: { id }, data: { status: body.status } });
  return json({ item: serializePurchase(item) });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/purchases/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwn(userId, id);
  await prisma.purchaseAnalysis.delete({ where: { id } });
  return json({ ok: true });
});
