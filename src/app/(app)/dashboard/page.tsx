"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarClock, PiggyBank, Sparkles, TrendingUp, Wallet, Repeat, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Progress, SampleBadge, Segmented, Skeleton, useToast } from "@/components/ui";
import { CategoryDonut, CumulativeLines, TrendBars } from "@/components/charts";
import { MonthPicker } from "@/components/month-picker";
import { api, errorMessage } from "@/lib/client/api";
import type { Dashboard } from "@/lib/client/types";
import { currentMonthKey } from "@/lib/dates";
import { dateLabel, monthLabel, percent, won } from "@/lib/format";
import { cn } from "@/lib/cn";

type SampleMode = "include" | "exclude";

export default function DashboardPage() {
  const { version, bump } = useApp();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonthKey());
  const [sample, setSample] = useState<SampleMode>("include");
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [loadingSample, setLoadingSample] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api<Dashboard>(`/api/dashboard?month=${month}&sample=${sample}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [month, sample]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const loadSample = async () => {
    setLoadingSample(true);
    try {
      await api("/api/sample", { method: "POST" });
      toast("샘플 데이터를 불러왔습니다.");
      bump();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingSample(false);
    }
  };

  const header = (
    <PageHeader
      title="대시보드"
      description={`${monthLabel(month)} 소비 현황`}
      action={
        <>
          {data?.hasSample && (
            <Segmented<SampleMode>
              value={sample}
              onChange={setSample}
              options={[
                { value: "include", label: "샘플 포함" },
                { value: "exclude", label: "실제 데이터만" },
              ]}
            />
          )}
          <MonthPicker value={month} onChange={setMonth} />
        </>
      }
    />
  );

  if (error) return (<>{header}<ErrorState message={error} onRetry={load} /></>);
  if (!data) return (<>{header}<DashboardSkeleton /></>);

  const isEmpty = data.summary.count === 0 && data.subscriptions.count === 0 && data.trend.every((t) => t.total === 0);
  if (isEmpty) {
    return (
      <>
        {header}
        <Card>
          <EmptyState
            icon={<Wallet className="size-6" />}
            title="아직 소비 내역이 없어요"
            description="소비 내역을 직접 입력하거나 CSV 파일을 올려보세요. 먼저 둘러보고 싶다면 샘플 데이터를 불러올 수 있어요. 샘플은 언제든 한 번에 삭제할 수 있습니다."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/transactions">
                  <Button>내역 추가하기</Button>
                </Link>
                <Button variant="outline" onClick={loadSample} loading={loadingSample}>
                  샘플 데이터로 체험
                </Button>
              </div>
            }
          />
        </Card>
      </>
    );
  }

  const { summary } = data;
  const up = (data.change ?? 0) > 0;
  const fixedShare = summary.total > 0 ? (summary.fixed / summary.total) * 100 : 0;

  return (
    <>
      {header}

      {/* KPI */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="sm:col-span-2 xl:col-span-1">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted">
            <Wallet className="size-4" /> {data.isCurrentMonth ? "이번 달" : monthLabel(month)} 총지출
          </p>
          <p className="num mt-2 text-3xl font-extrabold tracking-tight">{won(summary.total)}</p>
          {data.change !== null ? (
            <p className={cn("mt-1.5 flex items-center gap-1 text-sm font-semibold", up ? "text-red-500" : "text-brand-600")}>
              {up ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}
              {data.isCurrentMonth ? "지난달 같은 기간 대비" : "전월 대비"} {percent(Math.abs(data.change))} {up ? "증가" : "감소"}
            </p>
          ) : (
            <p className="mt-1.5 text-sm text-muted">비교할 지난달 데이터가 없어요</p>
          )}
          {data.isCurrentMonth && (
            <p className="mt-3 text-xs text-muted">
              이 추세라면 월말 예상 <b className="num text-ink">{won(data.projectedTotal)}</b>
            </p>
          )}
        </Card>

        <Card>
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted">
            <TrendingUp className="size-4" /> 고정비 · 변동비
          </p>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-gray-100">
            <div className="bg-indigo-500" style={{ width: `${fixedShare}%` }} />
            <div className="bg-brand-500" style={{ width: `${100 - fixedShare}%` }} />
          </div>
          <dl className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="flex items-center gap-1.5 text-gray-600"><span className="size-2 rounded-full bg-indigo-500" />고정비</dt>
              <dd className="num font-semibold">{won(summary.fixed)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="flex items-center gap-1.5 text-gray-600"><span className="size-2 rounded-full bg-brand-500" />변동비</dt>
              <dd className="num font-semibold">{won(summary.variable)}</dd>
            </div>
          </dl>
        </Card>

        <Card>
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted">
            <Repeat className="size-4" /> 정기 결제
          </p>
          <p className="num mt-2 text-2xl font-extrabold">{won(data.subscriptions.monthlyTotal)}</p>
          <p className="mt-1 text-sm text-muted">활성 구독 {data.subscriptions.count}개 · 월 환산</p>
          {data.subscriptions.findings.length > 0 && (
            <Badge tone="red" className="mt-3">
              <AlertTriangle className="size-3" /> 점검 필요 {data.subscriptions.findings.length}건
            </Badge>
          )}
        </Card>

        <Card className="border-brand-200 bg-gradient-to-br from-brand-50 to-white">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-brand-800">
            <PiggyBank className="size-4" /> 예상 절약 가능 금액
          </p>
          <p className="num mt-2 text-2xl font-extrabold text-brand-700">월 {won(Math.max(data.savings.total, data.ai?.result.estimatedMonthlySaving ?? 0))}</p>
          <p className="mt-1 text-xs text-brand-900/70">
            구독 정리 {won(data.savings.subscription)} · 과다 지출 조정 {won(data.savings.spending)}
            {data.ai && <> · AI 추천 기준 {won(data.ai.result.estimatedMonthlySaving)}</>}
          </p>
          <Link href="/insights" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            <Sparkles className="size-4" /> AI 절약 방법 보기
          </Link>
        </Card>
      </div>

      {/* 목표 */}
      {data.goal ? (
        <Card className="mt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">이번 달 예산 목표 {won(data.goal.targetAmount)}</p>
              <p className="mt-0.5 text-sm text-muted">
                {data.goal.remaining >= 0 ? `${won(data.goal.remaining)} 남았어요` : `${won(-data.goal.remaining)} 초과했어요`}
                {data.isCurrentMonth && ` · 월말 예상 사용률 ${percent(data.goal.projectedRate)}`}
              </p>
            </div>
            <span className="num text-lg font-extrabold">{percent(data.goal.usedRate)}</span>
          </div>
          <div className="mt-3">
            <Progress value={data.goal.usedRate} tone={data.goal.usedRate > 100 ? "red" : data.goal.usedRate > 85 ? "amber" : "brand"} />
          </div>
        </Card>
      ) : (
        <Card className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600">이번 달 예산 목표를 설정하면 달성률을 추적해 드려요.</p>
          <Link href="/goals">
            <Button variant="secondary" size="sm">목표 설정하기</Button>
          </Link>
        </Card>
      )}

      {/* 차트 */}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="카테고리별 지출" description="전월 대비 변화 포함" />
          {data.categories.filter((c) => c.amount > 0).length === 0 ? (
            <EmptyState title="이번 달 지출이 없어요" />
          ) : (
            <>
              <CategoryDonut data={data.categories.filter((c) => c.amount > 0)} />
              <ul className="mt-4 space-y-2.5">
                {data.categories.filter((c) => c.amount > 0).slice(0, 7).map((c) => (
                  <li key={c.name} className="flex items-center gap-2 text-sm">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                    <span className="flex-1 truncate text-gray-700">{c.name}</span>
                    <span className="num w-12 text-right text-xs text-muted">{percent(c.share)}</span>
                    <span className="num w-24 text-right font-semibold">{won(c.amount)}</span>
                    <span className={cn("num w-14 text-right text-xs font-semibold", c.change === null ? "text-gray-300" : c.change > 0 ? "text-red-500" : "text-brand-600")}>
                      {c.change === null ? "신규" : `${c.change > 0 ? "+" : ""}${c.change.toFixed(0)}%`}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <div className="grid gap-4 lg:col-span-3">
          <Card>
            <CardHeader title="일별 누적 지출" description="이번 달과 지난달 같은 날짜 비교" />
            <CumulativeLines data={data.daily} />
          </Card>
          <Card>
            <CardHeader title="최근 6개월 추이" description="고정비와 변동비" />
            <TrendBars data={data.trend} />
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="과다 지출 감지" description="최근 3개월 평균 대비" />
          {data.overspends.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">평소보다 크게 늘어난 지출이 없어요 👍</p>
          ) : (
            <ul className="space-y-3">
              {data.overspends.map((o) => (
                <li key={o.name} className="rounded-xl bg-red-50/60 p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">{o.name}</span>
                    <Badge tone="red">+{((o.ratio - 1) * 100).toFixed(0)}%</Badge>
                  </div>
                  <p className="num mt-1 text-xs text-gray-600">
                    이번 달 {won(o.amount)} · 평균 {won(o.baseline)} · {won(o.excess)} 초과
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="다가오는 결제" description="14일 이내" action={<Link href="/subscriptions" className="text-sm font-semibold text-brand-600">전체</Link>} />
          {data.subscriptions.upcoming.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">2주 안에 예정된 결제가 없어요</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.subscriptions.upcoming.map((u) => (
                <li key={u.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <CalendarClock className="size-4 text-muted" />
                  <span className="flex-1 truncate">
                    {u.name} {u.isSample && <SampleBadge />}
                  </span>
                  <span className="text-xs text-muted">{dateLabel(u.date)}</span>
                  <span className="num font-semibold">{won(u.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="많이 쓴 곳 TOP 5" />
          {data.topMerchants.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">이번 달 내역이 없어요</p>
          ) : (
            <ol className="space-y-2.5">
              {data.topMerchants.map((m, i) => (
                <li key={m.merchant} className="flex items-center gap-3 text-sm">
                  <span className="flex size-6 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-500">{i + 1}</span>
                  <span className="flex-1 truncate">{m.merchant}</span>
                  <span className="text-xs text-muted">{m.count}회</span>
                  <span className="num font-semibold">{won(m.amount)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {data.subscriptions.findings.length > 0 && (
        <Card className="mt-4">
          <CardHeader title="정기 결제 점검" description="중복 구독·장기 미사용 결제" action={<Link href="/subscriptions" className="text-sm font-semibold text-brand-600">관리하기</Link>} />
          <ul className="grid gap-3 md:grid-cols-2">
            {data.subscriptions.findings.map((f) => (
              <li key={f.title} className="rounded-xl border border-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold">{f.title}</p>
                  <Badge tone="brand">월 {won(f.monthlySaving)} 절약</Badge>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">{f.description}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36" />
        ))}
      </div>
      <Skeleton className="h-20" />
      <div className="grid gap-4 lg:grid-cols-5">
        <Skeleton className="h-96 lg:col-span-2" />
        <Skeleton className="h-96 lg:col-span-3" />
      </div>
    </div>
  );
}
