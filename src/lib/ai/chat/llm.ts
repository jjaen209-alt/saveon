import "server-only";
/**
 * 소비 상담 챗봇 - LLM 호출부 (LangChain)
 *
 * ┌─ 이 파일에서 배우는 LangChain 개념 ───────────────────────────────────────────────┐
 * │ ChatAnthropic        Claude 를 LangChain 의 '채팅 모델' 인터페이스로 감싼 것              │
 * │ ChatPromptTemplate   변수({system} 등)가 들어가는 프롬프트 틀                          │
 * │ MessagesPlaceholder  대화 기록(메시지 배열)을 프롬프트 중간에 끼워 넣는 자리             │
 * │ JsonOutputParser     LLM 의 텍스트 답변에서 JSON 을 꺼내 객체로 만드는 파서              │
 * │ .pipe()  (LCEL)      프롬프트 → 모델 → 파서를 파이프처럼 이어 붙인 '체인'               │
 * └──────────────────────────────────────────────────────────────────────────────────┘
 *
 * 흐름:  prompt.pipe(model).pipe(parser)  →  .invoke(변수들)  →  객체  →  Zod 로 검증
 */
import { ChatAnthropic } from "@langchain/anthropic";
import { ChatPromptTemplate, MessagesPlaceholder } from "@langchain/core/prompts";
import { JsonOutputParser, OutputParserException } from "@langchain/core/output_parsers";
import type { BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { ApiError } from "@/lib/api";
import { AI_MODEL } from "@/lib/ai/claude";
import { purchaseAnalysisSchema, type PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import { PURCHASE_SYSTEM_PROMPT, buildPurchaseContext } from "@/lib/ai/purchase";
import { FINANCE_SYSTEM_PROMPT, buildFinanceContext } from "@/lib/ai/finance";
import { classifySchema, OutputValidationError, type AnalyzeInput, type AnswerInput, type ClassifyResult, type ChatLLM } from "@/lib/ai/chat/types";

type Effort = "low" | "medium" | "high";

/** 1) 모델 만들기 — 단계마다 쓸 토큰 수와 '생각의 깊이(effort)'를 다르게 준다 */
function getChatModel(opts: { maxTokens: number; effort: Effort }) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ApiError(503, "AI 분석이 설정되지 않았습니다. 서버의 ANTHROPIC_API_KEY 환경 변수를 확인해주세요.");
  }
  return new ChatAnthropic({
    model: AI_MODEL,
    apiKey: process.env.ANTHROPIC_API_KEY,
    maxTokens: opts.maxTokens,
    maxRetries: 2,
    outputConfig: { effort: opts.effort },
  });
}

/** 2) 프롬프트 틀 — 긴 지시문은 {system} 변수로 넣는다(변수 값은 템플릿으로 다시 해석되지 않아 중괄호가 안전) */
const promptTemplate = ChatPromptTemplate.fromMessages([
  ["system", "{system}"],
  new MessagesPlaceholder("history"), // 대화 기록이 여기에 들어간다
  ["human", "{task}"],
]);

/** Zod 스키마 → LLM 에게 보여줄 JSON Schema 문장 */
function formatInstructions(schema: z.ZodType) {
  return `반드시 아래 JSON Schema 를 따르는 JSON 객체 하나만 출력하세요. 설명 문장이나 코드블록 표시는 쓰지 마세요.\n${JSON.stringify(z.toJSONSchema(schema))}`;
}

/**
 * 3) 체인 실행: 프롬프트 → 모델 → JsonOutputParser → Zod 검증.
 *    LLM 이 JSON 이 아니거나 스키마에 안 맞으면 OutputValidationError (그래프가 재시도할 수 있게)
 */
