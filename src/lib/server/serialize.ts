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

export function serializePurchase(p: {
  id: string;
  input: string;
  itemName: string;
  price: number | null;
  verdict: string;
  result: unknown;
  model: string;
  status: string;
  createdAt: Date;
}) {
  return {
    id: p.id,
    input: p.input,
    itemName: p.itemName,
    price: p.price,
    verdict: p.verdict,
    result: p.result as import("@/lib/ai/purchase-schema").PurchaseAnalysisResult,
    model: p.model,
    status: p.status as "ANALYZED" | "WISHLIST" | "PURCHASED" | "DROPPED",
    createdAt: p.createdAt.toISOString(),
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

export function serializeAsset(a: { id: string; name: string; kind: string; amount: number; updatedAt: Date }) {
  return { id: a.id, name: a.name, kind: a.kind, amount: a.amount, updatedAt: a.updatedAt.toISOString() };
}
