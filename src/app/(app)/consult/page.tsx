"use client";

import { useCallback, useEffect, useState } from "react";
import { ShoppingBag, Trash2, ListChecks } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { Badge, Card, CardHeader, EmptyState, ErrorState, LoadingBlock, Segmented, useToast } from "@/components/ui";
import { ConsultChat } from "@/components/consult-chat";
import { PurchaseResult, verdictTone } from "@/components/purchase-result";
import { api, errorMessage } from "@/lib/client/api";
import type { Purchase } from "@/lib/client/types";
import { won } from "@/lib/format";
import { cn } from "@/lib/cn";

type List = { items: Purchase[]; wishlistTotal: number; wishlistCount: number };
type Tab = "chat" | "wishlist" | "history";

export default function PurchasesPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("chat");
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Purchase | null>(null);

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

  const list = data?.items.filter((i) => tab === "history" || i.status === "WISHLIST") ?? [];

  return (
    <>
      <PageHeader
        title="소비 상담"
        description="지출 현황, 절약, 월급·자산 대비 소비, 구매 고민까지 챗봇과 이야기하며 상담하세요."
        action={
          <Segmented<Tab>
            value={tab}
            onChange={(t) => {
              setTab(t);
              setSelected(null);
            }}
            options={[
              { value: "chat", label: "챗봇" },
              { value: "wishlist", label: `구매 예정 ${data?.wishlistCount ?? 0}` },
              { value: "history", label: "분석 기록" },
            ]}
          />
        }
      />

      {tab === "chat" ? (
        <ConsultChat onChanged={load} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-5">
          <Card className="h-fit xl:col-span-2">
            <CardHeader title={tab === "wishlist" ? "구매 예정 목록" : "분석 기록"} />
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
              <EmptyState title={tab === "wishlist" ? "구매 예정 목록이 비어 있어요" : "아직 분석 기록이 없어요"} description={tab === "wishlist" ? "챗봇의 분석 결과에서 '구매 예정에 추가'를 눌러보세요." : "챗봇에게 사고 싶은 물건이 괜찮은지 물어보세요."} />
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
          <div className="xl:col-span-3">
            {selected ? (
              <PurchaseResult p={selected} onStatus={setStatus} />
            ) : (
              <Card>
                <EmptyState icon={<ShoppingBag className="size-6" />} title="기록을 선택하면 분석 결과가 여기에 표시돼요" />
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
