import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { goalSchema } from "@/lib/validators";

export const GET = handle(async () => {
  const userId = await requireUserId();
  const goals = await prisma.savingGoal.findMany({
    where: { userId },
    orderBy: { month: "desc" },
    take: 12,
    select: { month: true, targetAmount: true },
  });
  return json({ goals });
});

export const PUT = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = goalSchema.parse(await readJson(req));
  const goal = await prisma.savingGoal.upsert({
    where: { userId_month: { userId, month: body.month } },
    create: { userId, month: body.month, targetAmount: body.targetAmount },
    update: { targetAmount: body.targetAmount },
    select: { month: true, targetAmount: true },
  });
  return json({ goal });
});

export const DELETE = handle(async (req: Request) => {
  const userId = await requireUserId();
  const month = new URL(req.url).searchParams.get("month") ?? "";
  await prisma.savingGoal.deleteMany({ where: { userId, month } });
  return json({ ok: true });
});
