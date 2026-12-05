import Papa from "papaparse";
import { parseDateKey, toDateKey } from "@/lib/dates";

// CSV 업로드: 헤더 자동 매핑 → 행 단위 검증 → 정규화된 행 + 오류 리포트

export type CsvField = "date" | "amount" | "merchant" | "category" | "memo" | "type";

export const FIELD_LABELS: Record<CsvField, string> = {
  date: "날짜",
  amount: "금액",
  merchant: "사용처",
  category: "카테고리",
  memo: "메모",
  type: "구분(고정/변동)",
};

const HEADER_ALIASES: Record<CsvField, string[]> = {
  date: ["date", "날짜", "거래일", "거래일자", "이용일", "이용일자", "사용일", "승인일", "승인일자", "일자"],
  amount: ["amount", "금액", "이용금액", "사용금액", "결제금액", "승인금액", "출금액", "출금", "지출"],
  merchant: ["merchant", "사용처", "가맹점", "가맹점명", "이용가맹점", "상호", "내용", "적요", "거래처", "description"],
  category: ["category", "카테고리", "분류", "업종"],
  memo: ["memo", "메모", "비고", "note"],
  type: ["type", "구분", "고정변동", "유형"],
};

export type RawRow = Record<string, string>;

export function parseCsvText(text: string): { headers: string[]; rows: RawRow[]; errors: string[] } {
  // BOM 제거
  const clean = text.replace(/^﻿/, "");
  const result = Papa.parse<RawRow>(clean, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return {
    headers: (result.meta.fields ?? []).filter(Boolean),
    rows: result.data,
    errors: result.errors.slice(0, 20).map((e) => `${e.row !== undefined ? `${e.row + 2}행: ` : ""}${e.message}`),
  };
}

export function guessMapping(headers: string[]): Partial<Record<CsvField, string>> {
  const mapping: Partial<Record<CsvField, string>> = {};
  const norm = (s: string) => s.toLowerCase().replace(/[\s_()\-]/g, "");
  for (const field of Object.keys(HEADER_ALIASES) as CsvField[]) {
    const aliases = HEADER_ALIASES[field].map(norm);
    const hit = headers.find((h) => aliases.includes(norm(h)));
    if (hit) mapping[field] = hit;
  }
  return mapping;
}

/** "2026.11.03", "2026/11/3", "20261103", "2026-11-03 12:30" 등을 YYYY-MM-DD 로 */
export function normalizeDate(input: string): string | null {
  const s = input.trim();
  let m = /^(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/.exec(s);
  if (!m) m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (!m) return null;
  const key = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const d = parseDateKey(key);
  return d ? toDateKey(d) : null;
}

/** "12,000", "₩12,000원", "-12000" → 12000 (지출은 양수로 저장, 0 이하는 null) */
export function normalizeAmount(input: string | number): number | null {
  if (typeof input === "number") return Number.isFinite(input) && input !== 0 ? Math.round(Math.abs(input)) : null;
  const s = input.replace(/[₩원,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Math.abs(Number(s)));
  return n > 0 ? n : null;
}

export function normalizeType(input?: string | null): "FIXED" | "VARIABLE" | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  if (["fixed", "고정", "고정비"].includes(s)) return "FIXED";
  if (["variable", "변동", "변동비"].includes(s)) return "VARIABLE";
  return null;
}

export type NormalizedRow = {
  line: number; // 원본 CSV 줄 번호(헤더=1)
  date: string;
  amount: number;
  merchant: string;
  category: string | null;
  memo: string | null;
  type: "FIXED" | "VARIABLE" | null;
};

export type RowError = { line: number; message: string };

export function normalizeRows(
  rows: { date?: string; amount?: string | number; merchant?: string; category?: string | null; memo?: string | null; type?: string | null }[],
  lineOffset = 2,
): { valid: NormalizedRow[]; errors: RowError[] } {
  const valid: NormalizedRow[] = [];
  const errors: RowError[] = [];
  rows.forEach((r, i) => {
    const line = i + lineOffset;
    const date = normalizeDate(String(r.date ?? ""));
    if (!date) return errors.push({ line, message: `날짜를 인식할 수 없습니다: "${r.date ?? ""}"` });
    const amount = normalizeAmount(r.amount ?? "");
    if (!amount) return errors.push({ line, message: `금액이 올바르지 않습니다: "${r.amount ?? ""}"` });
    if (amount > 1_000_000_000) return errors.push({ line, message: "금액이 너무 큽니다." });
    const merchant = String(r.merchant ?? "").trim().slice(0, 100);
    if (!merchant) return errors.push({ line, message: "사용처가 비어 있습니다." });
    valid.push({
      line,
      date,
      amount,
      merchant,
      category: r.category?.trim() || null,
      memo: r.memo?.trim().slice(0, 300) || null,
      type: normalizeType(r.type),
    });
  });
  return { valid, errors };
}

/** 중복 판별 키: 같은 날짜·금액·사용처 */
export function dedupeKey(date: string, amount: number, merchant: string): string {
  return `${date}|${amount}|${merchant.trim().toLowerCase()}`;
}
