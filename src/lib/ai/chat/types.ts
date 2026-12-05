/**
 * 소비 상담 챗봇 - 공용 타입과 스키마
 *
 * [학습 포인트] Zod 스키마 하나로 세 가지를 해결한다
 *   1) LLM 에게 "이 모양의 JSON 으로 답해라" 라고 알려주는 설명(JSON Schema)
 *   2) LLM 이 돌려준 JSON 이 실제로 그 모양인지 검증
 *   3) TypeScript 타입
 */
import { z } from "zod";
import type { BaseMessage } from "@langchain/core/messages";
import type { PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import type { PurchaseContext } from "@/lib/ai/purchase";
import type { Metrics, SavedProfile } from "@/lib/ai/finance";

/** 사용자의 마지막 메시지가 어떤 종류인지 */
export const INTENTS = ["new_purchase", "spending", "followup", "offtopic"] as const;
export type Intent = (typeof INTENTS)[number];

/** 대화에서 뽑아낸 정보 ("슬롯"): 구매 정보 + 사용자가 밝힌 소득·자산. 모르는 값은 null */
export const slotsSchema = z.object({
  itemName: z.string().nullable().describe("구매하려는 상품명. 아직 모르면 null"),
  price: z.number().nullable().describe("상품 가격(원, 정수). 29만원=290000. 모르면 null"),
  priceUnknown: z.boolean().describe("사용자가 '가격은 모른다/상관없다'고 분명히 밝혔으면 true"),
  reason: z.string().nullable().describe("사려는 이유나 용도"),
  ownedItems: z.string().nullable().describe("이미 가지고 있다고 말한 비슷한 제품"),
  monthlyIncome: z.number().nullable().describe("사용자가 밝힌 월급/월 소득(원). 없으면 null"),
  assets: z.number().nullable().describe("사용자가 밝힌 현재 보유 자산 합계(원). 예금 500만원+적금 300만원=8000000. 없으면 null"),
});
export type Slots = z.infer<typeof slotsSchema>;

/** '이해' 단계(classify)가 LLM 에게 요구하는 출력 */
export const classifySchema = z.object({
  intent: z.enum(INTENTS).describe("new_purchase: 특정 물건을 살지 말지 묻는 구매 문의(조건 변경 포함) / spending: 소비·지출·예산·구독·절약·소득/자산 대비 비교 등 일반 소비 상담 / followup: 방금 받은 구매 분석 카드에 대한 질문 / offtopic: 소비 상담과 무관"),
  slots: slotsSchema,
  question: z.string().nullable().describe("상품명이나 가격이 빠졌을 때 사용자에게 되물을 짧은 한 문장(친근한 존댓말). 필요 없으면 null"),
});
export type ClassifyResult = z.infer<typeof classifySchema>;

/** 분석 노드가 쓰는 입력 */
export type AnalyzeInput = { messages: BaseMessage[]; slots: Slots; context: PurchaseContext };

/**
 * LLM 이 하는 일 3가지를 인터페이스로 분리했다.
 * - 실제 구현: llm.ts (LangChain + Claude)
 * - 테스트 구현: 정해진 값을 돌려주는 가짜(fake) → API 비용 없이 그래프 흐름만 검증
 */
/** 소비 상담 답변 노드의 입력 */
export type AnswerInput = { messages: BaseMessage[]; slots: Slots; context: PurchaseContext; metrics: Metrics; profile: SavedProfile | null };

export interface ChatLLM {
  classify(input: { messages: BaseMessage[]; lastAnalysis: PurchaseAnalysisResult | null }): Promise<ClassifyResult>;
  analyze(input: AnalyzeInput): Promise<PurchaseAnalysisResult>;
  followup(input: { messages: BaseMessage[]; lastAnalysis: PurchaseAnalysisResult }): Promise<string>;
  /** 일반 소비 상담: 소비 데이터 + 코드로 계산한 지표를 근거로 자유 형식 답변 */
  answer(input: AnswerInput): Promise<string>;
}

/** LLM 이 형식에 맞지 않는 답을 계속 내놓았을 때 (그래프의 '재시도 루프'가 이 오류를 받는다) */
export class OutputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutputValidationError";
  }
}

/** 그래프가 바깥세상(DB 등)과 주고받는 것들. 이것도 주입해서 테스트에서 가짜로 바꿀 수 있다 */
export interface GraphDeps {
  llm: ChatLLM;
  /** 소비 요약 + 구매 예정 목록 조회 */
  loadContext(): Promise<PurchaseContext>;
  /** 분석 결과 저장 → 저장된 기록의 id */
  saveAnalysis(input: { analysis: PurchaseAnalysisResult; slots: Slots; inputText: string }): Promise<string>;
}
