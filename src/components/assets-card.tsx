"use client";

import { useCallback, useEffect, useState } from "react";
import { Landmark, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import { ASSET_KIND_LABEL, type AssetKindKey, type SavedProfile } from "@/lib/ai/finance";
import { MAX_ASSETS_PER_USER } from "@/lib/validators";
import { won } from "@/lib/format";

type AssetItem = { id: string; name: string; kind: AssetKindKey; amount: number; updatedAt: string };
type Resp = { items: AssetItem[]; profile: SavedProfile };

const KIND_ORDER: AssetKindKey[] = ["CASH", "SAVINGS", "INVESTMENT", "REAL_ESTATE", "OTHER"];
const KIND_COLOR: Record<AssetKindKey, string> = { CASH: "#0ea5e9", SAVINGS: "#10b986", INVESTMENT: "#8b5cf6", REAL_ESTATE: "#f97316", OTHER: "#94a3b8" };
const digits = (s: string) => s.replace(/[^0-9]/g, "");
const fmt = (s: string) => (s ? Number(s).toLocaleString("ko-KR") : "");

/** 설정 > 자산·소득: 소비 상담 챗봇이 월급·자산 대비 비교에 자동으로 사용한다 */
export function AssetsCard() {
  const toast = useToast();
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  const [income, setIncome] = useState("");
  const [savingIncome, setSavingIncome] = useState(false);
  const [editing, setEditing] = useState<AssetItem | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<Resp>("/api/assets");
      setData(r);
      setIncome(r.profile.monthlyIncome ? String(r.profile.monthlyIncome) : "");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const saveIncome = async (value: number | null) => {
    setSavingIncome(true);
    try {
      await api("/api/profile", { method: "PUT", json: { monthlyIncome: value } });
      toast(value ? "월 소득을 저장했습니다." : "월 소득을 삭제했습니다.");
      await load();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSavingIncome(false);
    }
  };

  const remove = async (a: AssetItem) => {
    if (!confirm(`'${a.name}' 자산을 삭제할까요?`)) return;
    try {
      await api(`/api/assets/${a.id}`, { method: "DELETE" });
      toast("삭제했습니다.");
      await load();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Landmark className="size-4" />
            자산 · 소득
          </span>
        }
        description="등록해 두면 소비 상담 챗봇이 월급·자산 대비 소비를 자동으로 비교해 줘요."
        action={
          <Button
            size="sm"
            variant="secondary"
            disabled={(data?.items.length ?? 0) >= MAX_ASSETS_PER_USER}
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="size-4" /> 자산 추가
          </Button>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? (
        <LoadingBlock />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <form
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                void saveIncome(income ? Number(income) : null);
              }}
            >
              <div className="flex-1">
                <Field label="월 소득 (세후, 원)" htmlFor="income">
                  <Input id="income" inputMode="numeric" placeholder="예: 3,000,000" value={fmt(income)} onChange={(e) => setIncome(digits(e.target.value))} />
                </Field>
              </div>
              <Button type="submit" loading={savingIncome}>
                {data.profile.monthlyIncome && !income ? "삭제" : "저장"}
              </Button>
            </form>

            <div className="mt-6 rounded-xl bg-gray-50 p-4">
              <p className="text-sm text-muted">총 자산</p>
              <p className="num mt-1 text-2xl font-extrabold">{won(data.profile.assetsTotal)}</p>
              {data.profile.assetsTotal > 0 && (
                <>
                  <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-gray-200">
                    {data.profile.byKind.map((k) => (
                      <div key={k.kind} style={{ width: `${k.sharePercent}%`, background: KIND_COLOR[k.kind] }} title={`${k.label} ${k.sharePercent}%`} />
                    ))}
                  </div>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {[...data.profile.byKind].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)).map((k) => (
                      <li key={k.kind} className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full" style={{ background: KIND_COLOR[k.kind] }} />
                        <span className="flex-1 text-gray-600">{k.label}</span>
                        <span className="num text-xs text-muted">{k.sharePercent}%</span>
                        <span className="num w-28 text-right font-semibold">{won(k.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>

          <div>
            {data.items.length === 0 ? (
              <EmptyState icon={<Landmark className="size-6" />} title="등록된 자산이 없어요" description="예금·적금·투자 자산을 등록하면 '자산으로 몇 달 버틸 수 있어?' 같은 질문에 바로 답해 드려요." />
            ) : (
              <ul className="divide-y divide-line">
                {data.items.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2.5">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: KIND_COLOR[a.kind] }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a.name}</p>
                      <p className="text-xs text-muted">{ASSET_KIND_LABEL[a.kind]}</p>
                    </div>
                    <span className="num text-sm font-semibold">{won(a.amount)}</span>
                    <button
                      onClick={() => {
                        setEditing(a);
                        setOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-ink"
                      aria-label={`${a.name} 수정`}
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button onClick={() => remove(a)} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label={`${a.name} 삭제`}>
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <p className="mt-5 flex items-start gap-1.5 rounded-xl bg-brand-50/60 px-3 py-2 text-xs leading-relaxed text-brand-900/80">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        <span>
          이 정보는 나만 볼 수 있어요. AI 상담에는 <b>자산 이름·메모를 보내지 않고</b>, 월 소득과 종류별 합계만 전달돼요. 대화 중에 직접 말한 월급·자산이 있으면 그 값이 우선합니다. 투자 상품 추천에는 사용하지 않아요.
        </span>
      </p>

      <AssetForm open={open} onClose={() => setOpen(false)} editing={editing} onSaved={load} />
    </Card>
  );
}

function AssetForm({ open, onClose, editing, onSaved }: { open: boolean; onClose: () => void; editing: AssetItem | null; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: "", kind: "SAVINGS" as AssetKindKey, amount: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setForm(editing ? { name: editing.name, kind: editing.kind, amount: String(editing.amount) } : { name: "", kind: "SAVINGS", amount: "" });
  }, [open, editing]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const payload = { name: form.name, kind: form.kind, amount: Number(form.amount) };
    try {
      if (editing) await api(`/api/assets/${editing.id}`, { method: "PATCH", json: payload });
      else await api("/api/assets", { method: "POST", json: payload });
      toast(editing ? "자산을 수정했습니다." : "자산을 추가했습니다.");
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? "자산 수정" : "자산 추가"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="이름" htmlFor="asset-name" hint="예: 국민은행 적금 (AI 에는 전달되지 않아요)">
          <Input id="asset-name" required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="종류" htmlFor="asset-kind">
            <Select id="asset-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as AssetKindKey })}>
              {KIND_ORDER.map((k) => (
                <option key={k} value={k}>
                  {ASSET_KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="금액(원)" htmlFor="asset-amount">
            <Input id="asset-amount" inputMode="numeric" required placeholder="5,000,000" value={fmt(form.amount)} onChange={(e) => setForm({ ...form, amount: digits(e.target.value) })} />
          </Field>
        </div>
        {form.kind === "REAL_ESTATE" && <p className="text-xs text-muted">부동산·보증금은 바로 쓸 수 있는 돈이 아니라서 &lsquo;비상금 개월 수&rsquo; 계산에서는 빠져요.</p>}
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
