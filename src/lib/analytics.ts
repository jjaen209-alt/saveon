import { addMonths, daysInMonth, toDateKey, toMonthKey, type MonthKey } from "@/lib/dates";
import { monthlyCost, type SubscriptionFinding, type Cycle } from "@/lib/subscriptions";

// 대시보드·리포트·AI 입력에 쓰는 순수 집계 함수 (DB 와 분리해 단위 테스트 가능)

export type TxLike = {
  date: Date;
  amount: number;
  type: "FIXED" | "VARIABLE";
  merchant: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
};

export type CategoryStat = {
  categoryId: string | null;
  name: string;
  color: string;
  amount: number;
  prevAmount: number;
  share: number; // 이번 달 비중 %
  change: number | null; // 전월 대비 %
  count: number;
};

export type MonthSummary = {
  month: MonthKey;
  total: number;
  fixed: number;
  variable: number;
  count: number;
};

const UNCATEGORIZED = { name: "미분류", color: "#94a3b8" };

export function pctChange(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return ((cur - prev) / prev) * 100;
}

export function filterMonth<T extends { date: Date }>(txs: T[], month: MonthKey): T[] {
  return txs.filter((t) => toMonthKey(t.date) === month);
}

export function summarizeMonth(txs: TxLike[], month: MonthKey): MonthSummary {
  const list = filterMonth(txs, month);
  let fixed = 0;
  let variable = 0;
  for (const t of list) {
    if (t.type === "FIXED") fixed += t.amount;
    else variable += t.amount;
  }
  return { month, total: fixed + variable, fixed, variable, count: list.length };
}

export function categoryStats(txs: TxLike[], month: MonthKey): CategoryStat[] {
  const prevMonth = addMonths(month, -1);
  const map = new Map<string, CategoryStat>();
  const key = (t: TxLike) => t.categoryId ?? "__none__";
  for (const t of txs) {
    const m = toMonthKey(t.date);
    if (m !== month && m !== prevMonth) continue;
    const k = key(t);
    const s =
      map.get(k) ??
      ({
        categoryId: t.categoryId,
        name: t.categoryName ?? UNCATEGORIZED.name,
        color: t.categoryColor ?? UNCATEGORIZED.color,
        amount: 0,
        prevAmount: 0,
        share: 0,
        change: null,
        count: 0,
      } satisfies CategoryStat);
    if (m === month) {
      s.amount += t.amount;
      s.count += 1;
    } else s.prevAmount += t.amount;
    map.set(k, s);
  }
  const total = [...map.values()].reduce((sum, s) => sum + s.amount, 0);
  return [...map.values()]
    .map((s) => ({ ...s, share: total > 0 ? (s.amount / total) * 100 : 0, change: pctChange(s.amount, s.prevAmount) }))
    .filter((s) => s.amount > 0 || s.prevAmount > 0)
    .sort((a, b) => b.amount - a.amount);
}

/** 최근 n개월 추이 (오래된 달부터) */
export function monthlyTrend(txs: TxLike[], month: MonthKey, n = 6): MonthSummary[] {
  const out: MonthSummary[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(summarizeMonth(txs, addMonths(month, -i)));
  return out;
}

/** 일별 누적 지출: 이번 달 vs 지난달 (같은 일자 비교) */
export function dailyCumulative(txs: TxLike[], month: MonthKey, uptoDay?: number) {
  const prev = addMonths(month, -1);
  const days = Math.max(daysInMonth(month), daysInMonth(prev));
  const cur = new Array(days + 1).fill(0);
  const prv = new Array(days + 1).fill(0);
  for (const t of txs) {
    const m = toMonthKey(t.date);
    const d = t.date.getUTCDate();
    if (m === month) cur[d] += t.amount;
    else if (m === prev) prv[d] += t.amount;
  }
  const rows: { day: number; current: number | null; previous: number }[] = [];
  let c = 0;
  let p = 0;
  for (let d = 1; d <= days; d++) {
    c += cur[d];
    p += prv[d];
    rows.push({ day: d, current: uptoDay !== undefined && d > uptoDay ? null : c, previous: p });
  }
  return rows;
}

export function topMerchants(txs: TxLike[], month: MonthKey, n = 5) {
  const map = new Map<string, { merchant: string; amount: number; count: number }>();
  for (const t of filterMonth(txs, month)) {
    const k = t.merchant.trim();
    const e = map.get(k) ?? { merchant: k, amount: 0, count: 0 };
    e.amount += t.amount;
    e.count += 1;
    map.set(k, e);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount).slice(0, n);
}

export type Overspend = {
  categoryId: string | null;
  name: string;
  amount: number;
  baseline: number; // 직전 3개월 평균
  excess: number;
  ratio: number; // amount / baseline
};

/**
 * 과다 지출 카테고리: 변동비 기준으로 직전 3개월(데이터가 있는 달) 평균 대비 20% 이상 + 1만원 이상 초과
 */
export function detectOverspend(txs: TxLike[], month: MonthKey): Overspend[] {
  const months = [1, 2, 3].map((i) => addMonths(month, -i));
  const variable = txs.filter((t) => t.type === "VARIABLE");
  const cur = new Map<string, { id: string | null; name: string; amount: number }>();
  const hist = new Map<string, Map<MonthKey, number>>();
  const monthsWithData = new Set<MonthKey>();
  for (const t of variable) {
    const m = toMonthKey(t.date);
    const k = t.categoryId ?? "__none__";
    if (m === month) {
      const e = cur.get(k) ?? { id: t.categoryId, name: t.categoryName ?? UNCATEGORIZED.name, amount: 0 };
      e.amount += t.amount;
      cur.set(k, e);
    } else if (months.includes(m)) {
      monthsWithData.add(m);
      const h = hist.get(k) ?? new Map<MonthKey, number>();
      h.set(m, (h.get(m) ?? 0) + t.amount);
      hist.set(k, h);
    }
  }
  if (monthsWithData.size === 0) return [];
  const out: Overspend[] = [];
  for (const [k, e] of cur) {
    const h = hist.get(k);
    const sum = h ? [...h.values()].reduce((a, b) => a + b, 0) : 0;
    const baseline = Math.round(sum / monthsWithData.size);
    const excess = e.amount - baseline;
    if (baseline > 0 && e.amount >= baseline * 1.2 && excess >= 10_000) {
      out.push({ categoryId: e.id, name: e.name, amount: e.amount, baseline, excess, ratio: e.amount / baseline });
    }
  }
  return out.sort((a, b) => b.excess - a.excess);
}

/** 예상 절약 가능 금액(월): 구독 정리 + 과다 지출분의 절반 */
export function estimateSavings(findings: SubscriptionFinding[], overspends: Overspend[]) {
  const subscription = findings.reduce((s, f) => s + f.monthlySaving, 0);
  const spending = Math.round(overspends.reduce((s, o) => s + o.excess * 0.5, 0));
  return { subscription, spending, total: subscription + spending };
}

export function subscriptionMonthlyTotal(subs: { amount: number; cycle: Cycle; isActive: boolean }[]) {
  return subs.filter((s) => s.isActive).reduce((sum, s) => sum + monthlyCost(s.amount, s.cycle), 0);
}

/** 이번 달 예상 총지출: 지난 일수 비례로 변동비를 연장, 고정비는 그대로 */
export function projectMonthTotal(summary: MonthSummary, dayOfMonth: number, totalDays: number) {
  if (dayOfMonth <= 0) return summary.total;
  return Math.round(summary.fixed + (summary.variable / dayOfMonth) * totalDays);
}

export { toDateKey };
