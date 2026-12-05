import { describe, expect, it } from "vitest";
import { extractKrwPrice, purchaseAnalysisSchema } from "@/lib/ai/purchase-schema";
import { aiAnalysisSchema } from "@/lib/ai/schema";

describe("extractKrwPrice", () => {
  it.each([
    ["에어팟 프로 2세대 29만원인데 지금 사도 될까?", 290000],
    ["15만원짜리 운동화를 사고 싶은데 기존 운동화가 3개 있어.", 150000],
    ["1,200,000원짜리 모니터", 1200000],
    ["5천원짜리 케이스", 5000],
    ["1.5만원 이어폰", 15000],
    ["15만 원 신발", 150000],
    ["2억 아파트", 200000000],
  ])("%s → %s", (text, price) => {
    expect(extractKrwPrice(text)).toBe(price);
  });
  it("금액 표기가 둘 이상이면(월급+상품 등) 추측하지 않고 null", () => {
    expect(extractKrwPrice("월급 300만원인데 80만원짜리 노트북을 구매해도 괜찮을까?")).toBeNull();
  });
  it("가격이 없으면 null", () => {
    expect(extractKrwPrice("가격은 모르겠지만 신발 사고 싶어")).toBeNull();
  });
});

const validAnalysis = {
  itemName: "에어팟 프로 2세대",
  price: 290000,
  verdict: "보류",
  summary: "조금 더 고민해보세요.",
  necessity: { score: 3, comment: "보통" },
  valueForMoney: { score: 4, comment: "괜찮음" },
  budgetImpact: { level: "보통", comment: "월 지출의 10%", percentOfMonthlySpending: 10.5 },
  duplication: { level: "알 수 없음", comment: "정보 없음" },
  priority: { level: "낮음", comment: "급하지 않음" },
  considerations: ["보증 기간 확인"],
  alternatives: [],
  suggestedWaitDays: 7,
};

describe("purchaseAnalysisSchema", () => {
  it("올바른 응답을 통과시킨다", () => {
    expect(purchaseAnalysisSchema.safeParse(validAnalysis).success).toBe(true);
  });
  it("price·percent·waitDays 는 null 허용", () => {
    const r = purchaseAnalysisSchema.safeParse({ ...validAnalysis, price: null, suggestedWaitDays: null, budgetImpact: { ...validAnalysis.budgetImpact, percentOfMonthlySpending: null } });
    expect(r.success).toBe(true);
  });
  it.each([
    ["판단이 허용 값이 아님", { verdict: "사세요" }],
    ["점수 범위 초과", { necessity: { score: 6, comment: "x" } }],
    ["점수가 정수가 아님", { valueForMoney: { score: 2.5, comment: "x" } }],
    ["부담 단계 오류", { budgetImpact: { level: "엄청", comment: "x", percentOfMonthlySpending: null } }],
    ["필수 필드 누락", { considerations: undefined }],
  ])("거부: %s", (_n, over) => {
    expect(purchaseAnalysisSchema.safeParse({ ...validAnalysis, ...over }).success).toBe(false);
  });
});

describe("aiAnalysisSchema", () => {
  it("난이도는 정해진 값만 허용", () => {
    const base = {
      headline: "h",
      summary: "s",
      patterns: [],
      overspending: [],
      subscriptionsToCancel: [],
      actions: [{ title: "t", detail: "d", expectedMonthlySaving: 1000, difficulty: "쉬움" }],
      estimatedMonthlySaving: 1000,
      goalComment: "g",
    };
    expect(aiAnalysisSchema.safeParse(base).success).toBe(true);
    expect(aiAnalysisSchema.safeParse({ ...base, actions: [{ ...base.actions[0], difficulty: "불가능" }] }).success).toBe(false);
  });
});
