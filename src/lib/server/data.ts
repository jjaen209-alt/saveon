import "server-only";
import { prisma } from "@/lib/db";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import {
  addMonths,
  currentMonthKey,
  daysInMonth,
  monthRange,
  parseDateKey,
  todayKST,
  toDateKey,
  toMonthKey,
  type MonthKey,
} from "@/lib/dates";
import {
  categoryStats,
  dailyCumulative,
  detectOverspend,
  estimateSavings,
  monthlyTrend,
  projectMonthTotal,
  subscriptionMonthlyTotal,
  summarizeMonth,
  topMerchants,
  pctChange,
  type TxLike,
} from "@/lib/analytics";
import { detectSubscriptionIssues, monthlyCost, rollForward, type Cycle } from "@/lib/subscriptions";
import { generateSampleData } from "@/lib/sample-data";

export type SampleMode = "include" | "exclude" | "only";

export function sampleWhere(mode: SampleMode) {
  if (mode === "exclude") return { isSample: false };
  if (mode === "only") return { isSample: true };
  return {};
}

/** 사용자의 기본 카테고리를 보장 (없을 때만 생성) */
export async function ensureDefaultCategories(userId: string) {
  const count = await prisma.category.count({ where: { userId } });
  if (count > 0) return;
  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((c) => ({ userId, name: c.name, color: c.color, icon: c.icon, isDefault: true })),
    skipDuplicates: true,
  });
}

/**
 * 결제일이 지난 활성 구독을 소비 내역(고정비)으로 자동 기록하고 다음 결제일을 갱신한다.
 * 같은 날짜·금액·이름의 내역이 이미 있으면(예: CSV 로 이미 올림) 중복 생성하지 않는다.
 */
export async function syncSubscriptionCharges(userId: string) {
  const today = todayKST();
  const due = await prisma.subscription.findMany({
    where: { userId, isActive: true, nextBillingDate: { lt: today } },
  });
  for (const s of due) {
    const { next, passed } = rollForward(s.nextBillingDate, s.cycle as Cycle, today);
    await prisma.$transaction(async (tx) => {
      if (s.autoRecord) {
        for (const date of passed) {
          const exists = await tx.transaction.findFirst({
            where: {
              userId,
              amount: s.amount,
              date: { gte: new Date(date.getTime() - 86400000), lte: new Date(date.getTime() + 86400000) },
              OR: [{ subscriptionId: s.id }, { merchant: { contains: s.name, mode: "insensitive" } }],
            },
            select: { id: true },
          });
          if (exists) continue;
          await tx.transaction.create({
            data: {
              userId,
              date,
              amount: s.amount,
              merchant: s.name,
              memo: "정기 결제 자동 기록",
              categoryId: s.categoryId,
              type: "FIXED",
              source: "SUBSCRIPTION",
              subscriptionId: s.id,
              isSample: s.isSample,
            },
          });
        }
      }
      await tx.subscription.update({ where: { id: s.id }, data: { nextBillingDate: next } });
    });
  }
}

async function loadTxLikes(userId: string, from: Date, mode: SampleMode): Promise<TxLike[]> {
  const rows = await prisma.transaction.findMany({
    where: { userId, date: { gte: from }, ...sampleWhere(mode) },
    select: {
      date: true,
      amount: true,
      type: true,
      merchant: true,
      categoryId: true,
      category: { select: { name: true, color: true } },
    },
  });
  return rows.map((r) => ({
    date: r.date,
    amount: r.amount,
    type: r.type,
    merchant: r.merchant,
    categoryId: r.categoryId,
    categoryName: r.category?.name ?? null,
    categoryColor: r.category?.color ?? null,
  }));
}

async function loadSubs(userId: string, mode: SampleMode) {
  return prisma.subscription.findMany({
    where: { userId, ...sampleWhere(mode) },
    include: { category: { select: { name: true, color: true } } },
    orderBy: { nextBillingDate: "asc" },
  });
}

