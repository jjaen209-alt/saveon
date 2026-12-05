import type { MonthAnalysis } from "@/lib/server/data";
import type { AiAnalysis } from "@/lib/ai/schema";

// API 응답 타입 (서버 타입에서 파생, JSON 직렬화 후 형태)
export type Dashboard = MonthAnalysis & { ai: { result: AiAnalysis; createdAt: string } | null };

export type Tx = {
  id: string;
  date: string;
  amount: number;
  merchant: string;
  memo: string | null;
  categoryId: string | null;
  category: { name: string; color: string } | null;
  type: "FIXED" | "VARIABLE";
  source: "MANUAL" | "CSV" | "SUBSCRIPTION";
  isSample: boolean;
};

export type Sub = {
  id: string;
  name: string;
  amount: number;
  cycle: "WEEKLY" | "MONTHLY" | "YEARLY";
  monthlyCost: number;
  nextBillingDate: string;
  categoryId: string | null;
  category: { name: string; color: string } | null;
  lastUsedAt: string | null;
  memo: string | null;
  isActive: boolean;
  autoRecord: boolean;
  isSample: boolean;
};

export type Purchase = ReturnType<typeof import("@/lib/server/serialize").serializePurchase>;

export type AiReportItem = { id: string; month: string; result: AiAnalysis; model: string; createdAt: string };
