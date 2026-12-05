/**
 * 소비 상담 챗봇 - LangGraph 그래프
 *
 * ┌─ 이 파일에서 배우는 LangGraph 개념 ───────────────────────────────────────────────┐
 * │ State (Annotation)   그래프 전체가 공유하는 '작업 메모장'. 노드는 여기서 읽고 여기에 씀    │
 * │ Reducer              같은 칸에 값이 또 들어올 때 합치는 규칙 (덮어쓰기 / 이어 붙이기)      │
 * │ Node                 상태를 받아 '바꿀 부분만' 돌려주는 함수 (LLM 호출, DB 조회 등)         │
 * │ Edge                 노드 → 노드 연결. START 에서 시작해 END 에서 끝남                  │
 * │ Conditional Edge     상태를 보고 다음에 갈 노드를 고르는 분기 (if 문 역할)               │
 * │ Cycle (루프)         analyze 가 실패하면 다시 analyze 로 돌아가는 재시도                 │
 * └──────────────────────────────────────────────────────────────────────────────────┘
 *
 *                       ┌──── offtopic ───────────────────────────────┐
 *                       │                                             │
 *   START → classify ───┼──── followup (구매 분석 카드에 대한 질문) ───┤
 *                       │                                             │
 *                       ├──── ask (구매 정보 부족: 되묻기) ───────────┤
 *                       │                                             ├→ END
 *                       └─ load_context ─┬→ analyze ──┬→ save ────────┤   ← 구매 상담
 *                                        │     ▲      │               │
 *                                        │     └──────┤ (형식 오류면 재시도)
 *                                        │            └→ fail ────────┤
 *                                        └→ compute_metrics → answer ──┘   ← 소비·자산 상담
 *
 * 노드가 바깥세상(LLM·DB)과 만나는 부분은 deps 로 주입한다. 그래서 테스트에서는 가짜 deps 로
 * 'API 비용 없이' 분기·루프가 맞게 동작하는지만 따로 검증할 수 있다.
 */
import { Annotation, END, START, StateGraph, messagesStateReducer } from "@langchain/langgraph";
import type { BaseMessage } from "@langchain/core/messages";
import { extractKrwPrice, type PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import type { PurchaseContext } from "@/lib/ai/purchase";
import type { Metrics, SavedProfile } from "@/lib/ai/finance";
import { computeMetrics } from "@/lib/ai/finance";
import { OutputValidationError, type GraphDeps, type Intent, type Slots } from "@/lib/ai/chat/types";
import { won } from "@/lib/format";

/** 분석 형식 오류 시 최대 시도 횟수 (첫 시도 포함) */
export const MAX_ANALYZE_ATTEMPTS = 2;

/** '덮어쓰기' 규칙: 새 값이 들어오면 옛 값을 버린다 */
const lastValue = <T>(initial: T) => Annotation<T>({ reducer: (_old, next) => next, default: () => initial });

/** ── State: 그래프의 작업 메모장 ── */
export const ChatGraphState = Annotation.Root({
  // 입력
  messages: Annotation<BaseMessage[]>({ reducer: messagesStateReducer, default: () => [] }), // 대화 기록
  lastAnalysis: lastValue<PurchaseAnalysisResult | null>(null), // 이 대화방의 직전 분석 결과 (후속 질문용)
  profile: lastValue<SavedProfile | null>(null), // 설정에 저장된 소득·자산 (없으면 null)

  // 작업 중 메모
  intent: lastValue<Intent | null>(null),
  slots: lastValue<Slots | null>(null),
  question: lastValue<string | null>(null),
  context: lastValue<PurchaseContext | null>(null),
  metrics: lastValue<Metrics | null>(null), // 코드로 계산한 소비·자산 지표 (소비 상담용)
  attempts: lastValue<number>(0),
  analysis: lastValue<PurchaseAnalysisResult | null>(null),

  // 출력
  reply: lastValue<string>(""), // 사용자에게 보여줄 답변
  purchaseId: lastValue<string | null>(null), // 저장된 분석 기록 id (카드로 보여줌)

  // '이어 붙이기' 규칙: 지나간 노드를 기록 (학습·디버깅용)
  trace: Annotation<string[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
});
export type ChatGraphStateType = typeof ChatGraphState.State;

const lastUserText = (messages: BaseMessage[]): string => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() === "human") return typeof m.content === "string" ? m.content : "";
  }
  return "";
};

