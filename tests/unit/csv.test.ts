import { describe, expect, it } from "vitest";
import { dedupeKey, guessMapping, normalizeAmount, normalizeDate, normalizeRows, normalizeType, parseCsvText } from "@/lib/csv";
import { guessCategoryName } from "@/lib/categories";

describe("parseCsvText", () => {
  it("BOM 을 제거하고 헤더 공백을 정리하며 빈 줄을 건너뛴다", () => {
    const r = parseCsvText("﻿날짜 , 사용처,금액\n2026-11-01,스타벅스,5600\n\n2026-11-02,GS25,4200\n");
    expect(r.headers).toEqual(["날짜", "사용처", "금액"]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ 날짜: "2026-11-01", 사용처: "스타벅스", 금액: "5600" });
  });
  it("따옴표 안의 쉼표를 처리한다", () => {
    const r = parseCsvText('날짜,사용처,금액\n2026-11-01,"카페, 강남점","12,000"');
    expect(r.rows[0].사용처).toBe("카페, 강남점");
    expect(r.rows[0].금액).toBe("12,000");
  });
});

describe("guessMapping", () => {
  it("한글·영문 헤더를 필드에 연결한다", () => {
    expect(guessMapping(["이용일자", "가맹점명", "이용금액", "비고"])).toEqual({ date: "이용일자", merchant: "가맹점명", amount: "이용금액", memo: "비고" });
    expect(guessMapping(["Date", "Amount", "Merchant", "Category"])).toEqual({ date: "Date", amount: "Amount", merchant: "Merchant", category: "Category" });
  });
  it("대소문자·공백·괄호를 무시한다", () => {
    expect(guessMapping(["  DATE ", "amount_"]).date).toBe("  DATE ");
  });
  it("알 수 없는 헤더는 연결하지 않는다", () => {
    expect(guessMapping(["foo", "bar"])).toEqual({});
  });
});

describe("normalizeDate", () => {
  it.each([
    ["2026-11-03", "2026-11-03"],
    ["2026.11.03", "2026-11-03"],
    ["2026/11/3", "2026-11-03"],
    ["20261103", "2026-11-03"],
    ["2026-11-03 12:30:15", "2026-11-03"],
    ["2026년 11월 3일", "2026-11-03"],
  ])("%s → %s", (input, out) => {
    expect(normalizeDate(input)).toBe(out);
  });
  it.each(["", "abc", "2026-02-30", "2026-13-01", "11/03/2026"])("잘못된 값 %s 은 null", (s) => {
    expect(normalizeDate(s)).toBeNull();
  });
});

describe("normalizeAmount", () => {
  it.each([
    ["12,000", 12000],
    ["₩12,000원", 12000],
    ["-12000", 12000], // 출금은 음수로 오는 경우가 많다
    [" 5 600 ", 5600],
    [12000.4, 12000],
    [-3000, 3000],
  ])("%s → %s", (input, out) => {
    expect(normalizeAmount(input as string | number)).toBe(out);
  });
  it.each(["0", "", "abc", "12a", 0, NaN])("잘못된 값 %s 은 null", (v) => {
    expect(normalizeAmount(v as string | number)).toBeNull();
  });
});

describe("normalizeType / dedupeKey", () => {
  it("고정·변동 구분", () => {
    expect(normalizeType("고정")).toBe("FIXED");
    expect(normalizeType("고정비")).toBe("FIXED");
    expect(normalizeType(" Variable ")).toBe("VARIABLE");
    expect(normalizeType("foo")).toBeNull();
    expect(normalizeType(null)).toBeNull();
  });
  it("중복 키는 날짜·금액·사용처(대소문자·앞뒤 공백 무시)", () => {
    expect(dedupeKey("2026-11-01", 5600, " Starbucks ")).toBe(dedupeKey("2026-11-01", 5600, "starbucks"));
    expect(dedupeKey("2026-11-01", 5600, "a")).not.toBe(dedupeKey("2026-11-02", 5600, "a"));
  });
});

describe("normalizeRows", () => {
  it("유효 행과 오류 행(줄 번호 포함)을 분리한다", () => {
    const { valid, errors } = normalizeRows([
      { date: "2026-11-01", amount: "5,600원", merchant: "스타벅스", category: " 카페·간식 ", memo: "", type: "변동" },
      { date: "bad", amount: "1000", merchant: "x" },
      { date: "2026-11-03", amount: "0", merchant: "x" },
      { date: "2026-11-04", amount: "1000", merchant: "   " },
      { date: "2026-11-05", amount: "9999999999", merchant: "x" },
    ]);
    expect(valid).toEqual([{ line: 2, date: "2026-11-01", amount: 5600, merchant: "스타벅스", category: "카페·간식", memo: null, type: "VARIABLE" }]);
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5, 6]);
    expect(errors[0].message).toContain("날짜");
    expect(errors[1].message).toContain("금액");
    expect(errors[2].message).toContain("사용처");
  });
  it("긴 사용처·메모는 잘라낸다", () => {
    const { valid } = normalizeRows([{ date: "2026-11-01", amount: 1000, merchant: "가".repeat(150), memo: "나".repeat(400) }]);
    expect(valid[0].merchant).toHaveLength(100);
    expect(valid[0].memo).toHaveLength(300);
  });
});

describe("guessCategoryName", () => {
  it.each([
    ["스타벅스 강남점", "카페·간식"],
    ["배달의민족", "식비"],
    ["GS25 역삼점", "식비"],
    ["카카오T 택시", "교통"],
    ["쿠팡", "쇼핑"],
    ["넷플릭스", "구독"],
    ["연세내과의원", "의료·건강"],
  ])("%s → %s", (merchant, cat) => {
    expect(guessCategoryName(merchant)).toBe(cat);
  });
  it("더 구체적인(긴) 키워드가 우선한다", () => {
    expect(guessCategoryName("쿠팡이츠")).toBe("식비"); // '쿠팡'(쇼핑)보다 '쿠팡이츠'
    expect(guessCategoryName("쿠팡플레이")).toBe("구독");
  });
  it("짧은 영문 키워드는 단어 경계에서만 일치한다", () => {
    expect(guessCategoryName("Pakt Studio")).toBeNull(); // 'kt' 가 단어 중간에 있음
    expect(guessCategoryName("Scuba Shop")).toBeNull(); // 'cu' 가 단어 중간에 있음
    expect(guessCategoryName("KT 통신요금")).toBe("통신");
    expect(guessCategoryName("CU 강남점")).toBe("식비");
  });
  it("알 수 없으면 null", () => {
    expect(guessCategoryName("동네 철물점")).toBeNull();
  });
});
