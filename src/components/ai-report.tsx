"use client";

import { Lightbulb, TrendingUp, Scissors, Flame, Target } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui";
import type { AiAnalysis } from "@/lib/ai/schema";
import { won } from "@/lib/format";

/** Claude 분석 결과 렌더링 */
export function AiReportView({ result, meta }: { result: AiAnalysis; meta?: string }) {
  return (
    <div className="space-y-4">
      <Card className="border-brand-200 bg-gradient-to-br from-brand-50 via-white to-white">
        <p className="text-xs font-semibold text-brand-700">AI 소비 분석{meta ? ` · ${meta}` : ""}</p>
        <h2 className="mt-1 text-xl font-extrabold leading-snug">{result.headline}</h2>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">{result.summary}</p>
        <div className="mt-4 inline-flex items-baseline gap-2 rounded-xl bg-brand-600 px-4 py-2 text-white">
          <span className="text-sm">예상 월 절약액</span>
          <span className="num text-xl font-extrabold">{won(result.estimatedMonthlySaving)}</span>
        </div>
      </Card>

      <Card>
        <CardHeader title={<span className="flex items-center gap-2"><Lightbulb className="size-4 text-brand-600" />실천 가능한 절약 방법</span>} />
        <ol className="space-y-3">
          {result.actions.map((a, i) => (
            <li key={i} className="flex gap-3 rounded-xl border border-line p-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{a.title}</p>
                  <Badge tone={a.difficulty === "쉬움" ? "brand" : a.difficulty === "보통" ? "blue" : "amber"}>{a.difficulty}</Badge>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{a.detail}</p>
              </div>
              <span className="num shrink-0 text-sm font-bold text-brand-700">월 {won(a.expectedMonthlySaving)}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><TrendingUp className="size-4 text-sky-600" />소비 패턴</span>} />
          <ul className="space-y-3">
            {result.patterns.map((p, i) => (
              <li key={i}>
                <p className="text-sm font-semibold">{p.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-gray-600">{p.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Flame className="size-4 text-red-500" />과도한 지출</span>} />
          {result.overspending.length === 0 ? (
            <p className="text-sm text-muted">특별히 과도한 지출 항목은 발견되지 않았어요.</p>
          ) : (
            <ul className="space-y-3">
              {result.overspending.map((o, i) => (
                <li key={i} className="rounded-xl bg-red-50/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{o.category}</p>
                    <span className="num text-sm font-bold">{won(o.amount)}</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-600">{o.reason}</p>
                  <p className="mt-1 text-xs font-medium text-brand-700">→ {o.suggestion}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Scissors className="size-4 text-violet-600" />정리 추천 구독</span>} />
          {result.subscriptionsToCancel.length === 0 ? (
            <p className="text-sm text-muted">정리할 구독이 없어요.</p>
          ) : (
            <ul className="divide-y divide-line">
              {result.subscriptionsToCancel.map((s, i) => (
                <li key={i} className="py-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">{s.name}</span>
                    <span className="num font-semibold">월 {won(s.monthlyCost)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-gray-600">{s.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Target className="size-4 text-amber-600" />목표 코멘트</span>} />
          <p className="text-sm leading-relaxed text-gray-700">{result.goalComment}</p>
        </Card>
      </div>
    </div>
  );
}