/** 분석에 꼭 필요한 정보 중 비어 있는 것 (상품명, 가격) */
export function missingSlots(slots: Slots): ("itemName" | "price")[] {
  const missing: ("itemName" | "price")[] = [];
  if (!slots.itemName) missing.push("itemName");
  if (slots.price == null && !slots.priceUnknown) missing.push("price");
  return missing;
}

function defaultQuestion(missing: ("itemName" | "price")[]): string {
  if (missing.includes("itemName") && missing.includes("price")) return "어떤 물건을 얼마 정도에 사고 싶으신가요?";
  if (missing.includes("itemName")) return "어떤 물건을 사고 싶으신지 알려주세요.";
  return "가격은 대략 얼마인가요? 잘 모르시면 '모르겠어'라고 답해주셔도 돼요.";
}

const OFFTOPIC_REPLY =
  "저는 소비 상담을 도와드리는 챗봇이에요 😊 이번 달 지출 현황, 지난달과 비교, 구독·절약 방법, 월급이나 자산 대비 소비, 사고 싶은 물건이 괜찮은지까지 편하게 물어보세요. 예: \"이번 달 지난달보다 얼마나 더 썼어?\" 또는 \"에어팟 프로 29만원 사도 될까?\"";

const FAIL_REPLY = "죄송해요, 분석 결과를 정리하는 데 문제가 생겼어요. 잠시 후 같은 내용을 다시 한 번 말씀해 주시겠어요?";

