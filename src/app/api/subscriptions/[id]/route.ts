import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { subscriptionUpdateSchema } from "@/lib/validators";
import { parseDateKey } from "@/lib/dates";
import { assertOwnCategory, getOwnSubscription } from "@/lib/server/guards";
import { serializeSub } from "@/lib/server/serialize";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/subscriptions/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnSubscription(userId, id);
  const body = subscriptionUpdateSchema.parse(await readJson(req));
  if (body.categoryId !== undefined) await assertOwnCategory(userId, body.categoryId);
  const sub = await prisma.subscription.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.amount !== undefined ? { amount: body.amount } : {}),
      ...(body.cycle !== undefined ? { cycle: body.cycle } : {}),
      ...(body.nextBillingDate !== undefined ? { nextBillingDate: parseDateKey(body.nextBillingDate)! } : {}),
      ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
      ...(body.lastUsedAt !== undefined ? { lastUsedAt: body.lastUsedAt ? parseDateKey(body.lastUsedAt) : null } : {}),
      ...(body.memo !== undefined ? { memo: body.memo } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      ...(body.autoRecord !== undefined ? { autoRecord: body.autoRecord } : {}),
    },
    include: { category: { select: { name: true, color: true } } },
  });
  return json({ item: serializeSub(sub) });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/subscriptions/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnSubscription(userId, id);
  await prisma.subscription.delete({ where: { id } });
  return json({ ok: true });
});
