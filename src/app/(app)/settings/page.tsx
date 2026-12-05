"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { FlaskConical, Tags, UserX, Plus } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, CardHeader, Input, LoadingBlock, useToast } from "@/components/ui";
import { AssetsCard } from "@/components/assets-card";
import { api, errorMessage } from "@/lib/client/api";

export default function SettingsPage() {
  const { me, categories, bump, refreshCategories } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [newCat, setNewCat] = useState({ name: "", color: "#64748b" });

  if (!me) return <LoadingBlock />;
  const sampleCount = me.counts.sampleTransactions + me.counts.sampleSubscriptions;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader title="설정" description="계정과 데이터를 관리합니다." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="내 계정" />
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">이름</dt>
              <dd className="font-medium">{me.user.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">이메일</dt>
              <dd className="font-medium">{me.user.email}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">내 데이터</dt>
              <dd className="font-medium">
                소비 내역 {me.counts.transactions}건 · 정기 결제 {me.counts.subscriptions}건
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">AI 분석</dt>
              <dd>{me.aiEnabled ? <Badge tone="brand">사용 가능</Badge> : <Badge tone="amber">API 키 미설정</Badge>}</dd>
            </div>
          </dl>
        </Card>

        <AssetsCard />

        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><FlaskConical className="size-4 text-amber-600" />샘플 데이터</span>}
            description="체험용 데이터는 '샘플'로 표시되며 실제 데이터와 분리되어 저장됩니다."
          />
          <p className="mb-4 text-sm text-gray-600">
            현재 샘플: 소비 내역 {me.counts.sampleTransactions}건, 정기 결제 {me.counts.sampleSubscriptions}건
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={busy === "load"}
              onClick={() =>
                run("load", async () => {
                  if (sampleCount > 0 && !confirm("기존 샘플 데이터를 지우고 새로 불러올까요?")) return;
                  await api("/api/sample", { method: "POST" });
                  toast("샘플 데이터를 불러왔습니다.");
                  bump();
                })
              }
            >
              {sampleCount > 0 ? "샘플 다시 불러오기" : "샘플 데이터 불러오기"}
            </Button>
            <Button
              variant="outline"
              disabled={sampleCount === 0}
              loading={busy === "delete"}
              onClick={() =>
                run("delete", async () => {
                  if (!confirm("샘플 데이터를 모두 삭제할까요? 직접 입력한 데이터는 유지됩니다.")) return;
                  await api("/api/sample", { method: "DELETE" });
                  toast("샘플 데이터를 삭제했습니다.");
                  bump();
                })
              }
            >
              샘플 모두 삭제
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Tags className="size-4" />카테고리</span>} />
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: c.color }} />
                {c.name}
              </span>
            ))}
          </div>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run("cat", async () => {
                await api("/api/categories", { method: "POST", json: newCat });
                setNewCat({ name: "", color: "#64748b" });
                toast("카테고리를 추가했습니다.");
                await refreshCategories();
              });
            }}
          >
            <input type="color" value={newCat.color} onChange={(e) => setNewCat({ ...newCat, color: e.target.value })} className="h-10 w-12 rounded-xl border border-line" aria-label="색상" />
            <Input placeholder="새 카테고리 이름" maxLength={20} value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} />
            <Button type="submit" variant="outline" disabled={!newCat.name.trim()} loading={busy === "cat"}>
              <Plus className="size-4" /> 추가
            </Button>
          </form>
        </Card>

        <Card className="border-red-100">
          <CardHeader title={<span className="flex items-center gap-2 text-red-600"><UserX className="size-4" />회원 탈퇴</span>} description="계정과 모든 소비 내역·정기 결제·AI 분석 기록이 영구 삭제되며 복구할 수 없습니다." />
          <Button
            variant="danger"
            loading={busy === "withdraw"}
            onClick={() =>
              run("withdraw", async () => {
                const typed = prompt("정말 탈퇴하시려면 '탈퇴'를 입력해주세요.");
                if (typed !== "탈퇴") return;
                await api("/api/me", { method: "DELETE" });
                await signOut({ redirectTo: "/" });
              })
            }
          >
            회원 탈퇴
          </Button>
        </Card>
      </div>
    </>
  );
}
