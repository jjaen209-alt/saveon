import { describe, expect, it } from "vitest";
import { addDays, addMonths, addMonthsToDate, daysInMonth, diffDays, isMonthKey, monthRange, parseDateKey, toDateKey, toMonthKey } from "@/lib/dates";

const d = (s: string) => parseDateKey(s)!;

describe("parseDateKey", () => {
  it("유효한 날짜를 UTC 자정으로 변환한다", () => {
    expect(d("2026-12-05").toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });
  it.each(["2026-02-30", "2026-13-01", "2026-00-10", "abc", "2026-1-5", "", "2026-12-05T00:00"])("잘못된 값 %s 은 null", (s) => {
    expect(parseDateKey(s)).toBeNull();
  });
  it("윤년 2월 29일은 허용하고 평년은 거부한다", () => {
    expect(parseDateKey("2024-02-29")).not.toBeNull();
    expect(parseDateKey("2026-02-29")).toBeNull();
  });
});

describe("key 변환", () => {
  it("toDateKey / toMonthKey", () => {
    expect(toDateKey(d("2026-03-09"))).toBe("2026-03-09");
    expect(toMonthKey(d("2026-03-09"))).toBe("2026-03");
  });
  it("isMonthKey", () => {
    expect(isMonthKey("2026-12")).toBe(true);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(isMonthKey("2026-1")).toBe(false);
  });
});

describe("월 계산", () => {
  it("addMonths 는 연도를 넘긴다", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-06", -5)).toBe("2026-01");
  });
  it("daysInMonth", () => {
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2024-02")).toBe(29);
    expect(daysInMonth("2026-12")).toBe(31);
  });
  it("monthRange 는 [시작, 다음달 1일) 이다", () => {
    const { start, end } = monthRange("2026-12");
    expect(toDateKey(start)).toBe("2026-12-01");
    expect(toDateKey(end)).toBe("2027-01-01");
  });
});

describe("날짜 계산", () => {
  it("addDays / diffDays", () => {
    expect(toDateKey(addDays(d("2026-12-30"), 5))).toBe("2027-01-04");
    expect(diffDays(d("2026-12-05"), d("2026-11-25"))).toBe(10);
    expect(diffDays(d("2026-11-25"), d("2026-12-05"))).toBe(-10);
  });
  it("addMonthsToDate 는 말일을 보정하고 기준일(anchor)을 유지한다", () => {
    expect(toDateKey(addMonthsToDate(d("2026-01-31"), 1))).toBe("2026-02-28");
    expect(toDateKey(addMonthsToDate(d("2026-02-28"), 1, 31))).toBe("2026-03-31");
    expect(toDateKey(addMonthsToDate(d("2024-01-31"), 1))).toBe("2024-02-29");
    expect(toDateKey(addMonthsToDate(d("2026-12-15"), 1))).toBe("2027-01-15");
  });
});
