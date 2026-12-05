/**
 * LangGraph 구매 상담 그래프 테스트
 *
 * LLM 과 DB 를 '가짜(fake)'로 바꿔 그래프의 흐름(분기·루프)만 검증한다. API 비용 없음.
 * → 그래프 로직을 배우면서 직접 고쳐 보고 싶을 때 이 테스트가 안전망이 된다.
 */
import { describe, expect, it, vi } from "vitest";
import { HumanMessage } from "@langchain/core/messages";
import { MAX_ANALYZE_ATTEMPTS, buildChatGraph, missingSlots, routeAfterAnalyze, routeAfterClassify, routeAfterContext, type ChatGraphStateType } from "@/lib/ai/chat/graph";
import { OutputValidationError, type AnalyzeInput, type AnswerInput, type ClassifyResult, type GraphDeps, type ChatLLM, type Slots } from "@/lib/ai/chat/types";
import type { PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import { buildSavedProfile, type SavedProfile } from "@/lib/ai/finance";

const slots = (over: Partial<Slots> = {}): Slots => ({ itemName: null, price: null, priceUnknown: false, reason: null, ownedItems: null, monthlyIncome: null, assets: null, ...over });

const ANALYSIS: PurchaseAnalysisResult = {
  itemName: "에어팟 프로 2세대",
  price: 290000,
  verdict: "보류",
  summary: "조금 더 고민해보세요.",
  necessity: { score: 3, comment: "c" },
  valueForMoney: { score: 3, comment: "c" },
  budgetImpact: { level: "보통", comment: "c", percentOfMonthlySpending: 10 },
  duplication: { level: "낮음", comment: "c" },
  priority: { level: "보통", comment: "c" },
  considerations: ["a"],
  alternatives: [],
  suggestedWaitDays: 7,
};

/** 소비 요약 가짜: 완료된 달 2개(10월 100만원, 11월 150만원)와 진행 중인 12월(40만원 / 월말 예상 100만원) */
const FAKE_MONTH = {
  isCurrentMonth: true,
  projectedTotal: 1_000_000,
  summary: { month: "2026-12", total: 400_000, fixed: 100_000, variable: 300_000, count: 5 },
  trend: [
    { month: "2026-10", total: 1_000_000, fixed: 0, variable: 1_000_000, count: 1 },
    { month: "2026-11", total: 1_500_000, fixed: 0, variable: 1_500_000, count: 1 },
    { month: "2026-12", total: 400_000, fixed: 100_000, variable: 300_000, count: 5 },
  ],
};

function setup(classify: Partial<ClassifyResult> & { slots: Slots }) {
  const llm = {
    classify: vi.fn(async (_input: Parameters<ChatLLM["classify"]>[0]) => ({ intent: "new_purchase", question: null, ...classify }) as ClassifyResult),
    analyze: vi.fn(async (_input: AnalyzeInput) => ANALYSIS),
    followup: vi.fn(async (_input: Parameters<ChatLLM["followup"]>[0]) => "후속 답변입니다."),
    answer: vi.fn(async (_input: AnswerInput) => "소비 상담 답변입니다."),
  };
  const deps = {
    llm,
    loadContext: vi.fn(async () => ({ analysis: FAKE_MONTH as never, wishlist: [] })),
    saveAnalysis: vi.fn(async (_input: Parameters<GraphDeps["saveAnalysis"]>[0]) => "purchase-1"),
  } satisfies GraphDeps;
  return { llm, deps, graph: buildChatGraph(deps) };
}

const run = (graph: ReturnType<typeof buildChatGraph>, text: string, lastAnalysis: PurchaseAnalysisResult | null = null, profile: SavedProfile | null = null) =>
  graph.invoke({ messages: [new HumanMessage(text)], lastAnalysis, profile });

describe("정보가 부족하면 되묻는다 (ask)", () => {
  it("상품명이 없으면 LLM 이 만든 질문으로 되묻고, 분석·저장은 하지 않는다", async () => {
    const { graph, llm, deps } = setup({ slots: slots(), question: "어떤 물건을 사고 싶으세요?" });
    const out = await run(graph, "뭐 좀 살까 해");
    expect(out.trace).toEqual(["classify", "ask"]);
    expect(out.reply).toBe("어떤 물건을 사고 싶으세요?");
    expect(llm.analyze).not.toHaveBeenCalled();
    expect(deps.loadContext).not.toHaveBeenCalled();
    expect(deps.saveAnalysis).not.toHaveBeenCalled();
    expect(out.purchaseId).toBeNull();
  });

  it("가격이 없고 LLM 질문도 없으면 기본 질문(가격)으로 되묻는다", async () => {
    const { graph } = setup({ slots: slots({ itemName: "에어팟" }) });
    const out = await run(graph, "에어팟 살까?");
    expect(out.trace).toEqual(["classify", "ask"]);
    expect(out.reply).toContain("가격");
  });

  it("사용자가 '가격은 모르겠다'고 했으면(priceUnknown) 가격 없이도 분석한다", async () => {
    const { graph, llm } = setup({ slots: slots({ itemName: "에어팟", priceUnknown: true }) });
    const out = await run(graph, "가격은 모르겠어");
    expect(out.trace).toContain("analyze#1");
    expect(llm.analyze).toHaveBeenCalledTimes(1);
  });

  it("LLM 이 가격을 놓쳐도 문장에 금액이 하나뿐이면 코드로 보정해 분석으로 넘어간다", async () => {
    const { graph, llm } = setup({ slots: slots({ itemName: "에어팟" }) });
    const out = await run(graph, "에어팟 프로 29만원인데 사도 될까?");
    expect(out.trace).toEqual(["classify", "load_context", "analyze#1", "save"]);
    expect(llm.analyze.mock.calls[0][0].slots.price).toBe(290000);
  });

  it("금액이 둘 이상이면(월급+상품) 추측하지 않고 되묻는다", async () => {
    const { graph } = setup({ slots: slots({ itemName: "노트북" }) });
    const out = await run(graph, "월급 300만원인데 80만원짜리 노트북 어때?");
    expect(out.trace).toEqual(["classify", "ask"]);
  });
});

describe("정보가 충분하면 분석하고 저장한다", () => {
  it("classify → load_context → analyze → save 순서로 흐른다", async () => {
    const { graph, deps } = setup({ slots: slots({ itemName: "에어팟 프로 2세대", price: 290000 }) });
    const out = await run(graph, "에어팟 프로 2세대 29만원 사도 될까?");
    expect(out.trace).toEqual(["classify", "load_context", "analyze#1", "save"]);
    expect(deps.loadContext).toHaveBeenCalledTimes(1);
    expect(deps.saveAnalysis).toHaveBeenCalledTimes(1);
    expect(deps.saveAnalysis.mock.calls[0][0].inputText).toBe("에어팟 프로 2세대 29만원 사도 될까?");
    expect(out.purchaseId).toBe("purchase-1");
    expect(out.reply).toContain("에어팟 프로 2세대");
    expect(out.reply).toContain("290,000원");
    expect(out.reply).toContain("보류");
  });
});

describe("소비·자산 상담 경로 (spending)", () => {
  it("상품명·가격이 없어도 되묻지 않고 load_context → metrics → answer 로 답한다 (분석·저장 없음)", async () => {
    const { graph, llm, deps } = setup({ intent: "spending", slots: slots() });
    const out = await run(graph, "이번 달 지난달보다 얼마나 더 썼어?");
    expect(out.trace).toEqual(["classify", "load_context", "compute_metrics", "answer"]);
    expect(out.reply).toBe("소비 상담 답변입니다.");
    expect(llm.answer).toHaveBeenCalledTimes(1);
    expect(llm.analyze).not.toHaveBeenCalled();
    expect(deps.saveAnalysis).not.toHaveBeenCalled(); // 구매 분석 카드/기록을 만들지 않는다
    expect(out.purchaseId).toBeNull();
  });

  it("월급·자산을 알려주면 코드로 계산한 지표가 답변 노드에 전달된다 (AI 가 암산하지 않음)", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots({ monthlyIncome: 3_000_000, assets: 20_000_000 }) });
    await run(graph, "월급 300만원, 자산 2천만원이야. 괜찮아?");
    const { metrics } = llm.answer.mock.calls[0][0];
    expect(metrics.averageMonthlySpending).toBe(1_250_000); // 완료된 10·11월만 평균 (진행 중인 12월 제외)
    expect(metrics.assetsCoverMonths).toBe(16); // 2천만원 ÷ 125만원
    expect(metrics.coverBasis).toBe("월평균 지출");
    expect(metrics.spendingToIncomePercent).toBe(33.3); // 월말 예상 100만원 ÷ 300만원
    expect(metrics.estimatedMonthlySavings).toBe(2_000_000);
  });

  it("월급·자산을 모르면 해당 지표는 null 로 전달된다 (답변 노드가 되묻도록)", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots() });
    await run(graph, "자산 대비 지출이 어때?");
    const { metrics } = llm.answer.mock.calls[0][0];
    expect(metrics.assets).toBeNull();
    expect(metrics.assetsCoverMonths).toBeNull();
    expect(metrics.spendingToIncomePercent).toBeNull();
  });

  it("직전 분석 카드가 있어도 소비 현황 질문은 후속 질문(followup)이 아니라 소비 상담으로 처리한다", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots() });
    const out = await run(graph, "그럼 이번 달 카페에 얼마 썼어?", ANALYSIS);
    expect(out.trace).toEqual(["classify", "load_context", "compute_metrics", "answer"]);
    expect(llm.followup).not.toHaveBeenCalled();
  });

  it("구매 문의는 기존대로 분석 경로를 탄다 (metrics·answer 를 거치지 않음)", async () => {
    const { graph, llm } = setup({ slots: slots({ itemName: "에어팟", price: 290000 }) });
    const out = await run(graph, "에어팟 29만원 사도 돼?");
    expect(out.trace).toEqual(["classify", "load_context", "analyze#1", "save"]);
    expect(llm.answer).not.toHaveBeenCalled();
  });

  it("답변 생성 중 오류는 그대로 던져 대화에 저장되지 않게 한다", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots() });
    llm.answer.mockRejectedValue(new Error("boom"));
    await expect(run(graph, "이번 달 얼마 썼어?")).rejects.toThrow("boom");
  });
});