async function invokeJson<S extends z.ZodType>(
  schema: S,
  args: { system: string; history: BaseMessage[]; task: string; maxTokens: number; effort: Effort },
): Promise<z.infer<S>> {
  const chain = promptTemplate.pipe(getChatModel(args)).pipe(new JsonOutputParser());
  let raw: unknown;
  try {
    raw = await chain.invoke({ system: `${args.system}\n\n${formatInstructions(schema)}`, history: args.history, task: args.task });
  } catch (e) {
    if (e instanceof OutputParserException) throw new OutputValidationError(`JSON 형식이 아님: ${e.message.slice(0, 120)}`);
    throw e; // 네트워크·인증·한도 오류는 그대로 올려보낸다(재시도해도 소용없음)
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new OutputValidationError(`스키마 불일치: ${parsed.error.issues[0]?.message ?? ""}`);
  return parsed.data;
}

const CLASSIFY_SYSTEM = `당신은 Saveon 소비 상담 챗봇의 '이해 단계'입니다. 대화 전체를 읽고 사용자의 마지막 메시지를 분류하고, 대화에서 정보를 뽑아 JSON 으로만 답합니다.

intent 기준:
- new_purchase: 특정 물건·서비스(생활용품, 전자기기, 옷 등)를 살지 말지 묻거나, 앞선 구매 문의의 조건(가격·상품·이유)을 바꾸거나 보충하는 말 ("그럼 20만원이면?", "가격은 12만원이야" 포함)
- spending: 사용자의 소비·지출·예산·구독·절약·저축에 대한 일반 상담, 월급이나 자산과 소비를 비교하는 질문 ("이번 달 얼마 썼어?", "지난달이랑 비교해줘", "구독 뭐 줄일까?", "월급 대비 지출 괜찮아?", "자산 3천만원인데 월 지출 기준으로 몇 달 버텨?"). 월급·자산 같은 정보를 알려주는 말도 소비 상담 대화 중이면 spending. 주식·코인·펀드·대출 등 투자나 금융상품에 대한 질문도 new_purchase 가 아니라 spending 입니다(답변 단계에서 투자 조언은 하지 않고 소비 관점만 안내합니다)
- followup: 방금 보여준 구매 분석 카드(<last_analysis>)를 설명해 달라거나 더 묻는 말 ("왜 보류야?", "대안은 뭐야?"). 소비 현황에 대한 질문은 followup 이 아니라 spending
- offtopic: 소비·재무 상담과 무관한 말 (인사만 하는 경우 포함. 인사와 상담 질문이 함께 있으면 그 질문의 intent)

slots 규칙:
- 대화 전체에서 가장 최근에 확정된 값을 채웁니다. 이전 턴에서 말한 값도 유지하세요.
- 금액은 원 단위 정수입니다(29만원=290000, 3천만원=30000000). 월급·자산·상품 가격을 서로 혼동하지 마세요.
- assets 는 사용자가 말한 보유 자산을 모두 더한 합계입니다(예금 500만원+주식 300만원=8000000). 대출·빚은 포함하지 않습니다. 말하지 않았으면 null 입니다.
- 상품명이나 가격을 모르면 null 입니다. 지어내지 마세요. (intent 가 spending 이면 비어 있어도 됩니다)
- question: intent 가 new_purchase 이고 상품명 또는 가격이 비었을 때만, 사용자에게 물을 짧은 한 문장을 쓰세요(한 번에 한 가지, 친근한 존댓말). 그 외에는 null.`;

const FOLLOWUP_SYSTEM = `당신은 Saveon 구매 상담 챗봇입니다. 사용자가 방금 받은 구매 타당성 분석에 대해 질문했습니다.
<last_analysis> 안의 분석 결과만 근거로 답하세요. 새로운 사실이나 숫자를 지어내지 마세요.
- 친근한 존댓말로 5문장 이내, 핵심부터 답합니다.
- 조건이 바뀌면 결론도 달라질 수 있다는 점이 필요하면 말해주고, 새 조건(가격·상품 변경)으로 다시 분석하고 싶다면 그 조건을 말해 달라고 안내하세요.
- 일반 텍스트로만 답하세요(JSON·마크다운 표 금지).`;

/** 마지막 분석을 LLM 에 보여줄 때 쓰는 요약 */
function briefAnalysis(a: PurchaseAnalysisResult) {
  return JSON.stringify(a);
}

/** 모델 응답(문자열 또는 블록 배열)에서 텍스트만 꺼내기 */
function textOf(m: { content: unknown }): string {
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) return m.content.map((b) => (b && typeof b === "object" && "text" in b ? String((b as { text: unknown }).text) : "")).join("");
  return "";
}

