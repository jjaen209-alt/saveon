"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Target, Trophy, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, CardHeader, ErrorState, Input, LoadingBlock, Progress, useToast } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { CompareBars, TrendBars } from "@/components/charts";
import { api, errorMessage } from "@/lib/client/api";
import type { AiReportItem, Dashboard } from "@/lib/client/types";
import { addMonths, currentMonthKey } from "@/lib/dates";
import { monthLabel, percent, won } from "@/lib/format";
import { cn } from "@/lib/cn";

type Goal = { month: string; targetAmount: number };

export default function GoalsPage() {
  const { version, bump } = useApp();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonthKey());
  const [data, setData] = useState<Dashboard | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [ai, setAi] = useState<AiReportItem | null>(null);
  const [error, setError] = useState("");
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [d, g, r] = await Promise.all([
        api<Dashboard>(`/api/dashboard?month=${month}`),
        api<{ goals: Goal[] }>("/api/goals"),
        api<{ reports: AiReportItem[] }>(`/api/ai/reports?month=${month}`),
      ]);
      setData(d);
      setGoals(g.goals);
      setAi(r.reports[0] ?? null);
      setTarget(d.goal ? String(d.goal.targetAmount) : "");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [month]);
  useEffect(() => {
    void load();
  }, [load, version]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("/api/goals", { method: "PUT", json: { month, targetAmount: Number(target) } });
      toast("목표를 저장했습니다.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <LoadingBlock />;

  const prevTotal = data.previous.total;
  const suggestion = prevTotal > 0 ? Math.round((prevTotal * 0.9) / 10000) * 10000 : 0;
  const compare = data.categories
    .filter((c) => c.amount > 0 || c.prevAmount > 0)
    .slice(0, 8)
    .map((c) => ({ name: c.name, current: c.amount, previous: c.prevAmount }));
  const history = data.trend
    .map((t) => {
      const g = goals.find((x) => x.month === t.month);
      return { ...t, target: g?.targetAmount ?? null };
    })
    .reverse();

  return (
    <>
      <PageHeader title="절약 목표 · 리포트" description="월 예산 목표를 세우고 달성률과 월별 변화를 확인하세요." action={<MonthPicker value={month} onChange={setMonth} />} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={`${monthLabel(month)} 예산 목표`} description="이번 달 총지출 상한을 정하면 남은 금액과 달성률을 알려드려요." />
          {data.goal ? (
            <div>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-sm text-muted">사용 {won(data.goal.spent)} / 목표 {won(data.goal.targetAmount)}</p>
                  <p className={cn("mt-1 text-2xl font-extrabold", data.goal.remaining >= 0 ? "text-ink" : "text-red-500")}>
                    {data.goal.remaining >= 0 ? `${won(data.goal.remaining)} 남음` : `${won(-data.goal.remaining)} 초과`}
                  </p>
                </div>
                <span className="num text-3xl font-extrabold text-brand-600">{percent(data.goal.usedRate)}</span>
              </div>
              <div className="mt-3">
                <Progress value={data.goal.usedRate} tone={data.goal.usedRate > 100 ? "red" : data.goal.usedRate > 85 ? "amber" : "brand"} />
              </div>
              {data.isCurrentMonth && (
                <p className="mt-3 text-sm text-gray-600">
                  지금 속도라면 월말 예상 지출은 <b className="num">{won(data.projectedTotal)}</b>로 목표의 <b>{percent(data.goal.projectedRate)}</b>입니다.
                  {data.goal.projectedRate <= 100 ? " 목표 달성이 예상돼요! 🎉" : ` 하루 ${won(Math.max(0, data.goal.remaining) / Math.max(1, data.daysInMonth - data.dayOfMonth + 1))} 이내로 쓰면 목표를 지킬 수 있어요.`}
                </p>
              )}
            </div>
          ) : (
            <p className="mb-2 text-sm text-gray-600">아직 목표가 없어요.{suggestion > 0 && ` 지난달 지출(${won(prevTotal)})보다 10% 적은 ${won(suggestion)}부터 시작해보세요.`}</p>
          )}
          <form onSubmit={save} className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Input
              inputMode="numeric"
              placeholder="목표 금액(원)"
              value={target ? Number(target).toLocaleString("ko-KR") : ""}
              onChange={(e) => setTarget(e.target.value.replace(/[^0-9]/g, ""))}
              aria-label="목표 금액"
              className="sm:max-w-xs"
            />
            <Button type="submit" loading={saving} disabled={!target}>
              <Target className="size-4" /> {data.goal ? "목표 수정" : "목표 설정"}
            </Button>
            {!data.goal && suggestion > 0 && (
              <Button type="button" variant="ghost" onClick={() => setTarget(String(suggestion))}>
                추천값 사용
              </Button>
            )}
          </form>
        </Card>

        <Card>
          <CardHeader title="월간 요약" />
          <dl className="space-y-3 text-sm">
            <Row label="총지출" value={won(data.summary.total)} />
            <Row label="지난달" value={won(prevTotal)} />
            <Row
              label="변화"
              value={data.change === null ? "-" : `${data.change > 0 ? "+" : ""}${data.change.toFixed(1)}%`}
              tone={data.change === null ? "" : data.change > 0 ? "text-red-500" : "text-brand-600"}
            />
            <Row label="고정비" value={won(data.summary.fixed)} />
            <Row label="변동비" value={won(data.summary.variable)} />
            <Row label="거래 건수" value={`${data.summary.count}건`} />
            <Row label="예상 절약 가능" value={`월 ${won(data.savings.total)}`} tone="text-brand-700" />
          </dl>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="카테고리별 전월 비교" description={`${monthLabel(addMonths(month, -1))} vs ${monthLabel(month)}`} />
          {compare.length === 0 ? <p className="py-8 text-center text-sm text-muted">비교할 데이터가 없어요</p> : <CompareBars data={compare} />}
        </Card>
        <Card>
          <CardHeader title="6개월 추이" />
          <TrendBars data={data.trend} />
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title={<span className="flex items-center gap-2"><Trophy className="size-4 text-amber-500" />월별 목표 달성 기록</span>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="py-2">월</th>
                <th className="py-2 text-right">지출</th>
                <th className="py-2 text-right">목표</th>
                <th className="py-2 text-right">결과</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.map((h) => {
                const ongoing = h.month === currentMonthKey();
                const ok = h.target !== null && h.total <= h.target;
                return (
                  <tr key={h.month}>
                    <td className="py-2.5 font-medium">{monthLabel(h.month)}</td>
                    <td className="num py-2.5 text-right">{won(h.total)}</td>
                    <td className="num py-2.5 text-right text-muted">{h.target ? won(h.target) : "-"}</td>
                    <td className="py-2.5 text-right">
                      {h.target === null ? (
                        <span className="text-xs text-gray-300">목표 없음</span>
                      ) : ongoing ? (
                        <Badge tone="blue">진행 중 {percent((h.total / h.target) * 100)}</Badge>
                      ) : ok ? (
                        <Badge tone="brand">달성 · {won(h.target - h.total)} 절약</Badge>
                      ) : (
                        <Badge tone="red">{won(h.total - h.target)} 초과</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-brand-600" />AI 월간 리포트</span>} />
        {ai ? (
          <div>
            <p className="font-bold">{ai.result.headline}</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-700">{ai.result.summary}</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-700">{ai.result.goalComment}</p>
            <Link href="/insights" className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">
              전체 분석 보기 →
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">이 달의 AI 분석 리포트가 아직 없어요.</p>
            <Link href="/insights">
              <Button variant="secondary" size="sm">AI 분석 받기</Button>
            </Link>
          </div>
        )}
      </Card>
    </>
  );
}

function Row({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className={cn("num font-semibold", tone)}>{value}</dd>
    </div>
  );
}
