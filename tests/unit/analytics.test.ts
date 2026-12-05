import { describe, expect, it } from "vitest";
import {
  categoryStats,
  dailyCumulative,
  detectOverspend,
  estimateSavings,
  monthlyTrend,
  pctChange,
  projectMonthTotal,
  subscriptionMonthlyTotal,
  summarizeMonth,
  topMerchants,
  type TxLike,
} from "@/lib/analytics";
import { parseDateKey } from "@/lib/dates";

const CATS = {
  food: { id: "c-food", name: "식비", color: "#f97316" },
  cafe: { id: "c-cafe", name: "카페", color: "#a16207" },
  rent: { id: "c-rent", name: "주거", color: "#6366f1" },
};

function tx(date: string, amount: number, cat: keyof typeof CATS | null, over: Partial<TxLike> = {}): TxLike {
  const c = cat ? CATS[cat] : null;
  return {
    date: parseDateKey(date)!,
    amount,
    type: "VARIABLE",
    merchant: "상점",
    categoryId: c?.id ?? null,
    categoryName: c?.name ?? null,
    categoryColor: c?.color ?? null,
    ...over,
  };
}

describe("pctChange", () => {
  it("증감률(%)", () => {
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(50, 100)).toBe(-50);
  });
  it("비교 대상이 0 이하이면 null", () => {
    expect(pctChange(100, 0)).toBeNull();
    expect(pctChange(100, -5)).toBeNull();
  });
});

describe("summarizeMonth", () => {
  const txs = [tx("2026-12-01", 1000, "food"), tx("2026-12-15", 550000, "rent", { type: "FIXED" }), tx("2026-11-30", 7777, "food")];
  it("해당 월만 고정/변동으로 합산한다", () => {
    expect(summarizeMonth(txs, "2026-12")).toEqual({ month: "2026-12", total: 551000, fixed: 550000, variable: 1000, count: 2 });
  });
  it("데이터가 없는 달은 0", () => {
    expect(summarizeMonth(txs, "2026-01")).toEqual({ month: "2026-01", total: 0, fixed: 0, variable: 0, count: 0 });
  });
});

describe("categoryStats", () => {
  const txs = [
    tx("2026-12-02", 30000, "food"),
    tx("2026-12-03", 10000, "cafe"),
    tx("2026-12-04", 10000, null),
    tx("2026-11-02", 20000, "food"),
    tx("2026-11-03", 5000, "rent"), // 지난달에만 있는 카테고리
    tx("2026-10-02", 99999, "food"), // 범위 밖
  ];
  const stats = categoryStats(txs, "2026-12");
  const by = (n: string) => stats.find((s) => s.name === n)!;

  it("금액 내림차순으로 정렬한다", () => {
    expect(stats.map((s) => s.name)).toEqual(["식비", "카페", "미분류", "주거"]);
  });
  it("비중(%)의 합은 100 이고 전월 비교가 계산된다", () => {
    const shareSum = stats.reduce((s, c) => s + c.share, 0);
    expect(shareSum).toBeCloseTo(100, 5);
    expect(by("식비")).toMatchObject({ amount: 30000, prevAmount: 20000, change: 50, count: 1 });
    expect(by("식비").share).toBeCloseTo(60, 5);
  });
  it("이번 달에 없고 지난달에만 있는 카테고리는 금액 0 으로 포함된다", () => {
    expect(by("주거")).toMatchObject({ amount: 0, prevAmount: 5000, share: 0, change: -100 });
  });
  it("지난달 데이터가 없으면 change 는 null, 미분류는 기본 색상", () => {
    expect(by("카페").change).toBeNull();
    expect(by("미분류").color).toBe("#94a3b8");
  });
});