/** 실제 구현체 — 그래프(graph.ts)는 이 인터페이스(ChatLLM)만 알고, 구현은 모른다 */
export function createChatLLM(): ChatLLM {
  return {
    /** [이해] 의도 분류 + 정보(슬롯) 추출 + 되물을 질문까지 한 번의 호출로 */
    async classify({ messages, lastAnalysis }): Promise<ClassifyResult> {
      const last = lastAnalysis ? `\n\n<last_analysis>\n${briefAnalysis(lastAnalysis)}\n</last_analysis>\n(방금 사용자에게 보여준 분석입니다)` : "\n\n(아직 분석 결과가 없는 대화입니다. followup 은 불가능합니다)";
      return invokeJson(classifySchema, {
        system: CLASSIFY_SYSTEM,
        history: messages,
        task: `위 대화를 분석해 JSON 으로만 답하세요.${last}`,
        maxTokens: 700,
        effort: "low",
      });
    },

    /** [분석] 소비 데이터 + 구매 정보 + 대화를 보고 타당성 분석 JSON 생성 */
    async analyze({ messages, slots, context }: AnalyzeInput): Promise<PurchaseAnalysisResult> {
      const transcript = messages.map((m) => `${m.getType() === "human" ? "사용자" : "챗봇"}: ${textOf(m)}`).join("\n");
      return invokeJson(purchaseAnalysisSchema, {
        system: PURCHASE_SYSTEM_PROMPT,
        history: [], // 대화는 아래 task 안의 <conversation> 으로 한 번에 전달한다
        task: `<spending_data>\n${JSON.stringify(buildPurchaseContext(context))}\n</spending_data>\n\n<slots>\n${JSON.stringify(slots)}\n</slots>\n\n<conversation>\n${transcript}\n</conversation>\n\n위 구매 문의를 분석해 JSON 으로 답해주세요.`,
        maxTokens: 6000,
        effort: "medium",
      });
    },

    /** [후속 질문] 이미 나온 분석 결과를 근거로 짧게 답변 (JSON 이 아닌 일반 텍스트) */
    async followup({ messages, lastAnalysis }): Promise<string> {
      const chain = promptTemplate.pipe(getChatModel({ maxTokens: 800, effort: "low" }));
      const res = await chain.invoke({
        system: FOLLOWUP_SYSTEM,
        history: messages,
        task: `<last_analysis>\n${briefAnalysis(lastAnalysis)}\n</last_analysis>\n\n위 분석을 근거로 사용자의 마지막 질문에 답해주세요.`,
      });
      const text = textOf(res).trim();
      if (!text) throw new OutputValidationError("빈 답변");
      return text;
    },

    /** [소비 상담] 소비 데이터 + 코드로 계산한 지표(metrics)를 근거로 자유 형식 답변 */
    async answer({ messages, slots, context, metrics, profile }: AnswerInput): Promise<string> {
      const chain = promptTemplate.pipe(getChatModel({ maxTokens: 1500, effort: "medium" }));
      const res = await chain.invoke({
        system: FINANCE_SYSTEM_PROMPT,
        history: messages,
        task: `<spending_data>
${JSON.stringify(buildFinanceContext(context, profile))}
</spending_data>

<metrics>
${JSON.stringify(metrics)}
</metrics>

<slots>
${JSON.stringify(slots)}
</slots>

위 대화의 마지막 질문에 답해주세요.`,
      });
      const text = textOf(res).trim();
      if (!text) throw new OutputValidationError("빈 답변");
      return text;
    },
  };
}
