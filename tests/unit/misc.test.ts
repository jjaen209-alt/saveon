import { describe, expect, it, vi } from "vitest";
import { ZodError, z } from "zod";
import { dateLabel, monthLabel, percent, won, wonShort } from "@/lib/format";
import { generateSampleData } from "@/lib/sample-data";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { ApiError, toErrorResponse } from "@/lib/api";
import { parseDateKey, toDateKey } from "@/lib/dates";

describe("format", () => {
  it("won / wonShort", () => {
    expect(won(1234567)).toBe("1,234,567원");
    expect(won(999.6)).toBe("1,000원");
    expect(wonShort(5000)).toBe("5,000원");
    expect(wonShort(12000)).toBe("1.2만원");
    expect(wonShort(120000)).toBe("12만원");
    expect(wonShort(150_000_000)).toBe("1.5억원");
  });
  it("percent / 라벨", () => {
    expect(percent(12.345, 1)).toBe("12.3%");
    expect(percent(null)).toBe("-");
    expect(percent(NaN)).toBe("-");
    expect(monthLabel("2026-03")).toBe("2026년 3월");
    expect(dateLabel("2026-03-09")).toBe("3월 9일");
  });
});

describe("generateSampleData", () => {
  const today = parseDateKey("2026-12-05")!;
  const a = generateSampleData(today);
  it("같은 날짜로는 항상 같은 데이터를 만든다(결정적)", () => {
    expect(generateSampleData(today)).toEqual(a);
  });
  it("오늘 이후 날짜의 거래는 없다", () => {
    expect(a.transactions.length).toBeGreaterThan(100);
    expect(a.transactions.every((t) => t.date <= toDateKey(today))).toBe(true);
  });
  it("모든 거래의 카테고리는 기본 카테고리 이름이고 금액은 양의 정수", () => {
    const names = new Set<string>(DEFAULT_CATEGORIES.map((c) => c.name));
    for (const t of a.transactions) {
      expect(names.has(t.category)).toBe(true);
      expect(Number.isInteger(t.amount) && t.amount > 0).toBe(true);
    }
    for (const s of a.subscriptions) expect(names.has(s.category)).toBe(true);
  });
  it("과거 6개월에 걸쳐 고정비(월세·관리비·통신)와 구독 8개를 포함한다", () => {
    expect(a.subscriptions).toHaveLength(8);
    expect(new Set(a.transactions.map((t) => t.date.slice(0, 7))).size).toBe(6);
    expect(a.transactions.filter((t) => t.type === "FIXED" && t.merchant === "월세").length).toBeGreaterThanOrEqual(5);
  });
});

describe("toErrorResponse", () => {
  const body = async (r: Response) => ({ status: r.status, ...(await r.json()) });

  it("ApiError 는 상태 코드와 메시지를 그대로 전달", async () => {
    expect(await body(toErrorResponse(new ApiError(404, "없음")))).toMatchObject({ status: 404, error: "없음" });
  });
  it("ZodError 는 400 과 첫 번째 메시지", async () => {
    let err: unknown;
    try {
      z.object({ a: z.string("문자열이어야 합니다.") }).parse({});
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ZodError);
    expect(await body(toErrorResponse(err))).toMatchObject({ status: 400, error: "문자열이어야 합니다." });
  });
  it("Prisma 코드 매핑: 중복 409, 없음 404", async () => {
    expect((await body(toErrorResponse({ code: "P2002" }))).status).toBe(409);
    expect((await body(toErrorResponse({ code: "P2025" }))).status).toBe(404);
  });
  it("DB 연결 오류는 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await body(toErrorResponse({ code: "P1001" }))).status).toBe(503);
    expect((await body(toErrorResponse(Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), { code: "ECONNREFUSED" })))).status).toBe(503);
  });
  it("알 수 없는 오류는 500 이며 내부 메시지를 노출하지 않는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await body(toErrorResponse(new Error("secret internal detail")));
    expect(r.status).toBe(500);
    expect(JSON.stringify(r)).not.toContain("secret internal detail");
  });
});
