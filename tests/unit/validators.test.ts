import { describe, expect, it } from "vitest";
import { MAX_MONEY, assetSchema, assetUpdateSchema, csvImportSchema, goalSchema, profileSchema, loginSchema, signupSchema, subscriptionSchema, transactionQuerySchema, transactionSchema } from "@/lib/validators";

const validTx = { date: "2026-12-05", amount: 12000, merchant: "스타벅스" };

describe("transactionSchema", () => {
  it("유효한 입력을 통과시키고 기본값을 채운다", () => {
    const r = transactionSchema.parse(validTx);
    expect(r).toMatchObject({ amount: 12000, type: "VARIABLE", categoryId: null, memo: null });
  });
  it("문자열 금액은 숫자로 변환한다", () => {
    expect(transactionSchema.parse({ ...validTx, amount: "12000" }).amount).toBe(12000);
  });
  it("공백을 정리하고 빈 메모는 null", () => {
    const r = transactionSchema.parse({ ...validTx, merchant: "  스타벅스  ", memo: "   " });
    expect(r.merchant).toBe("스타벅스");
    expect(r.memo).toBeNull();
  });
  it.each([
    ["0원", { amount: 0 }],
    ["음수", { amount: -1 }],
    ["소수", { amount: 1000.5 }],
    ["너무 큰 금액", { amount: 1_000_000_001 }],
    ["숫자가 아닌 금액", { amount: "abc" }],
    ["존재하지 않는 날짜", { date: "2026-02-30" }],
    ["날짜 형식 오류", { date: "2026/12/05" }],
    ["빈 사용처", { merchant: "  " }],
    ["긴 사용처", { merchant: "가".repeat(101) }],
    ["잘못된 구분", { type: "OTHER" }],
  ])("거부: %s", (_name, over) => {
    expect(transactionSchema.safeParse({ ...validTx, ...over }).success).toBe(false);
  });
});

describe("signupSchema / loginSchema", () => {
  const ok = { name: "홍길동", email: "a@b.com", password: "abcd1234" };
  it("유효한 가입", () => expect(signupSchema.safeParse(ok).success).toBe(true));
  it.each([
    ["8자 미만", { password: "abc123" }],
    ["숫자 없음", { password: "abcdefgh" }],
    ["영문 없음", { password: "12345678" }],
    ["이메일 형식", { email: "not-email" }],
    ["빈 이름", { name: " " }],
  ])("거부: %s", (_n, over) => {
    expect(signupSchema.safeParse({ ...ok, ...over }).success).toBe(false);
  });
  it("로그인은 비밀번호 규칙을 검사하지 않는다(기존 계정 보호)", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
  });
});

describe("subscriptionSchema / goalSchema", () => {
  it("구독 기본값", () => {
    const r = subscriptionSchema.parse({ name: "넷플릭스", amount: 17000, nextBillingDate: "2026-12-20" });
    expect(r).toMatchObject({ cycle: "MONTHLY", isActive: true, autoRecord: true, lastUsedAt: null });
  });
  it("목표 월 형식", () => {
    expect(goalSchema.safeParse({ month: "2026-12", targetAmount: 1000000 }).success).toBe(true);
    expect(goalSchema.safeParse({ month: "2026-13", targetAmount: 1000000 }).success).toBe(false);
    expect(goalSchema.safeParse({ month: "2026-12", targetAmount: 0 }).success).toBe(false);
  });
});

describe("transactionQuerySchema", () => {
  it("기본값과 숫자 변환", () => {
    expect(transactionQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 20, sample: "include" });
    expect(transactionQuerySchema.parse({ page: "3", pageSize: "50" })).toMatchObject({ page: 3, pageSize: 50 });
  });
  it("범위 밖 값은 거부", () => {
    expect(transactionQuerySchema.safeParse({ page: "0" }).success).toBe(false);
    expect(transactionQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(transactionQuerySchema.safeParse({ sample: "all" }).success).toBe(false);
  });
});

describe("csvImportSchema", () => {
  const row = { date: "2026-12-01", amount: "1000", merchant: "x" };
  it("행이 없거나 5000행을 넘으면 거부", () => {
    expect(csvImportSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(csvImportSchema.safeParse({ rows: Array(5001).fill(row) }).success).toBe(false);
    expect(csvImportSchema.safeParse({ rows: Array(5000).fill(row) }).success).toBe(true);
  });
  it("skipDuplicates 기본값 true", () => {
    expect(csvImportSchema.parse({ rows: [row] }).skipDuplicates).toBe(true);
  });
});

describe("assetSchema / profileSchema", () => {
  it("유효한 자산을 통과시키고 종류 기본값은 현금", () => {
    expect(assetSchema.parse({ name: " 국민은행 적금 ", kind: "SAVINGS", amount: "5000000" })).toEqual({ name: "국민은행 적금", kind: "SAVINGS", amount: 5_000_000 });
    expect(assetSchema.parse({ name: "지갑", amount: 10000 }).kind).toBe("CASH");
  });
  it.each([
    ["이름 없음", { name: "  ", amount: 1000 }],
    ["이름이 너무 김", { name: "가".repeat(51), amount: 1000 }],
    ["0원", { name: "a", amount: 0 }],
    ["음수", { name: "a", amount: -5 }],
    ["소수", { name: "a", amount: 10.5 }],
    ["20억 초과(DB 정수 한도 보호)", { name: "a", amount: MAX_MONEY + 1 }],
    ["숫자 아님", { name: "a", amount: "abc" }],
    ["허용되지 않은 종류", { name: "a", amount: 1000, kind: "CRYPTO" }],
  ])("거부: %s", (_n, input) => {
    expect(assetSchema.safeParse(input).success).toBe(false);
  });
  it("20억원은 허용", () => {
    expect(assetSchema.safeParse({ name: "a", amount: MAX_MONEY }).success).toBe(true);
  });
  it("수정은 일부 필드만 허용하되 값 규칙은 동일", () => {
    expect(assetUpdateSchema.safeParse({ amount: 3000 }).success).toBe(true);
    expect(assetUpdateSchema.safeParse({ amount: 0 }).success).toBe(false);
    expect(assetUpdateSchema.safeParse({}).success).toBe(true);
  });
  it("월 소득: 양수 정수 또는 null(삭제)", () => {
    expect(profileSchema.parse({ monthlyIncome: "3000000" }).monthlyIncome).toBe(3_000_000);
    expect(profileSchema.parse({ monthlyIncome: null }).monthlyIncome).toBeNull();
    for (const bad of [0, -1, 1.5, MAX_MONEY + 1, "abc"]) expect(profileSchema.safeParse({ monthlyIncome: bad }).success).toBe(false);
    expect(profileSchema.safeParse({}).success).toBe(false);
  });
});