describe("monthlyTrend", () => {
  it("오래된 달부터 n 개월을 반환한다", () => {
    const t = monthlyTrend([tx("2026-12-01", 100, "food"), tx("2026-10-01", 50, "food")], "2026-12", 4);
    expect(t.map((x) => x.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(t.map((x) => x.total)).toEqual([0, 50, 0, 100]);
  });
});

describe("dailyCumulative", () => {
  const txs = [tx("2026-12-01", 100, "food"), tx("2026-12-03", 200, "food"), tx("2026-11-02", 50, "food"), tx("2026-11-30", 25, "food")];
  const rows = dailyCumulative(txs, "2026-12", 3);
  it("일자별 누적 합계를 계산한다", () => {
    expect(rows[0]).toEqual({ day: 1, current: 100, previous: 0 });
    expect(rows[2]).toEqual({ day: 3, current: 300, previous: 50 });
    expect(rows.at(-1)?.previous).toBe(75);
  });
  it("오늘 이후 일자의 이번 달 값은 null (선이 끊기도록)", () => {
    expect(rows[3].current).toBeNull();
    expect(rows[2].current).not.toBeNull();
  });
  it("길이는 두 달 중 더 긴 달의 일수", () => {
    expect(rows).toHaveLength(31);
  });
});

describe("topMerchants", () => {
  it("이번 달 사용처별 합계 상위 n 개", () => {
    const txs = [
      tx("2026-12-01", 5000, "cafe", { merchant: "스타벅스" }),
      tx("2026-12-02", 5000, "cafe", { merchant: "스타벅스 " }),
      tx("2026-12-03", 30000, "food", { merchant: "배달의민족" }),
      tx("2026-11-03", 999999, "food", { merchant: "지난달 가게" }),
    ];
    expect(topMerchants(txs, "2026-12", 2)).toEqual([
      { merchant: "배달의민족", amount: 30000, count: 1 },
      { merchant: "스타벅스", amount: 10000, count: 2 },
    ]);
  });
});

describe("detectOverspend", () => {
  const history = (amount: number, cat: keyof typeof CATS = "food") => ["2026-09-10", "2026-10-10", "2026-11-10"].map((d) => tx(d, amount, cat));

  it("직전 3개월 평균 대비 20% 이상, 1만원 이상 늘면 과다 지출", () => {
    const r = detectOverspend([...history(100000), tx("2026-12-05", 150000, "food")], "2026-12");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: "식비", amount: 150000, baseline: 100000, excess: 50000 });
    expect(r[0].ratio).toBeCloseTo(1.5);
  });
  it("20% 미만 증가는 제외", () => {
    expect(detectOverspend([...history(100000), tx("2026-12-05", 119000, "food")], "2026-12")).toEqual([]);
  });
  it("초과액이 1만원 미만이면 제외 (소액 변동 노이즈)", () => {
    expect(detectOverspend([...history(20000), tx("2026-12-05", 25000, "food")], "2026-12")).toEqual([]);
  });
  it("고정비는 대상이 아니다", () => {
    const fixed = (d: string, a: number) => tx(d, a, "rent", { type: "FIXED" });
    expect(detectOverspend([fixed("2026-10-01", 500000), fixed("2026-11-01", 500000), fixed("2026-12-01", 900000)], "2026-12")).toEqual([]);
  });
  it("비교할 과거 데이터가 없으면 빈 배열", () => {
    expect(detectOverspend([tx("2026-12-05", 150000, "food")], "2026-12")).toEqual([]);
  });
  it("데이터가 있는 달만으로 평균을 낸다", () => {
    // 11월 한 달만 데이터: 평균 = 100000 (3 으로 나누지 않는다)
    const r = detectOverspend([tx("2026-11-10", 100000, "food"), tx("2026-12-05", 130000, "food")], "2026-12");
    expect(r[0]?.baseline).toBe(100000);
  });
  it("초과액 큰 순으로 정렬", () => {
    const txs = [...history(100000, "food"), ...history(50000, "cafe"), tx("2026-12-01", 130000, "food"), tx("2026-12-01", 100000, "cafe")];
    expect(detectOverspend(txs, "2026-12").map((o) => o.name)).toEqual(["카페", "식비"]);
  });
});

describe("estimateSavings / projectMonthTotal / subscriptionMonthlyTotal", () => {
  it("구독 정리 + 과다 지출분의 절반", () => {
    const s = estimateSavings(
      [{ kind: "UNUSED", title: "", description: "", subscriptionIds: [], monthlySaving: 10000 }],
      [{ categoryId: null, name: "식비", amount: 0, baseline: 0, excess: 30000, ratio: 2 }],
    );
    expect(s).toEqual({ subscription: 10000, spending: 15000, total: 25000 });
  });
  it("월말 예상: 고정비는 그대로, 변동비는 일평균으로 연장", () => {
    const summary = { month: "2026-12", total: 150000, fixed: 100000, variable: 50000, count: 3 };
    expect(projectMonthTotal(summary, 10, 30)).toBe(250000);
    expect(projectMonthTotal(summary, 0, 30)).toBe(150000);
  });
  it("활성 구독만 월 환산 합산", () => {
    expect(
      subscriptionMonthlyTotal([
        { amount: 10000, cycle: "MONTHLY", isActive: true },
        { amount: 120000, cycle: "YEARLY", isActive: true },
        { amount: 99999, cycle: "MONTHLY", isActive: false },
      ]),
    ).toBe(20000);
  });
});
