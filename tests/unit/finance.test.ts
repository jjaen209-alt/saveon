import { describe, expect, it } from "vitest";
import { buildFinanceContext, computeMetrics } from "@/lib/ai/finance";

type Trend = { month: string; total: number; fixed: number; variable: number; count: number };
const t = (month: string, total: number, fixed = 0): Trend => ({ month, total, fixed, variable: total - fixed, count: 1 });

const analysis = (over: Partial<Parameters<typeof computeMetrics>[0]> = {}) => ({
  isCurrentMonth: true,
  projectedTotal: 1_000_000,
  summary: { month: "2026-12", total: 400_000, fixed: 100_000, variable: 300_000, count: 5 },
  trend: [t("2026-10", 1_000_000), t("2026-11", 1_500_000), t("2026-12", 400_000, 100_000)],
  ...over,
});
const none = { monthlyIncome: null, assets: null };

describe("computeMetrics — 월평균 지출", () => {
  it("진행 중인 달은 일부만 지난 것이라 평균에서 제외한다", () => {
    const m = computeMetrics(analysis(), none);
    expect(m.averageMonthlySpending).toBe(1_250_000);
    expect(m.monthsCounted).toBe(2);
  });
  it("이미 끝난 달을 조회하면 그 달도 평균에 포함한다", () => {
    const m = computeMetrics(analysis({ isCurrentMonth: false }), none);
    expect(m.monthsCounted).toBe(3);
    expect(m.averageMonthlySpending).toBe(Math.round((1_000_000 + 1_500_000 + 400_000) / 3));
  });
  it("지출이 0 인 달은 평균에서 제외한다", () => {
    const m = computeMetrics(analysis({ trend: [t("2026-09", 0), t("2026-10", 800_000), t("2026-11", 0), t("2026-12", 100_000)] }), none);
    expect(m.averageMonthlySpending).toBe(800_000);
    expect(m.monthsCounted).toBe(1);
  });
  it("완료된 달이 없으면 평균은 null", () => {
    expect(computeMetrics(analysis({ trend: [t("2026-12", 400_000)] }), none).averageMonthlySpending).toBeNull();
  });
});

describe("computeMetrics — 월급 대비", () => {
  it("월말 예상 지출 ÷ 월급, 저축 여력, 저축률", () => {
    const m = computeMetrics(analysis(), { monthlyIncome: 3_000_000, assets: null });
    expect(m).toMatchObject({ monthlyIncome: 3_000_000, spendingToIncomePercent: 33.3, estimatedMonthlySavings: 2_000_000, savingsRatePercent: 66.7 });
  });
  it("지출이 월급보다 많으면 저축 여력이 음수(적자)", () => {
    const m = computeMetrics(analysis({ projectedTotal: 3_500_000 }), { monthlyIncome: 3_000_000, assets: null });
    expect(m.estimatedMonthlySavings).toBe(-500_000);
    expect(m.savingsRatePercent).toBe(-16.7);
    expect(m.spendingToIncomePercent).toBe(116.7);
  });
  it("월급을 모르거나 0 이하면 관련 지표는 모두 null", () => {
    for (const income of [null, 0, -100]) {
      const m = computeMetrics(analysis(), { monthlyIncome: income, assets: null });
      expect([m.monthlyIncome, m.spendingToIncomePercent, m.estimatedMonthlySavings, m.savingsRatePercent]).toEqual([null, null, null, null]);
    }
  });
});

describe("computeMetrics — 자산 대비", () => {
  it("자산 ÷ 월평균 지출 = 버틸 수 있는 개월 수", () => {
    const m = computeMetrics(analysis(), { monthlyIncome: null, assets: 20_000_000 });
    expect(m).toMatchObject({ assets: 20_000_000, assetsCoverMonths: 16, coverBasis: "월평균 지출" });
  });
  it("소수 첫째 자리까지 반올림", () => {
    const m = computeMetrics(analysis(), { monthlyIncome: null, assets: 10_000_000 });
    expect(m.assetsCoverMonths).toBe(8); // 10,000,000 / 1,250,000
    expect(computeMetrics(analysis(), { monthlyIncome: null, assets: 12_345_678 }).assetsCoverMonths).toBe(9.9);
  });
  it("완료된 달이 없으면 이번 달 월말 예상 지출을 기준으로 하고 그 사실을 표시한다", () => {
    const m = computeMetrics(analysis({ trend: [t("2026-12", 400_000)] }), { monthlyIncome: null, assets: 5_000_000 });
    expect(m).toMatchObject({ assetsCoverMonths: 5, coverBasis: "이번 달 예상 지출" });
  });
  it("지출 기준이 전혀 없으면(0원) 계산하지 않는다", () => {
    const m = computeMetrics(analysis({ projectedTotal: 0, trend: [t("2026-12", 0)] }), { monthlyIncome: null, assets: 5_000_000 });
    expect(m.assetsCoverMonths).toBeNull();
    expect(m.coverBasis).toBeNull();
  });
  it("자산을 모르거나 0 이하면 null", () => {
    for (const assets of [null, 0, -1]) expect(computeMetrics(analysis(), { monthlyIncome: null, assets }).assetsCoverMonths).toBeNull();
  });
});

