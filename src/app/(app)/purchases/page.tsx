"use client";

import { useCallback, useEffect, useState } from "react";
import { ShoppingBag, Sparkles, ListPlus, Check, Trash2, ShieldCheck, ListChecks, X } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, LoadingBlock, Segmented, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import type { Purchase } from "@/lib/client/types";
import { MAX_PURCHASE_INPUT, type PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import { won } from "@/lib/format";
import { cn } from "@/lib/cn";

type List = { items: Purchase[]; wishlistTotal: number; wishlistCount: number };
type Tab = "all" | "wishlist";

const EXAMPLES = [
  "에어팟 프로 2세대 29만원인데 지금 사도 될까?",
  "15만원짜리 운동화를 사고 싶은데 기존 운동화가 3개 있어.",
  "월급 300만원인데 80만원짜리 노트북을 구매해도 괜찮을까?",
];

const verdictTone = (v: string) => (v === "구매 추천" ? "brand" : v === "보류" ? "amber" : "red");

export default function PurchasesPage() {
  const { me } = useApp();
  const toast = useToast();
  const [text, setText] = useState("");
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");
  const [selected, setSelected] = useState<Purchase | null>(null);
  const [tab, setTab] = useState<Tab>("all");

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api<List>("/api/purchases"));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const analyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setRunError("");
    try {
      const r = await api<{ item: Purchase }>("/api/purchases", { method: "POST", json: { text } });
      setSelected(r.item);
      setText("");
      toast("구매 분석이 완료되었습니다.");
      await load();
    } catch (err) {
      setRunError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  const setStatus = async (p: Purchase, status: Purchase["status"], msg: string) => {
    try {
      const r = await api<{ item: Purchase }>(`/api/purchases/${p.id}`, { method: "PATCH", json: { status } });
      setSelected((s) => (s?.id === p.id ? r.item : s));
      toast(msg);
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const remove = async (p: Purchase) => {
    if (!confirm(`'${p.itemName}' 분석 기록을 삭제할까요?`)) return;
    try {
      await api(`/api/purchases/${p.id}`, { method: "DELETE" });
      setSelected((s) => (s?.id === p.id ? null : s));
      toast("삭제했습니다.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const list = data?.items.filter((i) => tab === "all" || i.status === "WISHLIST") ?? [];

  return (
    <>
      <PageHeader title="구매 분석" description="사고 싶은 물건을 자연어로 적으면 AI가 구매 타당성을 분석해요." />

      <Card className="mb-4">
        <form onSubmit={analyze} className="space-y-3">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_PURCHASE_INPUT}
            placeholder="예: 에어팟 프로 2세대 29만원인데 지금 사도 될까? (이미 가진 제품, 월급, 구매 이유를 함께 적으면 더 정확해요)"
            className="min-h-24"
            aria-label="구매 문의"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" onClick={() => setText(ex)} className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-200">
                {ex}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1 text-xs text-muted">
              <ShieldCheck className="size-3.5" /> 입력한 문장과 소비 요약(합계·예산 등)만 AI에 전달됩니다. {text.length}/{MAX_PURCHASE_INPUT}
            </p>
            <Button type="submit" loading={running} disabled={text.trim().length < 5 || me?.aiEnabled === false}>
              <Sparkles className="size-4" /> {running ? "분석 중..." : "구매 타당성 분석"}
            </Button>
          </div>
        </form>
        {me?.aiEnabled === false && <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">AI 키(ANTHROPIC_API_KEY)가 설정되지 않아 분석을 사용할 수 없습니다.</p>}
        {runError && (
          <div className="mt-3">
            <ErrorState message={runError} />
          </div>
        )}
      </Card>

      {running && <LoadingBlock label="소비 데이터와 함께 구매 타당성을 분석하고 있어요. 10~30초 걸려요..." />}

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="space-y-4 xl:col-span-3">
          {selected ? (
            <PurchaseResult p={selected} onStatus={setStatus} />
          ) : (
            !running && (
              <Card>
                <EmptyState icon={<ShoppingBag className="size-6" />} title="구매 분석 결과가 여기에 표시돼요" description="위에 사고 싶은 물건과 가격, 이유를 적고 분석해보세요." />
              </Card>
            )
          )}
        </div>

        <Card className="h-fit xl:col-span-2">
          <CardHeader
            title="구매 분석 기록"
            action={
              <Segmented<Tab>
                value={tab}
                onChange={setTab}
                options={[
                  { value: "all", label: "전체" },
                  { value: "wishlist", label: `구매 예정 ${data?.wishlistCount ?? 0}` },
                ]}
              />
            }
          />
          {tab === "wishlist" && data && data.wishlistCount > 0 && (
            <p className="mb-3 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-800">
              구매 예정 합계 <b className="num">{won(data.wishlistTotal)}</b>
            </p>
          )}
          {error ? (
            <ErrorState message={error} onRetry={load} />
          ) : !data ? (
            <LoadingBlock />
          ) : list.length === 0 ? (
            <EmptyState title={tab === "wishlist" ? "구매 예정 목록이 비어 있어요" : "아직 분석 기록이 없어요"} description={tab === "wishlist" ? "분석 결과에서 '구매 예정에 추가'를 눌러보세요." : undefined} />
          ) : (
            <ul className="divide-y divide-line">
              {list.map((p) => (
                <li key={p.id} className={cn("flex items-center gap-2 py-2.5", selected?.id === p.id && "bg-gray-50/70")}>
                  <button onClick={() => setSelected(p)} className="min-w-0 flex-1 text-left">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                      {p.itemName}
                      {p.status === "WISHLIST" && <ListChecks className="size-3.5 text-brand-600" aria-label="구매 예정" />}
                      {p.status === "PURCHASED" && <Badge tone="blue">구매함</Badge>}
                      {p.status === "DROPPED" && <Badge>안 사요</Badge>}
                    </p>
                    <p className="num text-xs text-muted">
                      {p.price ? won(p.price) : "가격 미상"} · {new Date(p.createdAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}
                    </p>
                  </button>
                  <Badge tone={verdictTone(p.verdict)}>{p.verdict}</Badge>
                  <button onClick={() => remove(p)} className="rounded-lg p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-600" aria-label="삭제">
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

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

function PurchaseResult({ p, onStatus }: { p: Purchase; onStatus: (p: Purchase, s: Purchase["status"], msg: string) => void }) {
  const r = p.result;
  const tone = verdictTone(r.verdict);
  return (
    <div className="space-y-4">
      <Card className={cn(tone === "brand" && "border-brand-200 bg-brand-50/40", tone === "amber" && "border-amber-200 bg-amber-50/40", tone === "red" && "border-red-200 bg-red-50/40")}>
        <p className="text-xs text-muted">&ldquo;{p.input}&rdquo;</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-extrabold">{r.itemName}</h2>
          <Badge tone={tone}>{r.verdict}</Badge>
          {r.price ? <span className="num text-sm font-semibold text-gray-600">{won(r.price)}</span> : null}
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