describe("설정에 저장된 소득·자산 사용", () => {
  const saved = buildSavedProfile(3_000_000, [
    { kind: "SAVINGS", amount: 15_000_000 },
    { kind: "INVESTMENT", amount: 5_000_000 },
  ]);

  it("대화에서 말하지 않아도 저장된 값으로 지표를 계산하고, 프로필을 답변 노드에 전달한다", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots() });
    await run(graph, "자산으로 몇 달 버틸 수 있어?", null, saved);
    const arg = llm.answer.mock.calls[0][0];
    expect(arg.metrics).toMatchObject({ assets: 20_000_000, assetsCoverMonths: 16, assetsSource: "저장된 정보", monthlyIncome: 3_000_000, incomeSource: "저장된 정보" });
    expect(arg.profile).toBe(saved);
  });

  it("대화에서 말한 값이 저장된 값보다 우선한다", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots({ assets: 10_000_000 }) });
    await run(graph, "자산 1천만원인데 몇 달 버텨?", null, saved);
    expect(llm.answer.mock.calls[0][0].metrics).toMatchObject({ assets: 10_000_000, assetsCoverMonths: 8, assetsSource: "대화에서 말한 값", incomeSource: "저장된 정보" });
  });

  it("프로필이 없어도(null) 정상 동작한다", async () => {
    const { graph, llm } = setup({ intent: "spending", slots: slots() });
    await run(graph, "이번 달 얼마 썼어?", null, null);
    expect(llm.answer.mock.calls[0][0].metrics.assetsSource).toBeNull();
  });

  it("구매 분석에도 저장된 월 소득을 예산 부담 판단용으로 넘긴다 (대화에서 말한 월급이 우선)", async () => {
    const a = setup({ slots: slots({ itemName: "노트북", price: 800000 }) });
    await run(a.graph, "노트북 80만원 사도 돼?", null, saved);
    expect(a.llm.analyze.mock.calls[0][0].slots.monthlyIncome).toBe(3_000_000);

    const b = setup({ slots: slots({ itemName: "노트북", price: 800000, monthlyIncome: 2_000_000 }) });
    await run(b.graph, "월급 200만원인데 노트북 80만원 사도 돼?", null, saved);
    expect(b.llm.analyze.mock.calls[0][0].slots.monthlyIncome).toBe(2_000_000);
  });
});

