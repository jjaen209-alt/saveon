import { z } from "zod";

// Claude 구조화 출력 스키마 (클라이언트 화면에서도 타입으로 재사용)
export const aiAnalysisSchema = z.object({
  headline: z.string().describe("이번 달 소비를 한 문장으로 요약한 제목 (40자 이내)"),
  summary: z.string().describe("월별 소비 패턴 분석 2~4문장"),
  patterns: z
    .array(z.object({ title: z.string(), detail: z.string() }))
    .describe("눈에 띄는 소비 패턴 2~4개"),
  overspending: z
    .array(
      z.object({
        category: z.string(),
        amount: z.number().describe("이번 달 해당 카테고리 지출(원)"),
        reason: z.string().describe("과도하다고 본 근거 (평소 대비 등)"),
        suggestion: z.string(),
      }),
    )
    .describe("과도한 지출 항목. 근거가 없으면 빈 배열"),
  subscriptionsToCancel: z
    .array(
      z.object({
        name: z.string(),
        monthlyCost: z.number(),
        reason: z.string(),
      }),
    )
    .describe("해지·정리를 추천하는 구독. 근거가 없으면 빈 배열"),
  actions: z
    .array(
      z.object({
        title: z.string(),
        detail: z.string().describe("구체적인 실천 방법"),
        expectedMonthlySaving: z.number().describe("예상 월 절약액(원), 정수"),
        difficulty: z.enum(["쉬움", "보통", "어려움"]),
      }),
    )
    .describe("실천 가능한 절약 방법 3~5개, 절약액이 큰 순서"),
  estimatedMonthlySaving: z.number().describe("actions 를 모두 실천했을 때 예상 월 절약액(원), 정수"),
  goalComment: z.string().describe("예산 목표 대비 코멘트. 목표가 없으면 목표 설정 제안"),
});

export type AiAnalysis = z.infer<typeof aiAnalysisSchema>;
