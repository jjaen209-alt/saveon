import { describe, expect, it } from "vitest";
import { buildFinanceContext, buildSavedProfile, computeMetrics } from "@/lib/ai/finance";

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

describe("buildSavedProfile", () => {
  const assets = [
    { kind: "CASH", amount: 1_000_000 },
    { kind: "SAVINGS", amount: 4_000_000 },
    { kind: "SAVINGS", amount: 1_000_000 },
    { kind: "INVESTMENT", amount: 3_000_000 },
    { kind: "REAL_ESTATE", amount: 1_000_000 },
  ];
  const p = buildSavedProfile(3_000_000, assets);

  it("총 자산과 같은 종류의 합계·비중(금액 큰 순)을 계산한다", () => {
    expect(p.assetsTotal).toBe(10_000_000);
    expect(p.byKind.map((k) => [k.kind, k.amount, k.sharePercent])).toEqual([
      ["SAVINGS", 5_000_000, 50],
      ["INVESTMENT", 3_000_000, 30],
      ["CASH", 1_000_000, 10],
      ["REAL_ESTATE", 1_000_000, 10],
    ]);
    expect(p.byKind[0].label).toBe("예·적금");
  });
  it("바로 쓸 수 있는 자산(liquid)은 현금·입출금 + 예·적금만", () => {
    expect(p.liquidAssets).toBe(6_000_000);
  });
  it("알 수 없는 종류는 기타로, 자산이 없으면 0", () => {
    expect(buildSavedProfile(null, [{ kind: "WEIRD", amount: 500 }]).byKind[0].kind).toBe("OTHER");
    expect(buildSavedProfile(null, [])).toEqual({ monthlyIncome: null, assetsTotal: 0, liquidAssets: 0, byKind: [] });
  });
});

describe("computeMetrics — 저장된 소득·자산 사용", () => {
  const saved = buildSavedProfile(3_000_000, [
    { kind: "SAVINGS", amount: 15_000_000 },
    { kind: "INVESTMENT", amount: 5_000_000 },
  ]);

  it("대화에서 말한 값이 없으면 저장된 값을 쓰고 출처를 '저장된 정보'로 표시한다", () => {
    const m = computeMetrics(analysis(), none, saved);
    expect(m).toMatchObject({ monthlyIncome: 3_000_000, assets: 20_000_000, assetsCoverMonths: 16, incomeSource: "저장된 정보", assetsSource: "저장된 정보" });
    expect(m.spendingToIncomePercent).toBe(33.3);
  });
  it("대화에서 말한 값이 저장된 값보다 우선하고 출처를 '대화에서 말한 값'으로 표시한다", () => {
    const m = computeMetrics(analysis(), { monthlyIncome: 5_000_000, assets: 10_000_000 }, saved);
    expect(m).toMatchObject({ monthlyIncome: 5_000_000, assets: 10_000_000, assetsCoverMonths: 8, incomeSource: "대화에서 말한 값", assetsSource: "대화에서 말한 값" });
  });
  it("소득만 말하고 자산은 저장된 값을 쓰는 식으로 항목별로 따로 정한다", () => {
    const m = computeMetrics(analysis(), { monthlyIncome: 4_000_000, assets: null }, saved);
    expect([m.incomeSource, m.assetsSource]).toEqual(["대화에서 말한 값", "저장된 정보"]);
  });
  it("저장된 정보도 대화도 없으면 출처는 null", () => {
    const m = computeMetrics(analysis(), none, buildSavedProfile(null, []));
    expect([m.incomeSource, m.assetsSource, m.assets, m.monthlyIncome]).toEqual([null, null, null, null]);
  });
  it("비상금 개월 수 = 현금·예적금 ÷ 월평균 지출 (투자·부동산 제외)", () => {
    expect(computeMetrics(analysis(), none, saved).emergencyFundMonths).toBe(12); // 1,500만원 ÷ 125만원
  });
  it("대화로만 말한 자산은 종류를 모르므로 비상금 개월 수를 계산하지 않는다", () => {
    expect(computeMetrics(analysis(), { monthlyIncome: null, assets: 20_000_000 }, null).emergencyFundMonths).toBeNull();
  });
  it("현금성 자산이 없으면 비상금 개월 수는 null", () => {
    const p = buildSavedProfile(null, [{ kind: "INVESTMENT", amount: 9_000_000 }]);
    expect(computeMetrics(analysis(), none, p).emergencyFundMonths).toBeNull();
  });
});

describe("buildFinanceContext — 저장된 프로필 전달 (개인정보 최소화)", () => {
  const ctx = { wishlist: [], analysis: { month: "2026-12", isCurrentMonth: true, dayOfMonth: 5, daysInMonth: 31, hasSample: false, summary: { month: "2026-12", total: 1, fixed: 0, variable: 1, count: 1 }, previous: { month: "2026-11", total: 0, fixed: 0, variable: 0, count: 0 }, prevSamePeriod: 0, change: null, projectedTotal: 1, categories: [], trend: [], topMerchants: [], subscriptions: { count: 0, monthlyTotal: 0, items: [], findings: [] }, overspends: [], savings: { subscription: 0, spending: 0, total: 0 }, goal: null } };

  it("자산 이름·메모는 보내지 않고 소득과 종류별 합계만 보낸다", () => {
    const p = buildSavedProfile(3_000_000, [{ kind: "SAVINGS", amount: 1_000_000 }]);
    const out = buildFinanceContext(ctx as never, p);
    expect(out.savedProfile).toEqual({ monthlyIncome: 3_000_000, assetsTotal: 1_000_000, liquidAssets: 1_000_000, byKind: p.byKind });
    expect(JSON.stringify(out.savedProfile)).not.toMatch(/name|memo|note/i);
  });
  it("저장된 정보가 없으면 savedProfile 은 null", () => {
    expect(buildFinanceContext(ctx as never, buildSavedProfile(null, [])).savedProfile).toBeNull();
    expect(buildFinanceContext(ctx as never).savedProfile).toBeNull();
  });
});
