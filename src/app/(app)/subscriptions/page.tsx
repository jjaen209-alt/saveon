"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Repeat, AlertTriangle, CalendarClock, CheckCircle2 } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, SampleBadge, Select, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import type { Sub } from "@/lib/client/types";
import type { SubscriptionFinding } from "@/lib/subscriptions";
import { diffDays, parseDateKey, toDateKey, todayKST } from "@/lib/dates";
import { dateLabel, won } from "@/lib/format";
import { cn } from "@/lib/cn";

type Resp = { items: Sub[]; findings: SubscriptionFinding[]; monthlyTotal: number };
const CYCLE: Record<Sub["cycle"], string> = { WEEKLY: "매주", MONTHLY: "매월", YEARLY: "매년" };

export default function SubscriptionsPage() {
  const { version, bump } = useApp();
  const toast = useToast();
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Sub | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api<Resp>("/api/subscriptions"));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, version]);

  const patch = async (s: Sub, body: Partial<Sub>, msg: string) => {
    try {
      await api(`/api/subscriptions/${s.id}`, { method: "PATCH", json: body });
      toast(msg);
      bump();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const remove = async (s: Sub) => {
    if (!confirm(`'${s.name}' 정기 결제를 삭제할까요? 이미 기록된 소비 내역은 유지됩니다.`)) return;
    try {
      await api(`/api/subscriptions/${s.id}`, { method: "DELETE" });
      toast("삭제했습니다.");
      bump();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const today = todayKST();
  const flagged = new Map<string, SubscriptionFinding[]>();
  data?.findings.forEach((f) => f.subscriptionIds.forEach((id) => flagged.set(id, [...(flagged.get(id) ?? []), f])));
  const active = data?.items.filter((s) => s.isActive) ?? [];
  const inactive = data?.items.filter((s) => !s.isActive) ?? [];
  const totalSaving = data?.findings.reduce((s, f) => s + f.monthlySaving, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="정기 결제"
        description="구독 서비스와 월 고정비를 관리하고 중복·미사용 결제를 찾아보세요."
        action={
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="size-4" /> 정기 결제 추가
          </Button>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <p className="text-sm text-muted">월 환산 합계</p>
              <p className="num mt-1 text-2xl font-extrabold">{won(data.monthlyTotal)}</p>
              <p className="mt-1 text-xs text-muted">연 {won(data.monthlyTotal * 12)}</p>
            </Card>
            <Card>
              <p className="text-sm text-muted">활성 정기 결제</p>
              <p className="num mt-1 text-2xl font-extrabold">{active.length}개</p>
              <p className="mt-1 text-xs text-muted">해지·일시정지 {inactive.length}개</p>
            </Card>
            <Card className={totalSaving > 0 ? "border-brand-200 bg-brand-50/60" : ""}>
              <p className="text-sm text-muted">정리하면 절약 가능</p>
              <p className="num mt-1 text-2xl font-extrabold text-brand-700">월 {won(totalSaving)}</p>
              <p className="mt-1 text-xs text-muted">점검 항목 {data.findings.length}건</p>
            </Card>
          </div>

          {data.findings.length > 0 && (
            <Card className="mt-4">
              <CardHeader title="점검이 필요한 결제" description="중복 결제·같은 분야 동시 구독·45일 이상 미사용" />
              <ul className="grid gap-3 md:grid-cols-2">
                {data.findings.map((f) => (
                  <li key={f.title} className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-sm font-semibold">{f.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-gray-600">{f.description}</p>
                      <p className="mt-1 text-xs font-semibold text-brand-700">해지 시 월 {won(f.monthlySaving)} 절약</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="mt-4 p-0">
            <div className="p-5 pb-0">
              <CardHeader title="활성 정기 결제" description="결제일이 지나면 소비 내역에 고정비로 자동 기록돼요(자동 기록 켠 항목)." />
            </div>
            {active.length === 0 ? (
              <EmptyState icon={<Repeat className="size-6" />} title="등록된 정기 결제가 없어요" description="넷플릭스, 통신비, 헬스장처럼 매달 나가는 돈을 등록해보세요." />
            ) : (
              <ul className="divide-y divide-line">
                {active.map((s) => {
                  const next = parseDateKey(s.nextBillingDate)!;
                  const dday = diffDays(next, today);
                  const unusedDays = s.lastUsedAt ? diffDays(today, parseDateKey(s.lastUsedAt)!) : null;
                  const issues = flagged.get(s.id);
                  return (
                    <li key={s.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: s.category?.color ?? "#8b5cf6" }}>
                          {s.name.slice(0, 1)}
                        </div>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                            {s.name}
                            {s.isSample && <SampleBadge />}
                            {issues && <Badge tone="red">점검</Badge>}
                            {!s.autoRecord && <Badge>수동 기록</Badge>}
                          </p>
                          <p className="text-xs text-muted">
                            {CYCLE[s.cycle]} {won(s.amount)}
                            {s.cycle !== "MONTHLY" && ` (월 ${won(s.monthlyCost)})`} · {s.category?.name ?? "미분류"}
                            {unusedDays !== null && ` · 마지막 사용 ${unusedDays === 0 ? "오늘" : `${unusedDays}일 전`}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className={cn("inline-flex items-center gap-1 text-xs font-semibold", dday <= 3 ? "text-red-500" : "text-gray-600")}>
                          <CalendarClock className="size-3.5" /> {dateLabel(s.nextBillingDate)} {dday === 0 ? "오늘" : `D-${dday}`}
                        </span>
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => patch(s, { lastUsedAt: toDateKey(today) }, "오늘 사용으로 기록했습니다.")} title="오늘 사용함">
                            <CheckCircle2 className="size-4" /> <span className="hidden md:inline">사용함</span>
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => patch(s, { isActive: false }, "해지로 표시했습니다.")}>
                            해지
                          </Button>
                          <button
                            onClick={() => {
                              setEditing(s);
                              setOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-ink"
                            aria-label="수정"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button onClick={() => remove(s)} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="삭제">
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {inactive.length > 0 && (
            <Card className="mt-4">
              <CardHeader title="해지한 결제" />
              <ul className="divide-y divide-line">
                {inactive.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm text-muted">
                    <span className="flex-1 line-through">{s.name}</span>
                    <span className="num">{won(s.monthlyCost)}/월</span>
                    <Button size="sm" variant="ghost" onClick={() => patch(s, { isActive: true }, "다시 활성화했습니다.")}>
                      재개
                    </Button>
                    <button onClick={() => remove(s)} className="rounded-lg p-1.5 text-gray-400 hover:text-red-600" aria-label="삭제">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <SubscriptionForm open={open} onClose={() => setOpen(false)} editing={editing} onSaved={bump} />
    </>
  );
}

function SubscriptionForm({ open, onClose, editing, onSaved }: { open: boolean; onClose: () => void; editing: Sub | null; onSaved: () => void }) {
  const { categories } = useApp();
  const toast = useToast();
  const blank = () => ({
    name: "",
    amount: "",
    cycle: "MONTHLY" as Sub["cycle"],
    nextBillingDate: toDateKey(todayKST()),
    categoryId: categories.find((c) => c.name === "구독")?.id ?? "",
    lastUsedAt: "",
    memo: "",
    autoRecord: true,
  });
  const [form, setForm] = useState(blank());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setForm(
      editing
        ? {
            name: editing.name,
            amount: String(editing.amount),
            cycle: editing.cycle,
            nextBillingDate: editing.nextBillingDate,
            categoryId: editing.categoryId ?? "",
            lastUsedAt: editing.lastUsedAt ?? "",
            memo: editing.memo ?? "",
            autoRecord: editing.autoRecord,
          }
        : blank(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const payload = { ...form, amount: Number(form.amount), categoryId: form.categoryId || null, lastUsedAt: form.lastUsedAt || null, memo: form.memo || null };
    try {
      if (editing) await api(`/api/subscriptions/${editing.id}`, { method: "PATCH", json: payload });
      else await api("/api/subscriptions", { method: "POST", json: payload });
      toast(editing ? "수정했습니다." : "정기 결제를 추가했습니다.");
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? "정기 결제 수정" : "정기 결제 추가"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="서비스 이름" htmlFor="s-name">
          <Input id="s-name" required maxLength={100} placeholder="예: 넷플릭스, 통신비, 헬스장" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="결제 금액(원)" htmlFor="s-amount">
            <Input
              id="s-amount"
              inputMode="numeric"
              required
              value={form.amount ? Number(form.amount).toLocaleString("ko-KR") : ""}
              onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^0-9]/g, "") })}
            />
          </Field>
          <Field label="결제 주기" htmlFor="s-cycle">
            <Select id="s-cycle" value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value as Sub["cycle"] })}>
              <option value="MONTHLY">매월</option>
              <option value="YEARLY">매년</option>
              <option value="WEEKLY">매주</option>
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="다음 결제일" htmlFor="s-next">
            <Input id="s-next" type="date" required value={form.nextBillingDate} onChange={(e) => setForm({ ...form, nextBillingDate: e.target.value })} />
          </Field>
          <Field label="카테고리" htmlFor="s-cat">
            <Select id="s-cat" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">미분류</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="마지막 사용일 (선택)" htmlFor="s-used" hint="입력하면 오래 쓰지 않은 구독을 찾아드려요.">
          <Input id="s-used" type="date" value={form.lastUsedAt} onChange={(e) => setForm({ ...form, lastUsedAt: e.target.value })} />
        </Field>
        <Field label="메모 (선택)" htmlFor="s-memo">
          <Textarea id="s-memo" maxLength={300} value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={form.autoRecord} onChange={(e) => setForm({ ...form, autoRecord: e.target.checked })} />
          <span>
            결제일이 지나면 소비 내역에 자동 기록
            <span className="block text-xs text-muted">카드 내역 CSV로 같은 결제를 올린다면 중복은 자동으로 건너뜁니다.</span>
          </span>
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button type="submit" loading={saving}>
            {editing ? "저장" : "추가"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
