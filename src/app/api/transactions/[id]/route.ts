import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { transactionUpdateSchema } from "@/lib/validators";
import { parseDateKey } from "@/lib/dates";
import { assertOwnCategory, getOwnTransaction } from "@/lib/server/guards";
import { serializeTx } from "@/lib/server/serialize";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/transactions/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnTransaction(userId, id);
  const body = transactionUpdateSchema.parse(await readJson(req));
  if (body.categoryId !== undefined) await assertOwnCategory(userId, body.categoryId);
  const tx = await prisma.transaction.update({
    where: { id },
    data: {
      ...(body.date !== undefined ? { date: parseDateKey(body.date)! } : {}),
      ...(body.amount !== undefined ? { amount: body.amount } : {}),
      ...(body.merchant !== undefined ? { merchant: body.merchant } : {}),
      ...(body.memo !== undefined ? { memo: body.memo } : {}),
      ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
      ...(body.type !== undefined ? { type: body.type } : {}),
    },
    include: { category: { select: { name: true, color: true } } },
  });
  return json({ item: serializeTx(tx) });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/transactions/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnTransaction(userId, id);
  await prisma.transaction.delete({ where: { id } });
  return json({ ok: true });
});
