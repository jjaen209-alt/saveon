"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, ShieldCheck, History } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Button, Card, CardHeader, EmptyState, ErrorState, LoadingBlock, Segmented, useToast } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { AiReportView } from "@/components/ai-report";
import { api, errorMessage } from "@/lib/client/api";
import type { AiReportItem } from "@/lib/client/types";
import { currentMonthKey } from "@/lib/dates";
import { monthLabel } from "@/lib/format";

const fmtTime = (s: string) =>
  new Date(s).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function InsightsPage() {
  const { me, version } = useApp();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonthKey());
  const [sample, setSample] = useState<"include" | "exclude">("include");
  const [reports, setReports] = useState<AiReportItem[] | null>(null);
  const [selected, setSelected] = useState<AiReportItem | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<{ reports: AiReportItem[] }>(`/api/ai/reports?month=${month}`);
      setReports(r.reports);
      setSelected(r.reports[0] ?? null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [month]);
  useEffect(() => {
    void load();
  }, [load, version]);

  const run = async () => {
    setRunning(true);
    setRunError("");
    try {
      const r = await api<{ report: AiReportItem }>("/api/ai/analyze", { method: "POST", json: { month, sample } });
      setReports((prev) => [r.report, ...(prev ?? [])]);
      setSelected(r.report);
      toast("AI 분석이 완료되었습니다.");
    } catch (e) {
      setRunError(errorMessage(e));
    } finally {
      setRunning(false);
    }
  };

  const hasSample = (me?.counts.sampleTransactions ?? 0) + (me?.counts.sampleSubscriptions ?? 0) > 0;

  return (
    <>
      <PageHeader
        title="AI 소비 분석"
        description="Claude AI가 소비 패턴을 분석하고 절약 방법을 추천합니다."
        action={
          <>
            {hasSample && (
              <Segmented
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

      <Card className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <div className="rounded-xl bg-brand-50 p-2.5 text-brand-600">
            <Sparkles className="size-5" />
          </div>
          <div>
            <p className="font-semibold">{monthLabel(month)} 소비를 분석할까요?</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
              <ShieldCheck className="size-3.5" /> 거래 원본이 아닌 카테고리별 합계 등 요약 정보만 AI에 전달됩니다.
            </p>
          </div>
        </div>
        <Button onClick={run} loading={running} disabled={me?.aiEnabled === false} size="lg">
          <Sparkles className="size-4" /> {running ? "분석 중..." : selected ? "다시 분석하기" : "AI 분석 시작"}
        </Button>
      </Card>

      {me?.aiEnabled === false && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          서버에 Claude API 키(ANTHROPIC_API_KEY)가 설정되지 않아 AI 분석을 사용할 수 없습니다. 대시보드의 규칙 기반 분석은 계속 이용할 수 있어요.
        </p>
      )}
      {runError && (
        <div className="mb-4">
          <ErrorState message={runError} onRetry={run} />
        </div>
      )}
      {running && <LoadingBlock label="Claude가 소비 내역을 분석하고 있어요. 보통 20~60초 정도 걸립니다..." />}

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !reports ? (
        <LoadingBlock />
      ) : !selected ? (
        !running && (
          <Card>
            <EmptyState icon={<Sparkles className="size-6" />} title="아직 이 달의 AI 분석이 없어요" description="위의 버튼을 눌러 첫 분석을 받아보세요." />
          </Card>
        )
      ) : (
        <div className="grid gap-4 xl:grid-cols-4">
          <div className="xl:col-span-3">
            <AiReportView result={selected.result} meta={fmtTime(selected.createdAt)} />
          </div>
          {reports.length > 1 && (
            <Card className="h-fit">
              <CardHeader title={<span className="flex items-center gap-2"><History className="size-4" />분석 이력</span>} />
              <ul className="space-y-1">
                {reports.map((r) => (
                  <li key={r.id}>
                    <button
                      onClick={() => setSelected(r)}
                      className={`w-full rounded-lg px-3 py-2 text-left text-sm ${selected.id === r.id ? "bg-brand-50 font-semibold text-brand-700" : "hover:bg-gray-50"}`}
                    >
                      {fmtTime(r.createdAt)}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
