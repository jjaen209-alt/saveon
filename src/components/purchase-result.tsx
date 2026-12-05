"use client";

import { ListPlus, Check, X } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import type { Purchase } from "@/lib/client/types";
import type { PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import { won } from "@/lib/format";
import { cn } from "@/lib/cn";

export const verdictTone = (v: string) => (v === "구매 추천" ? "brand" : v === "보류" ? "amber" : "red");

function Score({ label, s }: { label: string; s: PurchaseAnalysisResult["necessity"] }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{label}</p>
        <span className="flex gap-0.5" aria-label={`${s.score}점`}>
          {[1, 2, 3, 4, 5].map((i) => (
            <span key={i} className={cn("size-2 rounded-full", i <= s.score ? "bg-brand-500" : "bg-gray-200")} />
          ))}
        </span>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{s.comment}</p>
    </div>
  );
}

/** 구매 타당성 분석 카드 (챗봇 답변 아래와 기록 보기에서 함께 사용) */
export function PurchaseResult({ p, onStatus }: { p: Purchase; onStatus: (p: Purchase, s: Purchase["status"], msg: string) => void }) {
  const r = p.result;
  const tone = verdictTone(r.verdict);
  return (
    <div className="space-y-4">
      <Card className={cn(tone === "brand" && "border-brand-200 bg-brand-50/40", tone === "amber" && "border-amber-200 bg-amber-50/40", tone === "red" && "border-red-200 bg-red-50/40")}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-extrabold">{r.itemName}</h2>
          <Badge tone={tone}>{r.verdict}</Badge>
          {p.price ? <span className="num text-sm font-semibold text-gray-600">{won(p.price)}</span> : null}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-gray-700">{r.summary}</p>
        {r.suggestedWaitDays ? <p className="mt-2 text-sm font-semibold text-amber-700">{r.suggestedWaitDays}일 더 고민해보는 걸 추천해요.</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {p.status === "WISHLIST" ? (
            <Button variant="outline" size="sm" onClick={() => onStatus(p, "ANALYZED", "구매 예정에서 제외했습니다.")}>
              <X className="size-4" /> 구매 예정에서 제외
            </Button>
          ) : (
            <Button size="sm" onClick={() => onStatus(p, "WISHLIST", "구매 예정 목록에 추가했습니다.")} disabled={p.status === "PURCHASED"}>
              <ListPlus className="size-4" /> 구매 예정에 추가
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onStatus(p, "PURCHASED", "구매함으로 표시했습니다.")} disabled={p.status === "PURCHASED"}>
            <Check className="size-4" /> 구매했어요
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onStatus(p, "DROPPED", "구매하지 않기로 했어요.")} disabled={p.status === "DROPPED"}>
            안 사기로 했어요
          </Button>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Score label="구매 필요성" s={r.necessity} />
        <Score label="가격 대비 가치" s={r.valueForMoney} />
        <div className="rounded-xl border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">예산 대비 부담</p>
            <Badge tone={r.budgetImpact.level === "부담 큼" ? "red" : r.budgetImpact.level === "보통" ? "amber" : "brand"}>{r.budgetImpact.level}</Badge>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{r.budgetImpact.comment}</p>
          {r.budgetImpact.percentOfMonthlySpending !== null && <p className="num mt-1 text-xs text-muted">이번 달 예상 지출의 약 {r.budgetImpact.percentOfMonthlySpending.toFixed(0)}%</p>}
        </div>
        <div className="rounded-xl border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">기존 제품과 중복</p>
            <Badge tone={r.duplication.level === "높음" ? "red" : r.duplication.level === "중간" ? "amber" : "gray"}>{r.duplication.level}</Badge>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{r.duplication.comment}</p>
        </div>
        <div className="rounded-xl border border-line p-3 sm:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">구매 우선순위</p>
            <Badge tone={r.priority.level === "높음" ? "brand" : r.priority.level === "보통" ? "blue" : "gray"}>{r.priority.level}</Badge>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{r.priority.comment}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader title="구매 전 고려사항" />
          <ul className="space-y-2 text-sm leading-relaxed text-gray-700">
            {r.considerations.map((c, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500" />
                {c}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="이런 대안도 있어요" />
          {r.alternatives.length === 0 ? (
            <p className="text-sm text-muted">특별한 대안이 없어요.</p>
          ) : (
            <ul className="space-y-2 text-sm leading-relaxed text-gray-700">
              {r.alternatives.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-sky-500" />
                  {c}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