/** 그래프 만들기. 노드(함수)들을 등록하고, 엣지(연결)와 분기를 정의한 뒤 compile() 한다 */
export function buildChatGraph(deps: GraphDeps) {
  const { llm } = deps;

  return (
    new StateGraph(ChatGraphState)
      /** [1] 이해: 마지막 메시지의 의도 분류 + 구매 정보 추출 (LLM 1회) */
      .addNode("classify", async (state) => {
        const result = await llm.classify({ messages: state.messages, lastAnalysis: state.lastAnalysis });
        const slots = { ...result.slots };
        // LLM 이 가격을 놓쳐도 문장에 금액이 하나뿐이면 코드로 보정 (규칙 기반 안전망)
        if (slots.price == null && !slots.priceUnknown) slots.price = extractKrwPrice(lastUserText(state.messages));
        return { intent: result.intent, slots, question: result.question, trace: ["classify"] };
      })

      /** [2a] 되묻기: 상품명/가격이 비었으면 질문하고 이번 턴 종료 (사용자의 다음 답을 기다림) */
      .addNode("ask", async (state) => {
        const missing = state.slots ? missingSlots(state.slots) : (["itemName", "price"] as const).slice();
        return { reply: state.question?.trim() || defaultQuestion(missing), trace: ["ask"] };
      })

      /** [2b] 주제 이탈: LLM 호출 없이 정해진 안내문 (비용 0 — '빠른 경로' 예시) */
      .addNode("offtopic", async () => ({ reply: OFFTOPIC_REPLY, trace: ["offtopic"] }))

      /** [2c] 후속 질문: 직전 분석 결과를 근거로 설명 (LLM 1회) */
      .addNode("followup", async (state) => {
        if (!state.lastAnalysis) return { reply: defaultQuestion(["itemName"]), trace: ["followup(분석 없음)"] };
        const reply = await llm.followup({ messages: state.messages, lastAnalysis: state.lastAnalysis });
        return { reply, trace: ["followup"] };
      })

      /** [3] 소비 데이터 조회: 이번 달 지출·예산·구독·구매 예정 목록 (LLM 없음, DB 조회) */
      .addNode("load_context", async () => ({ context: await deps.loadContext(), trace: ["load_context"] }))

      /** [3a] compute_metrics — 지표 계산: 월평균 지출, 소득 대비 지출 비율, 자산으로 버틸 개월 수 (LLM 없음 — 계산은 코드가 한다) */
      .addNode("compute_metrics", async (state) => ({
        // 대화에서 말한 값이 있으면 그것을, 없으면 설정에 저장된 소득·자산을 쓴다
        metrics: computeMetrics(state.context!.analysis, { monthlyIncome: state.slots?.monthlyIncome ?? null, assets: state.slots?.assets ?? null }, state.profile),
        trace: ["compute_metrics"],
      }))

      /** [3b] 소비 상담 답변: 소비 데이터 + 계산된 지표를 근거로 자유 형식 답변 (LLM 1회) */
      .addNode("answer", async (state) => {
        const reply = await llm.answer({ messages: state.messages, slots: state.slots!, context: state.context!, metrics: state.metrics!, profile: state.profile });
        return { reply, trace: ["answer"] };
      })

      /** [4] 분석: 구조화된 구매 타당성 분석 생성. 형식 오류는 던지지 않고 상태에 기록 → 분기에서 재시도 결정 */
      .addNode("analyze", async (state) => {
        const attempts = state.attempts + 1;
        try {
          // 구매 분석의 '예산 부담' 판단에도 저장된 월 소득을 쓴다 (대화에서 말한 월급이 있으면 그것이 우선)
          const slots = { ...state.slots!, monthlyIncome: state.slots!.monthlyIncome ?? state.profile?.monthlyIncome ?? null };
          const analysis = await llm.analyze({ messages: state.messages, slots, context: state.context! });
          return { analysis, attempts, trace: [`analyze#${attempts}`] };
        } catch (e) {
          if (e instanceof OutputValidationError) return { analysis: null, attempts, trace: [`analyze#${attempts}(형식 오류)`] };
          throw e; // 인증·네트워크 오류 등은 재시도 대상이 아님
        }
      })

      /** [5] 저장 + 답변 문장 만들기 (LLM 없이 템플릿으로 — 일관된 말투와 비용 절약) */
      .addNode("save", async (state) => {
        const analysis = state.analysis!;
        const slots = state.slots!;
        const purchaseId = await deps.saveAnalysis({ analysis, slots, inputText: lastUserText(state.messages) });
        const price = analysis.price ?? slots.price;
        const reply =
          `${analysis.itemName}${price ? ` (${won(price)})` : ""} 분석을 마쳤어요.\n` +
          `판단: ${analysis.verdict}\n${analysis.summary}\n\n` +
          `아래 카드에서 자세한 근거를 확인하고, '구매 예정에 추가'로 저장할 수 있어요. 더 궁금한 점이 있으면 이어서 물어보세요!`;
        return { reply, purchaseId, trace: ["save"] };
      })

      /** [5'] 실패: 재시도 끝에도 형식이 안 맞을 때의 사과 */
      .addNode("fail", async () => ({ reply: FAIL_REPLY, trace: ["fail"] }))

      // ── Edge: 노드 연결 ──
      .addEdge(START, "classify")

      // ── Conditional Edge: classify 결과(상태)를 보고 갈 곳을 고른다 ──
      .addConditionalEdges("classify", routeAfterClassify, ["offtopic", "followup", "ask", "load_context"])

      // ── Conditional Edge: 소비 상담이면 지표 계산 → 답변, 구매 상담이면 분석으로 ──
      .addConditionalEdges("load_context", routeAfterContext, ["compute_metrics", "analyze"])
      .addEdge("compute_metrics", "answer")
      .addEdge("answer", END)

      // ── Cycle: analyze 가 실패하면 자기 자신으로 되돌아가 재시도 ──
      .addConditionalEdges("analyze", routeAfterAnalyze, ["save", "analyze", "fail"])

      .addEdge("ask", END)
      .addEdge("offtopic", END)
      .addEdge("followup", END)
      .addEdge("save", END)
      .addEdge("fail", END)
      .compile()
  );
}

/** classify 다음에 어디로 갈지 */
export function routeAfterClassify(state: ChatGraphStateType): "offtopic" | "followup" | "ask" | "load_context" {
  if (state.intent === "offtopic") return "offtopic";
  if (state.intent === "spending") return "load_context"; // 소비 상담은 상품명·가격이 필요 없음 (모자란 정보는 답변에서 되물음)
  if (state.intent === "followup" && state.lastAnalysis) return "followup"; // 분석 결과가 있을 때만 후속 질문으로 처리
  if (!state.slots || missingSlots(state.slots).length > 0) return "ask";
  return "load_context";
}

/** 소비 데이터를 불러온 뒤: 소비 상담이면 지표 계산 → 답변, 구매 상담이면 분석 */
export function routeAfterContext(state: ChatGraphStateType): "compute_metrics" | "analyze" {
  return state.intent === "spending" ? "compute_metrics" : "analyze";
}

/** analyze 다음에 어디로 갈지 */
export function routeAfterAnalyze(state: ChatGraphStateType): "save" | "analyze" | "fail" {
  if (state.analysis) return "save";
  return state.attempts < MAX_ANALYZE_ATTEMPTS ? "analyze" : "fail";
}

export type ChatGraph = ReturnType<typeof buildChatGraph>;
