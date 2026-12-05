"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Upload, Pencil, Trash2, Search, ChevronLeft, ChevronRight, ReceiptText, X } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingBlock, SampleBadge, Select, useToast } from "@/components/ui";
import { TransactionForm } from "@/components/transaction-form";
import { CsvImport } from "@/components/csv-import";
import { api, errorMessage } from "@/lib/client/api";
import type { Tx } from "@/lib/client/types";
import { monthRange, currentMonthKey, toDateKey, addDays, todayKST } from "@/lib/dates";
import { won } from "@/lib/format";

type List = { items: Tx[]; total: number; sum: number; page: number; totalPages: number };

const thisMonth = () => {
  const { start, end } = monthRange(currentMonthKey());
  return { from: toDateKey(start), to: toDateKey(addDays(end, -1)) };
};

export default function TransactionsPage() {
  const { categories, version, bump } = useApp();
  const toast = useToast();
  const [filters, setFilters] = useState({ ...thisMonth(), categoryId: "", type: "", q: "", sample: "include" });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [editing, setEditing] = useState<Tx | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const p = new URLSearchParams({ page: String(page), pageSize: "20", sample: filters.sample });
    if (filters.from) p.set("from", filters.from);
    if (filters.to) p.set("to", filters.to);
    if (filters.categoryId) p.set("categoryId", filters.categoryId);
    if (filters.type) p.set("type", filters.type);
    if (filters.q) p.set("q", filters.q);
    try {
      setData(await api<List>(`/api/transactions?${p}`));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    void load();
  }, [load, version]);

  // 검색어 입력 디바운스
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.q === query ? f : { ...f, q: query }));
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const update = (patch: Partial<typeof filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  const remove = async (tx: Tx) => {
    if (!confirm(`'${tx.merchant}' ${won(tx.amount)} 내역을 삭제할까요?`)) return;
    try {
      await api(`/api/transactions/${tx.id}`, { method: "DELETE" });
      toast("삭제했습니다.");
      bump();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const hasFilter = filters.categoryId || filters.type || filters.q || filters.from !== thisMonth().from || filters.to !== thisMonth().to;

  return (
    <>
      <PageHeader
        title="소비 내역"
        description="직접 입력하거나 CSV 파일로 한 번에 가져오세요."
        action={
          <>
            <Button variant="outline" onClick={() => setCsvOpen(true)}>
              <Upload className="size-4" /> CSV 업로드
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-4" /> 내역 추가
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <Input className="pl-9" placeholder="사용처·메모 검색" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="검색" />
          </div>
          <Input type="date" value={filters.from} onChange={(e) => update({ from: e.target.value })} aria-label="시작일" />
          <Input type="date" value={filters.to} onChange={(e) => update({ to: e.target.value })} aria-label="종료일" />
          <Select value={filters.categoryId} onChange={(e) => update({ categoryId: e.target.value })} aria-label="카테고리">
            <option value="">전체 카테고리</option>
            <option value="none">미분류</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select value={filters.type} onChange={(e) => update({ type: e.target.value })} aria-label="구분">
            <option value="">고정·변동 전체</option>
            <option value="FIXED">고정비</option>
            <option value="VARIABLE">변동비</option>
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { label: "이번 달", ...thisMonth() },
              { label: "최근 3개월", from: toDateKey(addDays(todayKST(), -90)), to: toDateKey(todayKST()) },
              { label: "전체 기간", from: "", to: "" },
            ].map((r) => (
              <button key={r.label} onClick={() => update({ from: r.from, to: r.to })} className="rounded-lg bg-gray-100 px-2.5 py-1 font-semibold text-gray-600 hover:bg-gray-200">
                {r.label}
              </button>
            ))}
            {hasFilter && (
              <button
                onClick={() => {
                  setQuery("");
                  setFilters({ ...thisMonth(), categoryId: "", type: "", q: "", sample: filters.sample });
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold text-muted hover:text-ink"
              >
                <X className="size-3" /> 필터 초기화
              </button>
            )}
          </div>
          <Select className="h-8 w-auto text-xs" value={filters.sample} onChange={(e) => update({ sample: e.target.value })} aria-label="샘플 데이터">
            <option value="include">샘플 포함</option>
            <option value="exclude">실제 데이터만</option>
            <option value="only">샘플만</option>
          </Select>
        </div>
      </Card>

      {data && (
        <p className="mb-2 px-1 text-sm text-muted">
          총 <b className="text-ink">{data.total.toLocaleString()}</b>건 · 합계 <b className="num text-ink">{won(data.sum)}</b>
        </p>
      )}

      <Card className="overflow-hidden p-0">
        {error ? (
          <div className="p-5">
            <ErrorState message={error} onRetry={load} />
          </div>
        ) : !data && loading ? (
          <LoadingBlock />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-6" />}
            title={hasFilter ? "조건에 맞는 내역이 없어요" : "아직 소비 내역이 없어요"}
            description={hasFilter ? "필터를 바꿔보세요." : "첫 소비 내역을 추가하거나 CSV 파일을 올려보세요."}
          />
        ) : (
          data && (
            <div className={loading ? "opacity-60 transition-opacity" : ""}>
              {/* 데스크톱 테이블 */}
              <table className="hidden w-full text-sm md:table">
                <thead className="border-b border-line bg-gray-50/70 text-left text-xs font-semibold text-muted">
                  <tr>
                    <th className="px-5 py-3">날짜</th>
                    <th className="px-3 py-3">사용처</th>
                    <th className="px-3 py-3">카테고리</th>
                    <th className="px-3 py-3">구분</th>
                    <th className="px-3 py-3 text-right">금액</th>
                    <th className="w-24 px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.items.map((t) => (
                    <tr key={t.id} className="hover:bg-gray-50/60">
                      <td className="num whitespace-nowrap px-5 py-3 text-gray-600">{t.date}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">{t.merchant}</span>
                          {t.isSample && <SampleBadge />}
                          {t.source === "CSV" && <Badge>CSV</Badge>}
                          {t.source === "SUBSCRIPTION" && <Badge tone="violet">자동</Badge>}
                        </div>
                        {t.memo && <p className="mt-0.5 max-w-xs truncate text-xs text-muted">{t.memo}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <CategoryChip c={t.category} />
                      </td>
                      <td className="px-3 py-3 text-xs text-gray-600">{t.type === "FIXED" ? "고정비" : "변동비"}</td>
                      <td className="num whitespace-nowrap px-3 py-3 text-right font-semibold">{won(t.amount)}</td>
                      <td className="px-5 py-3">
                        <RowActions
                          onEdit={() => {
                            setEditing(t);
                            setFormOpen(true);
                          }}
                          onDelete={() => remove(t)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {/* 모바일 리스트 */}
              <ul className="divide-y divide-line md:hidden">
                {data.items.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.category?.color ?? "#94a3b8" }} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 truncate text-sm font-medium">
                        {t.merchant} {t.isSample && <SampleBadge />}
                      </p>
                      <p className="text-xs text-muted">
                        {t.date} · {t.category?.name ?? "미분류"} · {t.type === "FIXED" ? "고정" : "변동"}
                      </p>
                    </div>
                    <span className="num text-sm font-semibold">{won(t.amount)}</span>
                    <RowActions
                      onEdit={() => {
                        setEditing(t);
                        setFormOpen(true);
                      }}
                      onDelete={() => remove(t)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )
        )}
      </Card>

      {data && data.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="이전 페이지">
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-sm text-muted">
            {page} / {data.totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)} aria-label="다음 페이지">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}

      <TransactionForm open={formOpen} onClose={() => setFormOpen(false)} editing={editing} onSaved={bump} />
      <CsvImport open={csvOpen} onClose={() => setCsvOpen(false)} onImported={bump} />
    </>
  );
}

function CategoryChip({ c }: { c: { name: string; color: string } | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-gray-700">
      <span className="size-2 rounded-full" style={{ background: c?.color ?? "#94a3b8" }} />
      {c?.name ?? "미분류"}
    </span>
  );
}

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex justify-end gap-0.5">
      <button onClick={onEdit} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-ink" aria-label="수정">
        <Pencil className="size-4" />
      </button>
      <button onClick={onDelete} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="삭제">
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}