describe("주제 이탈 / 후속 질문", () => {
  it("무관한 말은 정해진 안내문으로 끝낸다 (추가 LLM 호출 없음)", async () => {
    const { graph, llm, deps } = setup({ intent: "offtopic", slots: slots() });
    const out = await run(graph, "오늘 날씨 어때?");
    expect(out.trace).toEqual(["classify", "offtopic"]);
    expect(out.reply).toContain("소비 상담");
    expect(llm.analyze).not.toHaveBeenCalled();
    expect(llm.followup).not.toHaveBeenCalled();
    expect(deps.loadContext).not.toHaveBeenCalled();
  });

  it("직전 분석이 있으면 후속 질문은 그 결과를 근거로 답한다", async () => {
    const { graph, llm, deps } = setup({ intent: "followup", slots: slots({ itemName: "에어팟", price: 290000 }) });
    const out = await run(graph, "왜 보류야?", ANALYSIS);
    expect(out.trace).toEqual(["classify", "followup"]);
    expect(out.reply).toBe("후속 답변입니다.");
    expect(llm.followup.mock.calls[0][0].lastAnalysis).toEqual(ANALYSIS);
    expect(deps.saveAnalysis).not.toHaveBeenCalled(); // 설명만 하므로 새 분석 기록을 만들지 않는다
  });

  it("직전 분석이 없는데 후속 질문으로 분류돼도 새 구매 문의로 처리한다", async () => {
    const { graph, llm } = setup({ intent: "followup", slots: slots({ itemName: "에어팟", price: 290000 }) });
    const out = await run(graph, "왜 보류야?", null);
    expect(out.trace).toEqual(["classify", "load_context", "analyze#1", "save"]);
    expect(llm.followup).not.toHaveBeenCalled();
  });
});

