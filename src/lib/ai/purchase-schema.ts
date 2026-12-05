import { z } from "zod";

// 구매 타당성 분석 결과 스키마 (Claude 구조화 출력 + 서버 검증 + 화면 타입으로 공용)
const scored = z.object({
  score: z.number().int().min(1).max(5).describe("1(매우 낮음)~5(매우 높음)"),
  comment: z.string().describe("근거를 담은 1~2문장"),
});

export const purchaseAnalysisSchema = z.object({
  itemName: z.string().describe("구매하려는 상품명 (간결하게)"),
  price: z.number().nullable().describe("입력에서 파악한 가격(원, 정수). 알 수 없으면 null"),
  verdict: z.enum(["구매 추천", "보류", "구매 비추천"]),
  summary: z.string().describe("결론을 한두 문장으로. 친근한 존댓말"),
  necessity: scored.describe("구매 필요성"),
  valueForMoney: scored.describe("가격 대비 가치"),
  budgetImpact: z.object({
    level: z.enum(["부담 적음", "보통", "부담 큼"]),
    comment: z.string().describe("이번 달 지출·예산·월급 대비 부담을 구체적인 숫자와 함께"),
    percentOfMonthlySpending: z.number().nullable().describe("가격이 이번 달 예상 지출에서 차지하는 비율(%). 모르면 null"),
  }),
  duplication: z.object({
    level: z.enum(["낮음", "중간", "높음", "알 수 없음"]),
    comment: z.string().describe("이미 가진 제품이나 구매 예정 목록과 겹치는지"),
  }),
  priority: z.object({
    level: z.enum(["높음", "보통", "낮음"]),
    comment: z.string(),
  }),
  considerations: z.array(z.string()).describe("구매 전 확인할 점 3~5개"),
  alternatives: z.array(z.string()).describe("더 저렴하거나 현명한 대안. 없으면 빈 배열"),
  suggestedWaitDays: z.number().int().nullable().describe("보류라면 며칠 더 고민하길 권하는지, 아니면 null"),
});

export type PurchaseAnalysisResult = z.infer<typeof purchaseAnalysisSchema>;

export const MAX_PURCHASE_INPUT = 500;
