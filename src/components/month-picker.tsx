"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, currentMonthKey } from "@/lib/dates";
import { monthLabel } from "@/lib/format";

export function MonthPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  const isCurrent = value >= currentMonthKey();
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-white p-1">
      <button className="rounded-lg p-1.5 text-muted hover:bg-gray-100" onClick={() => onChange(addMonths(value, -1))} aria-label="이전 달">
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-24 text-center text-sm font-bold">{monthLabel(value)}</span>
      <button
        className="rounded-lg p-1.5 text-muted hover:bg-gray-100 disabled:opacity-30"
        onClick={() => onChange(addMonths(value, 1))}
        disabled={isCurrent}
        aria-label="다음 달"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
