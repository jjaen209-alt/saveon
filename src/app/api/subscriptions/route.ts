import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { subscriptionSchema } from "@/lib/validators";
import { parseDateKey, todayKST } from "@/lib/dates";
import { assertOwnCategory } from "@/lib/server/guards";
import { sampleWhere, syncSubscriptionCharges, type SampleMode } from "@/lib/server/data";
import { serializeSub } from "@/lib/server/serialize";
import { detectSubscriptionIssues, type Cycle } from "@/lib/subscriptions";
import { subscriptionMonthlyTotal } from "@/lib/analytics";

export const GET = handle(async (req: Request) => {
  const userId = await requireUserId();
  await syncSubscriptionCharges(userId);
  const sp = new URL(req.url).searchParams.get("sample");
  const mode: SampleMode = sp === "exclude" || sp === "only" ? sp : "include";
  const subs = await prisma.subscription.findMany({
    where: { userId, ...sampleWhere(mode) },
    include: { category: { select: { name: true, color: true } } },
    orderBy: [{ isActive: "desc" }, { nextBillingDate: "asc" }],
  });
  const findings = detectSubscriptionIssues(
    subs.map((s) => ({ ...s, cycle: s.cycle as Cycle })),
    todayKST(),
  );
  return json({
    items: subs.map(serializeSub),
    findings,
    monthlyTotal: subscriptionMonthlyTotal(subs.map((s) => ({ ...s, cycle: s.cycle as Cycle }))),
  });
});

export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = subscriptionSchema.parse(await readJson(req));
  await assertOwnCategory(userId, body.categoryId);
  const sub = await prisma.subscription.create({
    data: {
      userId,
      name: body.name,
      amount: body.amount,
      cycle: body.cycle,
      nextBillingDate: parseDateKey(body.nextBillingDate)!,
      categoryId: body.categoryId,
      lastUsedAt: body.lastUsedAt ? parseDateKey(body.lastUsedAt) : null,
      memo: body.memo,
      isActive: body.isActive,
      autoRecord: body.autoRecord,
    },
    include: { category: { select: { name: true, color: true } } },
  });
  return json({ item: serializeSub(sub) }, 201);
});
