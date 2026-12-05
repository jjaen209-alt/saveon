"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, Modal, Select, Segmented, Textarea, useToast } from "@/components/ui";
import { useApp } from "@/components/app-context";
import { api, errorMessage } from "@/lib/client/api";
import type { Tx } from "@/lib/client/types";
import { toDateKey, todayKST } from "@/lib/dates";

const empty = () => ({ date: toDateKey(todayKST()), amount: "", merchant: "", categoryId: "", type: "VARIABLE" as "FIXED" | "VARIABLE", memo: "" });

export function TransactionForm({ open, onClose, editing, onSaved }: { open: boolean; onClose: () => void; editing: Tx | null; onSaved: () => void }) {
  const { categories } = useApp();
  const toast = useToast();
  const [form, setForm] = useState(empty());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setForm(
      editing
        ? { date: editing.date, amount: String(editing.amount), merchant: editing.merchant, categoryId: editing.categoryId ?? "", type: editing.type, memo: editing.memo ?? "" }
        : empty(),
    );
  }, [open, editing]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    const payload = { ...form, amount: Number(form.amount.replace(/[^0-9]/g, "")), categoryId: form.categoryId || null, memo: form.memo || null };
    try {
      if (editing) await api(`/api/transactions/${editing.id}`, { method: "PATCH", json: payload });
      else await api("/api/transactions", { method: "POST", json: payload });
      toast(editing ? "소비 내역을 수정했습니다." : "소비 내역을 추가했습니다.");
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const amountDisplay = form.amount ? Number(form.amount.replace(/[^0-9]/g, "")).toLocaleString("ko-KR") : "";

  return (
    <Modal open={open} onClose={onClose} title={editing ? "소비 내역 수정" : "소비 내역 추가"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="날짜" htmlFor="tx-date">
            <Input id="tx-date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="금액(원)" htmlFor="tx-amount">
            <Input
              id="tx-amount"
              inputMode="numeric"
              required
              placeholder="12,000"
              value={amountDisplay}
              onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^0-9]/g, "") })}
            />
          </Field>
        </div>
        <Field label="사용처" htmlFor="tx-merchant">
          <Input id="tx-merchant" required maxLength={100} placeholder="예: 스타벅스" value={form.merchant} onChange={(e) => setForm({ ...form, merchant: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="카테고리" htmlFor="tx-cat">
            <Select id="tx-cat" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">미분류</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="구분">
            <div>
              <Segmented
                value={form.type}
                onChange={(v) => setForm({ ...form, type: v })}
                options={[
                  { value: "VARIABLE", label: "변동비" },
                  { value: "FIXED", label: "고정비" },
                ]}
              />
            </div>
          </Field>
        </div>
        <Field label="메모 (선택)" htmlFor="tx-memo">
          <Textarea id="tx-memo" maxLength={300} value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} />
        </Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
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
