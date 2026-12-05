import { addDays, addMonthsToDate, toDateKey, todayKST } from "@/lib/dates";

// 체험용 샘플 데이터 생성기. 생성되는 모든 행은 isSample=true 로 저장되어 실제 데이터와 구분된다.
// 시드 고정 난수로 매번 같은 패턴을 만든다.

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

type SampleTx = { date: string; amount: number; merchant: string; category: string; type: "FIXED" | "VARIABLE" };
type SampleSub = { name: string; amount: number; cycle: "MONTHLY" | "YEARLY"; category: string; nextBillingDate: string; lastUsedAt: string | null };

const VARIABLE: { category: string; merchants: string[]; min: number; max: number; perMonth: number }[] = [
  { category: "식비", merchants: ["배달의민족", "김밥천국", "GS25", "이마트", "맥도날드", "본죽", "쿠팡이츠"], min: 6000, max: 32000, perMonth: 22 },
  { category: "카페·간식", merchants: ["스타벅스", "메가커피", "투썸플레이스", "파리바게뜨", "컴포즈커피"], min: 2000, max: 9000, perMonth: 16 },
  { category: "교통", merchants: ["티머니 교통", "카카오T 택시", "코레일"], min: 1400, max: 18000, perMonth: 14 },
  { category: "쇼핑", merchants: ["쿠팡", "무신사", "올리브영", "다이소"], min: 5000, max: 89000, perMonth: 5 },
  { category: "문화·여가", merchants: ["CGV", "YES24", "노래방"], min: 8000, max: 30000, perMonth: 3 },
  { category: "의료·건강", merchants: ["온누리약국", "연세내과의원"], min: 4000, max: 25000, perMonth: 1 },
];

const FIXED: { day: number; amount: number; merchant: string; category: string }[] = [
  { day: 25, amount: 550000, merchant: "월세", category: "주거·관리비" },
  { day: 26, amount: 98000, merchant: "관리비", category: "주거·관리비" },
  { day: 15, amount: 59000, merchant: "SKT 통신요금", category: "통신" },
];

export function generateSampleData(today = todayKST()) {
  const rand = rng(20261206);
  const txs: SampleTx[] = [];
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5, 1));

  for (let m = 0; m < 6; m++) {
    const monthStart = addMonthsToDate(start, m, 1);
    const days = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
    const isCurrent = m === 5;
    const lastDay = isCurrent ? today.getUTCDate() : days;
    // 최근 달일수록 카페·배달 지출이 늘어나는 패턴(과다 지출 탐지 시연용)
    const drift = isCurrent ? 1.45 : 1 + m * 0.03;

    for (const f of FIXED) {
      if (f.day <= lastDay) {
        txs.push({ date: toDateKey(addDays(monthStart, f.day - 1)), amount: f.amount, merchant: f.merchant, category: f.category, type: "FIXED" });
      }
    }
    for (const v of VARIABLE) {
      const boost = v.category === "카페·간식" || v.category === "식비" ? drift : 1;
      const count = Math.round(v.perMonth * boost * (lastDay / days));
      for (let i = 0; i < count; i++) {
        const day = 1 + Math.floor(rand() * lastDay);
        const merchant = v.merchants[Math.floor(rand() * v.merchants.length)];
        const amount = Math.round((v.min + rand() * (v.max - v.min)) / 100) * 100;
        txs.push({ date: toDateKey(addDays(monthStart, day - 1)), amount, merchant, category: v.category, type: "VARIABLE" });
      }
    }
  }

  const d = (offset: number) => toDateKey(addDays(today, offset));
  const subs: SampleSub[] = [
    { name: "넷플릭스", amount: 17000, cycle: "MONTHLY", category: "구독", nextBillingDate: d(6), lastUsedAt: d(-2) },
    { name: "티빙", amount: 13900, cycle: "MONTHLY", category: "구독", nextBillingDate: d(11), lastUsedAt: d(-40) },
    { name: "디즈니+", amount: 9900, cycle: "MONTHLY", category: "구독", nextBillingDate: d(3), lastUsedAt: d(-75) },
    { name: "유튜브 프리미엄", amount: 14900, cycle: "MONTHLY", category: "구독", nextBillingDate: d(18), lastUsedAt: d(0) },
    { name: "멜론", amount: 10900, cycle: "MONTHLY", category: "구독", nextBillingDate: d(9), lastUsedAt: d(-60) },
    { name: "쿠팡 와우", amount: 7890, cycle: "MONTHLY", category: "쇼핑", nextBillingDate: d(21), lastUsedAt: d(-5) },
    { name: "헬스장", amount: 59000, cycle: "MONTHLY", category: "문화·여가", nextBillingDate: d(14), lastUsedAt: d(-52) },
    { name: "iCloud+", amount: 4400, cycle: "MONTHLY", category: "구독", nextBillingDate: d(2), lastUsedAt: d(-1) },
  ];
  return { transactions: txs, subscriptions: subs };
}
