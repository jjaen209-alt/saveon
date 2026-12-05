import { describe, expect, it } from "vitest";
import { detectSubscriptionIssues, monthlyCost, rollForward, serviceGroup, type SubLike } from "@/lib/subscriptions";
import { parseDateKey, toDateKey } from "@/lib/dates";

const d = (s: string) => parseDateKey(s)!;
const TODAY = d("2026-12-05");

let seq = 0;
const sub = (over: Partial<SubLike> & { name: string }): SubLike => ({
  id: `s${++seq}`,
  amount: 10000,
  cycle: "MONTHLY",
  nextBillingDate: d("2026-12-20"),
  lastUsedAt: d("2026-12-01"),
  isActive: true,
  ...over,
});

describe("monthlyCost", () => {
  it("주기별 월 환산", () => {
    expect(monthlyCost(10000, "MONTHLY")).toBe(10000);
    expect(monthlyCost(120000, "YEARLY")).toBe(10000);
    expect(monthlyCost(1000, "WEEKLY")).toBe(4333);
  });
});

describe("rollForward", () => {
  it("지난 결제일을 모두 반환하고 오늘 이후로 이동한다", () => {
    const r = rollForward(d("2026-10-20"), "MONTHLY", TODAY);
    expect(r.passed.map(toDateKey)).toEqual(["2026-10-20", "2026-11-20"]);
    expect(toDateKey(r.next)).toBe("2026-12-20");
  });
  it("아직 오지 않은 결제일은 그대로 둔다", () => {
    const r = rollForward(d("2026-12-05"), "MONTHLY", TODAY);
    expect(r.passed).toEqual([]);
    expect(toDateKey(r.next)).toBe("2026-12-05");
  });
  it("31일 결제는 짧은 달에도 기준일을 유지한다", () => {
    const r = rollForward(d("2026-01-31"), "MONTHLY", d("2026-04-01"));
    expect(r.passed.map(toDateKey)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(toDateKey(r.next)).toBe("2026-04-30");
  });
  it("주간 / 연간 주기", () => {
    const w = rollForward(d("2026-11-01"), "WEEKLY", d("2026-11-20"));
    expect(w.passed.map(toDateKey)).toEqual(["2026-11-01", "2026-11-08", "2026-11-15"]);
    expect(toDateKey(w.next)).toBe("2026-11-22");
    const y = rollForward(d("2025-12-01"), "YEARLY", TODAY);
    expect(y.passed.map(toDateKey)).toEqual(["2025-12-01", "2026-12-01"]);
    expect(toDateKey(y.next)).toBe("2027-12-01");
  });
});

describe("serviceGroup", () => {
  it("서비스명으로 분야를 찾는다 (대소문자·공백 무시)", () => {
    expect(serviceGroup("넷플릭스")?.group).toBe("video");
    expect(serviceGroup("Netflix Premium")?.group).toBe("video");
    expect(serviceGroup("유튜브 뮤직")?.group).toBe("music");
    expect(serviceGroup("iCloud+")?.group).toBe("cloud");
  });
  it("알 수 없는 서비스는 null", () => {
    expect(serviceGroup("헬스장")).toBeNull();
  });
});

describe("detectSubscriptionIssues", () => {
  it("같은 이름의 중복 결제를 찾는다", () => {
    const a = sub({ name: "넷플릭스", amount: 10000 });
    const b = sub({ name: "넷플릭스 ", amount: 17000 });
    const f = detectSubscriptionIssues([a, b], TODAY);
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe("DUPLICATE_NAME");
    expect(f[0].subscriptionIds.sort()).toEqual([a.id, b.id].sort());
    expect(f[0].monthlySaving).toBe(17000); // 가장 저렴한 1건만 남긴다고 가정
  });

  it("같은 분야 동시 구독은 가장 최근에 쓴 것을 남기고 나머지를 절약액으로 계산한다", () => {
    const keep = sub({ name: "넷플릭스", amount: 17000, lastUsedAt: d("2026-12-03") });
    const t1 = sub({ name: "티빙", amount: 13900, lastUsedAt: d("2026-10-01") });
    const t2 = sub({ name: "디즈니+", amount: 9900, lastUsedAt: null });
    const f = detectSubscriptionIssues([keep, t1, t2], TODAY).filter((x) => x.kind === "SAME_CATEGORY");
    expect(f).toHaveLength(1);
    expect(f[0].monthlySaving).toBe(13900 + 9900);
    expect(f[0].description).toContain("넷플릭스");
  });

  it("45일 이상 미사용만 UNUSED 로 표시한다 (경계값)", () => {
    const at45 = sub({ name: "헬스장", lastUsedAt: d("2026-10-21") }); // 45일 전
    const at44 = sub({ name: "요가원", lastUsedAt: d("2026-10-22") }); // 44일 전
    const f = detectSubscriptionIssues([at45, at44], TODAY);
    expect(f.map((x) => x.subscriptionIds[0])).toEqual([at45.id]);
    expect(f[0].kind).toBe("UNUSED");
  });

  it("해지된 구독과 사용일 미입력 구독은 무시한다", () => {
    const f = detectSubscriptionIssues(
      [sub({ name: "헬스장", isActive: false, lastUsedAt: d("2026-01-01") }), sub({ name: "필라테스", lastUsedAt: null })],
      TODAY,
    );
    expect(f).toEqual([]);
  });

  it("한 구독이 중복으로 잡히면 미사용으로 이중 집계하지 않는다", () => {
    const a = sub({ name: "티빙", amount: 10000, lastUsedAt: d("2026-01-01") });
    const b = sub({ name: "티빙", amount: 12000, lastUsedAt: d("2026-01-01") });
    const f = detectSubscriptionIssues([a, b], TODAY);
    expect(f.filter((x) => x.kind === "DUPLICATE_NAME")).toHaveLength(1);
    // 저렴한 쪽(a)은 중복 대상에서 빠지므로 미사용으로 따로 잡힌다
    expect(f.filter((x) => x.kind === "UNUSED").map((x) => x.subscriptionIds[0])).toEqual([a.id]);
  });
});