/** 대시보드·리포트·AI 분석에서 공통으로 쓰는 월간 분석 결과 */
export async function buildMonthAnalysis(userId: string, month: MonthKey = currentMonthKey(), mode: SampleMode = "include") {
  await syncSubscriptionCharges(userId);
  const today = todayKST();
  const from = monthRange(addMonths(month, -5)).start;
  const { end } = monthRange(month);
  const [txsAll, subs, goal, hasSample] = await Promise.all([
    loadTxLikes(userId, from, mode),
    loadSubs(userId, mode),
    prisma.savingGoal.findUnique({ where: { userId_month: { userId, month } } }),
    prisma.transaction.count({ where: { userId, isSample: true } }).then(async (n) =>
      n > 0 ? true : (await prisma.subscription.count({ where: { userId, isSample: true } })) > 0,
    ),
  ]);
  const txs = txsAll.filter((t) => t.date < end);

  const isCurrentMonth = month === toMonthKey(today);
  const dayOfMonth = isCurrentMonth ? today.getUTCDate() : daysInMonth(month);
  const summary = summarizeMonth(txs, month);
  const prev = summarizeMonth(txs, addMonths(month, -1));
  // 전월 같은 기간(1일~오늘 일자) 지출: 진행 중인 달을 공정하게 비교하기 위함
  const prevSamePeriod = txs
    .filter((t) => toMonthKey(t.date) === prev.month && t.date.getUTCDate() <= dayOfMonth)
    .reduce((s, t) => s + t.amount, 0);

  const subLikes = subs.map((s) => ({
    id: s.id,
    name: s.name,
    amount: s.amount,
    cycle: s.cycle as Cycle,
    nextBillingDate: s.nextBillingDate,
    lastUsedAt: s.lastUsedAt,
    isActive: s.isActive,
    categoryName: s.category?.name ?? null,
  }));
  const findings = detectSubscriptionIssues(subLikes, today);
  const overspends = detectOverspend(txs, month);
  const savings = estimateSavings(findings, overspends);
  const upcoming = subs
    .filter((s) => s.isActive)
    .filter((s) => s.nextBillingDate >= today && s.nextBillingDate.getTime() - today.getTime() <= 14 * 86400000)
    .map((s) => ({ id: s.id, name: s.name, amount: s.amount, date: toDateKey(s.nextBillingDate), isSample: s.isSample }));

  return {
    month,
    isCurrentMonth,
    dayOfMonth,
    daysInMonth: daysInMonth(month),
    hasSample,
    summary,
    previous: prev,
    prevSamePeriod,
    change: pctChange(summary.total, isCurrentMonth ? prevSamePeriod : prev.total),
    projectedTotal: isCurrentMonth ? projectMonthTotal(summary, dayOfMonth, daysInMonth(month)) : summary.total,
    categories: categoryStats(txs, month),
    trend: monthlyTrend(txs, month, 6),
    daily: dailyCumulative(txs, month, isCurrentMonth ? dayOfMonth : undefined),
    topMerchants: topMerchants(txs, month, 5),
    subscriptions: {
      count: subs.filter((s) => s.isActive).length,
      monthlyTotal: subscriptionMonthlyTotal(subs.map((s) => ({ amount: s.amount, cycle: s.cycle as Cycle, isActive: s.isActive }))),
      upcoming,
      findings,
      items: subs
        .filter((s) => s.isActive)
        .map((s) => ({
          name: s.name,
          monthly: monthlyCost(s.amount, s.cycle as Cycle),
          lastUsedAt: s.lastUsedAt ? toDateKey(s.lastUsedAt) : null,
          category: s.category?.name ?? null,
        })),
    },
    overspends,
    savings,
    goal: goal
      ? {
          targetAmount: goal.targetAmount,
          spent: summary.total,
          remaining: goal.targetAmount - summary.total,
          usedRate: (summary.total / goal.targetAmount) * 100,
          projectedRate: ((isCurrentMonth ? projectMonthTotal(summary, dayOfMonth, daysInMonth(month)) : summary.total) / goal.targetAmount) * 100,
        }
      : null,
  };
}

export type MonthAnalysis = Awaited<ReturnType<typeof buildMonthAnalysis>>;

/** 샘플 데이터 불러오기 (기존 샘플은 지우고 새로 생성) */
export async function loadSampleData(userId: string) {
  await ensureDefaultCategories(userId);
  const cats = await prisma.category.findMany({ where: { userId } });
  const catId = (name: string) => cats.find((c) => c.name === name)?.id ?? null;
  const { transactions, subscriptions } = generateSampleData();
  await prisma.$transaction([
    prisma.transaction.deleteMany({ where: { userId, isSample: true } }),
    prisma.subscription.deleteMany({ where: { userId, isSample: true } }),
    prisma.transaction.createMany({
      data: transactions.map((t) => ({
        userId,
        date: parseDateKey(t.date)!,
        amount: t.amount,
        merchant: t.merchant,
        categoryId: catId(t.category),
        type: t.type,
        source: "MANUAL" as const,
        isSample: true,
      })),
    }),
    prisma.subscription.createMany({
      data: subscriptions.map((s) => ({
        userId,
        name: s.name,
        amount: s.amount,
        cycle: s.cycle,
        nextBillingDate: parseDateKey(s.nextBillingDate)!,
        lastUsedAt: s.lastUsedAt ? parseDateKey(s.lastUsedAt) : null,
        categoryId: catId(s.category),
        autoRecord: false, // 샘플 구독은 과거 결제 내역을 자동 생성하지 않음
        isSample: true,
      })),
    }),
  ]);
  return { transactions: transactions.length, subscriptions: subscriptions.length };
}

export async function deleteSampleData(userId: string) {
  const [t, s] = await prisma.$transaction([
    prisma.transaction.deleteMany({ where: { userId, isSample: true } }),
    prisma.subscription.deleteMany({ where: { userId, isSample: true } }),
  ]);
  return { transactions: t.count, subscriptions: s.count };
}
