import { addDays, addMonthsToDate, diffDays } from "@/lib/dates";

export type Cycle = "WEEKLY" | "MONTHLY" | "YEARLY";

export type SubLike = {
  id: string;
  name: string;
  amount: number;
  cycle: Cycle;
  nextBillingDate: Date;
  lastUsedAt: Date | null;
  isActive: boolean;
  categoryName?: string | null;
};

/** 월 환산 금액 */
export function monthlyCost(amount: number, cycle: Cycle): number {
  if (cycle === "WEEKLY") return Math.round((amount * 52) / 12);
  if (cycle === "YEARLY") return Math.round(amount / 12);
  return amount;
}

export function advance(date: Date, cycle: Cycle, anchorDay?: number): Date {
  if (cycle === "WEEKLY") return addDays(date, 7);
  if (cycle === "YEARLY") return addMonthsToDate(date, 12, anchorDay);
  return addMonthsToDate(date, 1, anchorDay);
}

/** 다음 결제일이 지났으면 오늘 이후가 될 때까지 주기만큼 이동. 지나간 결제일 목록도 반환 */
export function rollForward(
  next: Date,
  cycle: Cycle,
  today: Date,
): { next: Date; passed: Date[] } {
  const anchor = next.getUTCDate();
  const passed: Date[] = [];
  let cur = next;
  let guard = 0;
  while (cur < today && guard < 500) {
    passed.push(cur);
    cur = advance(cur, cycle, anchor);
    guard++;
  }
  return { next: cur, passed };
}

// 같은 서비스 그룹(이름 정규화) — 중복 구독 탐지용
const SERVICE_GROUPS: { group: string; label: string; words: string[] }[] = [
  { group: "video", label: "동영상 스트리밍(OTT)", words: ["넷플릭스", "netflix", "디즈니", "disney", "티빙", "tving", "웨이브", "wavve", "왓챠", "watcha", "쿠팡플레이", "애플tv", "appletv", "라프텔"] },
  { group: "music", label: "음악 스트리밍", words: ["멜론", "melon", "지니", "genie", "스포티파이", "spotify", "벅스", "bugs", "플로", "flo", "유튜브뮤직", "youtubemusic", "애플뮤직", "applemusic", "바이브", "vibe"] },
  { group: "cloud", label: "클라우드 저장소", words: ["icloud", "아이클라우드", "구글원", "googleone", "드롭박스", "dropbox", "네이버mybox", "mybox", "onedrive"] },
  { group: "ai", label: "AI 어시스턴트", words: ["chatgpt", "openai", "claude", "gemini", "perplexity", "copilot"] },
  { group: "book", label: "전자책·오디오북", words: ["밀리의서재", "리디셀렉트", "리디", "윌라", "yes24북클럽", "크레마"] },
  { group: "delivery", label: "배달·쇼핑 멤버십", words: ["쿠팡와우", "와우", "배민클럽", "요기패스", "네이버플러스", "스마일클럽", "컬리패스"] },
];

const norm = (s: string) => s.toLowerCase().replace(/[\s·.\-_]/g, "");

export function serviceGroup(name: string): { group: string; label: string } | null {
  const n = norm(name);
  for (const g of SERVICE_GROUPS) {
    if (g.words.some((w) => n.includes(norm(w)))) return { group: g.group, label: g.label };
  }
  return null;
}

export type SubscriptionFinding = {
  kind: "DUPLICATE_NAME" | "SAME_CATEGORY" | "UNUSED";
  title: string;
  description: string;
  subscriptionIds: string[];
  monthlySaving: number; // 해지 시 예상 월 절약액
};

/**
 * 중복·불필요 구독 탐지
 * - DUPLICATE_NAME: 이름이 같은 활성 구독이 2개 이상 (중복 결제 의심)
 * - SAME_CATEGORY: 같은 서비스 그룹(OTT, 음악 등)에 2개 이상 → 가장 저렴한 것 하나만 남기는 경우 절약액
 * - UNUSED: 마지막 사용일이 45일 이상 지남
 */
export function detectSubscriptionIssues(subs: SubLike[], today: Date): SubscriptionFinding[] {
  const active = subs.filter((s) => s.isActive);
  const findings: SubscriptionFinding[] = [];
  const flagged = new Set<string>();

  // 1) 같은 이름
  const byName = new Map<string, SubLike[]>();
  for (const s of active) {
    const k = norm(s.name);
    byName.set(k, [...(byName.get(k) ?? []), s]);
  }
  for (const list of byName.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => monthlyCost(a.amount, a.cycle) - monthlyCost(b.amount, b.cycle));
    const extra = sorted.slice(1);
    extra.forEach((s) => flagged.add(s.id));
    findings.push({
      kind: "DUPLICATE_NAME",
      title: `'${list[0].name}' 중복 결제 의심`,
      description: `같은 이름의 구독이 ${list.length}건 등록되어 있습니다. 가족 공유나 중복 결제인지 확인해보세요.`,
      subscriptionIds: list.map((s) => s.id),
      monthlySaving: extra.reduce((sum, s) => sum + monthlyCost(s.amount, s.cycle), 0),
    });
  }

  // 2) 같은 서비스 그룹
  const byGroup = new Map<string, { label: string; subs: SubLike[] }>();
  for (const s of active) {
    if (flagged.has(s.id)) continue;
    const g = serviceGroup(s.name);
    if (!g) continue;
    const entry = byGroup.get(g.group) ?? { label: g.label, subs: [] };
    entry.subs.push(s);
    byGroup.set(g.group, entry);
  }
  for (const { label, subs: list } of byGroup.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => monthlyCost(b.amount, b.cycle) - monthlyCost(a.amount, a.cycle));
    // 가장 비싼 것 하나를 유지한다고 가정하지 않고, 가장 많이 쓰는(최근 사용) 것 하나를 남긴다
    const keep = [...list].sort((a, b) => (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0))[0];
    const others = sorted.filter((s) => s.id !== keep.id);
    findings.push({
      kind: "SAME_CATEGORY",
      title: `${label} ${list.length}개 동시 구독`,
      description: `${list.map((s) => s.name).join(", ")}를 함께 구독 중입니다. 자주 쓰는 '${keep.name}' 하나만 남기고 번갈아 구독하면 절약할 수 있어요.`,
      subscriptionIds: list.map((s) => s.id),
      monthlySaving: others.reduce((sum, s) => sum + monthlyCost(s.amount, s.cycle), 0),
    });
    others.forEach((s) => flagged.add(s.id));
  }

  // 3) 장기 미사용
  for (const s of active) {
    if (flagged.has(s.id) || !s.lastUsedAt) continue;
    const days = diffDays(today, s.lastUsedAt);
    if (days >= 45) {
      findings.push({
        kind: "UNUSED",
        title: `'${s.name}' ${days}일째 미사용`,
        description: `마지막 사용 후 ${days}일이 지났습니다. 해지하거나 일시정지를 고려해보세요.`,
        subscriptionIds: [s.id],
        monthlySaving: monthlyCost(s.amount, s.cycle),
      });
    }
  }
  return findings;
}