describe("computeMetrics — 고정비 비중", () => {
  it("이번 달 고정비 ÷ 총지출", () => {
    expect(computeMetrics(analysis(), none).fixedCostSharePercent).toBe(25);
  });
  it("총지출이 0 이면 null", () => {
    expect(computeMetrics(analysis({ summary: { month: "2026-12", total: 0, fixed: 0, variable: 0, count: 0 } }), none).fixedCostSharePercent).toBeNull();
  });
});

describe("buildFinanceContext", () => {
  const cat = (i: number) => ({ categoryId: `c${i}`, name: `카테고리${i}`, color: "#000", amount: 1000 * (10 - i), prevAmount: 500, share: 12.345, change: i === 0 ? null : 99.6, count: 1 });
  const ctx = {
    wishlist: [{ itemName: "에어팟", price: 290000 }],
    analysis: {
      month: "2026-12",
      isCurrentMonth: true,
      dayOfMonth: 5,
      daysInMonth: 31,
      hasSample: true,
      summary: { month: "2026-12", total: 400_000, fixed: 100_000, variable: 300_000, count: 5 },
      previous: { month: "2026-11", total: 1_500_000, fixed: 200_000, variable: 1_300_000, count: 9 },
      prevSamePeriod: 300_000,
      change: 33.333,
      projectedTotal: 1_000_000,
      categories: Array.from({ length: 12 }, (_, i) => cat(i)),
      trend: [{ month: "2026-12", total: 400_000, fixed: 100_000, variable: 300_000, count: 5 }],
      topMerchants: [{ merchant: "스타벅스", amount: 50_000, count: 5 }],
      subscriptions: { count: 2, monthlyTotal: 30_000, items: [{ name: "넷플릭스", monthly: 17_000, lastUsedAt: null, category: "구독" }], findings: [{ kind: "UNUSED", title: "t", description: "긴 설명", subscriptionIds: ["x"], monthlySaving: 10_000 }] },
      overspends: [{ categoryId: null, name: "식비", amount: 200_000, baseline: 100_000, excess: 100_000, ratio: 2 }],
      savings: { subscription: 10_000, spending: 50_000, total: 60_000 },
      goal: { targetAmount: 1_500_000, spent: 400_000, remaining: 1_100_000, usedRate: 26.67, projectedRate: 66.6 },
    },
  };
  const out = buildFinanceContext(ctx as never);

  it("카테고리는 상위 8개만, 변화율·비중은 반올림해서 보낸다", () => {
    expect(out.categories).toHaveLength(8);
    expect(out.categories[1]).toMatchObject({ changePercent: 100, sharePercent: 12.3 });
    expect(out.categories[0].changePercent).toBeNull();
  });
  it("진행 중인 달 비교용 값과 샘플 데이터 여부를 포함한다", () => {
    expect(out).toMatchObject({ isCurrentMonth: true, containsSampleData: true, prevSamePeriodTotal: 300_000, changePercentVsPrevSamePeriod: 33.3 });
    expect(out.thisMonth.projectedTotal).toBe(1_000_000);
    expect(out.budgetGoal).toEqual({ target: 1_500_000, spent: 400_000, usedPercent: 27, projectedUsePercent: 67 });
  });
  it("구독 점검 항목은 제목·절약액만 보낸다 (긴 설명·내부 id 제외)", () => {
    expect(out.subscriptions.issues).toEqual([{ title: "t", monthlySaving: 10_000 }]);
  });
  it("거래 원본(날짜별 목록)이나 개인 식별 정보는 포함하지 않는다", () => {
    const json = JSON.stringify(out);
    expect(json).not.toContain("subscriptionIds");
    expect(json).not.toContain("userId");
    expect(out.wishlist).toEqual([{ itemName: "에어팟", price: 290000 }]);
  });
});
