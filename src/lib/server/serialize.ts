import { toDateKey } from "@/lib/dates";
import { monthlyCost, type Cycle } from "@/lib/subscriptions";

export function serializeTx(t: {
  id: string;
  date: Date;
  amount: number;
  merchant: string;
  memo: string | null;
  categoryId: string | null;
  type: string;
  source: string;
  isSample: boolean;
  category?: { name: string; color: string } | null;
}) {
  return {
    id: t.id,
    date: toDateKey(t.date),
    amount: t.amount,
    merchant: t.merchant,
    memo: t.memo,
    categoryId: t.categoryId,
    category: t.category ?? null,
    type: t.type,
    source: t.source,
    isSample: t.isSample,
  };
}

export function serializeSub(s: {
  id: string;
  name: string;
  amount: number;
  cycle: string;
  nextBillingDate: Date;
  categoryId: string | null;
  lastUsedAt: Date | null;
  memo: string | null;
  isActive: boolean;
  autoRecord: boolean;
  isSample: boolean;
  category?: { name: string; color: string } | null;
}) {
  return {
    id: s.id,
    name: s.name,
    amount: s.amount,
    cycle: s.cycle,
    monthlyCost: monthlyCost(s.amount, s.cycle as Cycle),
    nextBillingDate: toDateKey(s.nextBillingDate),
    categoryId: s.categoryId,
    category: s.category ?? null,
    lastUsedAt: s.lastUsedAt ? toDateKey(s.lastUsedAt) : null,
    memo: s.memo,
    isActive: s.isActive,
    autoRecord: s.autoRecord,
    isSample: s.isSample,
  };
}
