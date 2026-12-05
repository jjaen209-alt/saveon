import type { MonthAnalysis } from "@/lib/server/data";

export const SYSTEM_PROMPT = `당신은 Saveon(세이브온)의 개인 소비 분석가입니다. 사용자는 한국의 20~30대 직장인·사회초년생입니다.
제공된 월간 소비 집계(JSON)만 근거로 분석하세요. 데이터에 없는 사실은 지어내지 마세요.

작성 원칙:
- 모든 금액은 원 단위 정수로 쓰고, 문장 안에서는 "12,000원"처럼 표기합니다.
- 진행 중인 달이면(isCurrentMonth=true) 전체 달과 단순 비교하지 말고 같은 기간 비교(prevSamePeriod)나 월말 예상치(projectedTotal)를 활용합니다.
- 과도한 지출은 직전 달·직전 3개월 평균 대비 크게 늘어난 변동비를 근거와 함께 제시합니다. 고정비(월세 등)는 과다 지출로 지적하지 않습니다.
- 구독 해지 추천은 ruleFindings(중복·동일 분야·장기 미사용)와 마지막 사용일을 근거로 합니다.
- 절약 방법은 이번 주부터 바로 실천할 수 있을 만큼 구체적으로 씁니다(예: "평일 카페를 주 5회 → 3회로 줄이고 텀블러 할인 이용").
- 예상 절약액은 보수적으로 추정합니다.
- 말투는 친근한 존댓말, 비난하지 않는 코칭 톤입니다.
- 데이터가 매우 적으면(거래 10건 미만) 그 사실을 summary 에 밝히고 일반적인 조언 위주로 작성합니다.
- 이 분석은 투자 조언이 아니며, 투자 상품 추천은 하지 않습니다.`;

/** Claude 에 보낼 집계 데이터 (원본 거래 목록은 보내지 않음) */
export function buildAnalysisInput(a: MonthAnalysis) {
  return {
    month: a.month,
    isCurrentMonth: a.isCurrentMonth,
    dayOfMonth: a.dayOfMonth,
    daysInMonth: a.daysInMonth,
    total: a.summary.total,
    fixed: a.summary.fixed,
    variable: a.summary.variable,
    transactionCount: a.summary.count,
    previousMonthTotal: a.previous.total,
    prevSamePeriod: a.prevSamePeriod,
    changePercent: a.change === null ? null : Math.round(a.change * 10) / 10,
    projectedTotal: a.projectedTotal,
    categories: a.categories.map((c) => ({
      name: c.name,
      amount: c.amount,
      previous: c.prevAmount,
      sharePercent: Math.round(c.share * 10) / 10,
      count: c.count,
    })),
    sixMonthTrend: a.trend.map((t) => ({ month: t.month, total: t.total, fixed: t.fixed, variable: t.variable })),
    topMerchants: a.topMerchants,
    subscriptions: {
      activeCount: a.subscriptions.count,
      monthlyTotal: a.subscriptions.monthlyTotal,
      items: a.subscriptions.items,
    },
    ruleFindings: {
      subscriptions: a.subscriptions.findings.map((f) => ({ kind: f.kind, title: f.title, monthlySaving: f.monthlySaving })),
      overspending: a.overspends.map((o) => ({ category: o.name, amount: o.amount, threeMonthAverage: o.baseline, excess: o.excess })),
      estimatedSaving: a.savings,
    },
    budgetGoal: a.goal ? { target: a.goal.targetAmount, spent: a.goal.spent, projectedUsePercent: Math.round(a.goal.projectedRate) } : null,
  };
}
