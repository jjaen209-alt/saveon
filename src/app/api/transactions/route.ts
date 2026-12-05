import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { transactionQuerySchema, transactionSchema } from "@/lib/validators";
import { parseDateKey } from "@/lib/dates";
import { serializeTx } from "@/lib/server/serialize";
import { assertOwnCategory } from "@/lib/server/guards";
import { sampleWhere, syncSubscriptionCharges } from "@/lib/server/data";
import type { Prisma } from "@/generated/prisma/client";

export const GET = handle(async (req: Request) => {
  const userId = await requireUserId();
  await syncSubscriptionCharges(userId);
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const q = transactionQuerySchema.parse(params);

  const where: Prisma.TransactionWhereInput = { userId, ...sampleWhere(q.sample) };
  if (q.from || q.to) {
    where.date = {
      ...(q.from ? { gte: parseDateKey(q.from)! } : {}),
      ...(q.to ? { lte: parseDateKey(q.to)! } : {}),
    };
  }
  if (q.categoryId === "none") where.categoryId = null;
  else if (q.categoryId) where.categoryId = q.categoryId;
  if (q.type) where.type = q.type;
  if (q.q) {
    where.OR = [
      { merchant: { contains: q.q, mode: "insensitive" } },
      { memo: { contains: q.q, mode: "insensitive" } },
    ];
  }

  const [items, total, agg] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: { category: { select: { name: true, color: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.transaction.count({ where }),
    prisma.transaction.aggregate({ where, _sum: { amount: true } }),
  ]);

  return json({
    items: items.map(serializeTx),
    total,
    sum: agg._sum.amount ?? 0,
    page: q.page,
    pageSize: q.pageSize,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  });
});

export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = transactionSchema.parse(await readJson(req));
  await assertOwnCategory(userId, body.categoryId);
  const tx = await prisma.transaction.create({
    data: {
      userId,
      date: parseDateKey(body.date)!,
      amount: body.amount,
      merchant: body.merchant,
      memo: body.memo,
      categoryId: body.categoryId,
      type: body.type,
      source: "MANUAL",
    },
    include: { category: { select: { name: true, color: true } } },
  });
  return json({ item: serializeTx(tx) }, 201);
});