describe("분석 실패 시 재시도 루프 (Cycle)", () => {
  const ok = { slots: slots({ itemName: "에어팟", price: 290000 }) };

  it("형식 오류가 한 번 나면 다시 시도해서 성공하면 저장한다", async () => {
    const { graph, llm, deps } = setup(ok);
    llm.analyze.mockRejectedValueOnce(new OutputValidationError("JSON 아님"));
    const out = await run(graph, "에어팟 29만원");
    expect(out.trace).toEqual(["classify", "load_context", "analyze#1(형식 오류)", "analyze#2", "save"]);
    expect(llm.analyze).toHaveBeenCalledTimes(2);
    expect(deps.saveAnalysis).toHaveBeenCalledTimes(1);
  });

  it(`계속 실패하면 ${MAX_ANALYZE_ATTEMPTS}번까지만 시도하고 사과 후 종료한다 (저장 없음)`, async () => {
    const { graph, llm, deps } = setup(ok);
    llm.analyze.mockRejectedValue(new OutputValidationError("JSON 아님"));
    const out = await run(graph, "에어팟 29만원");
    expect(out.trace).toEqual(["classify", "load_context", "analyze#1(형식 오류)", "analyze#2(형식 오류)", "fail"]);
    expect(llm.analyze).toHaveBeenCalledTimes(MAX_ANALYZE_ATTEMPTS);
    expect(deps.saveAnalysis).not.toHaveBeenCalled();
    expect(out.reply).toContain("죄송");
    expect(out.purchaseId).toBeNull();
  });

  it("인증·네트워크 같은 다른 오류는 재시도하지 않고 그대로 던진다", async () => {
    const { graph, llm, deps } = setup(ok);
    llm.analyze.mockRejectedValue(new Error("401 invalid api key"));
    await expect(run(graph, "에어팟 29만원")).rejects.toThrow("401");
    expect(llm.analyze).toHaveBeenCalledTimes(1);
    expect(deps.saveAnalysis).not.toHaveBeenCalled();
  });
});

describe("분기 함수 (순수 함수)", () => {
  const state = (over: Partial<ChatGraphStateType>) => ({ intent: null, slots: null, lastAnalysis: null, analysis: null, attempts: 0, ...over }) as ChatGraphStateType;

  it("missingSlots", () => {
    expect(missingSlots(slots())).toEqual(["itemName", "price"]);
    expect(missingSlots(slots({ itemName: "a" }))).toEqual(["price"]);
    expect(missingSlots(slots({ itemName: "a", priceUnknown: true }))).toEqual([]);
    expect(missingSlots(slots({ itemName: "a", price: 1000 }))).toEqual([]);
  });

  it("routeAfterClassify", () => {
    expect(routeAfterClassify(state({ intent: "offtopic" }))).toBe("offtopic");
    expect(routeAfterClassify(state({ intent: "followup", lastAnalysis: ANALYSIS, slots: slots() }))).toBe("followup");
    expect(routeAfterClassify(state({ intent: "new_purchase", slots: slots() }))).toBe("ask");
    expect(routeAfterClassify(state({ intent: "new_purchase", slots: null }))).toBe("ask");
    expect(routeAfterClassify(state({ intent: "new_purchase", slots: slots({ itemName: "a", price: 1 }) }))).toBe("load_context");
    expect(routeAfterClassify(state({ intent: "spending", slots: slots() }))).toBe("load_context"); // 정보가 비어 있어도 소비 상담은 진행
    expect(routeAfterClassify(state({ intent: "spending", lastAnalysis: ANALYSIS, slots: slots() }))).toBe("load_context");
  });

  it("routeAfterContext", () => {
    expect(routeAfterContext(state({ intent: "spending" }))).toBe("compute_metrics");
    expect(routeAfterContext(state({ intent: "new_purchase" }))).toBe("analyze");
  });

  it("routeAfterAnalyze", () => {
    expect(routeAfterAnalyze(state({ analysis: ANALYSIS, attempts: 1 }))).toBe("save");
    expect(routeAfterAnalyze(state({ analysis: null, attempts: 1 }))).toBe("analyze");
    expect(routeAfterAnalyze(state({ analysis: null, attempts: MAX_ANALYZE_ATTEMPTS }))).toBe("fail");
  });
});

describe("그래프 구조", () => {
  it("모든 노드가 구조도(Mermaid)에 나타난다", async () => {
    const { graph } = setup({ slots: slots() });
    const mermaid = (await graph.getGraphAsync()).drawMermaid();
    for (const node of ["classify", "ask", "offtopic", "followup", "load_context", "compute_metrics", "answer", "analyze", "save", "fail"]) expect(mermaid).toContain(node);
  });
});
