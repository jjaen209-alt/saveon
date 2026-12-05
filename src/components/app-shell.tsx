"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState, type ReactNode } from "react";
import { LayoutDashboard, ReceiptText, Repeat, Sparkles, Target, Settings, LogOut, FlaskConical, MessagesSquare } from "lucide-react";
import { Logo } from "@/components/logo";
import { AppProvider, useApp } from "@/components/app-context";
import { Button, ToastProvider, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/dashboard", label: "대시보드", short: "홈", icon: LayoutDashboard },
  { href: "/transactions", label: "소비 내역", short: "내역", icon: ReceiptText },
  { href: "/subscriptions", label: "정기 결제", short: "정기결제", icon: Repeat },
  { href: "/insights", label: "AI 분석", short: "AI", icon: Sparkles },
  { href: "/consult", label: "소비 상담", short: "상담", icon: MessagesSquare },
  { href: "/goals", label: "목표·리포트", short: "목표", icon: Target },
  { href: "/settings", label: "설정", short: "설정", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AppProvider>
        <Shell>{children}</Shell>
      </AppProvider>
    </ToastProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { me } = useApp();

  return (
    <div className="min-h-screen lg:pl-64">
      {/* 데스크톱 사이드바 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-white px-4 py-6 lg:flex">
        <Link href="/dashboard" className="px-2">
          <Logo />
        </Link>
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="주 메뉴">
          {NAV.map((n) => {
            const active = pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
                  active ? "bg-brand-50 text-brand-700" : "text-gray-600 hover:bg-gray-50 hover:text-ink",
                )}
              >
                <n.icon className="size-5" />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="rounded-xl bg-gray-50 p-3">
          <p className="truncate text-sm font-semibold">{me?.user.name ?? " "}</p>
          <p className="truncate text-xs text-muted">{me?.user.email ?? " "}</p>
          <button
            onClick={() => signOut({ redirectTo: "/login" })}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink"
          >
            <LogOut className="size-3.5" /> 로그아웃
          </button>
        </div>
      </aside>

      {/* 모바일 상단바 */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
        <Link href="/dashboard">
          <Logo />
        </Link>
        <button onClick={() => signOut({ redirectTo: "/login" })} className="rounded-lg p-2 text-muted" aria-label="로그아웃">
          <LogOut className="size-5" />
        </button>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        <SampleBanner />
        {children}
      </main>

      {/* 모바일 하단 탭 */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="하단 메뉴">
        {NAV.map((n) => {
          const active = pathname.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold", active ? "text-brand-600" : "text-gray-400")}>
              <n.icon className="size-5" />
              {n.short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** 샘플 데이터가 있으면 항상 상단에 표시해 실제 데이터와 구분 */
function SampleBanner() {
  const { me, bump } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const n = me.counts.sampleTransactions + me.counts.sampleSubscriptions;
  if (n === 0) return null;
  const remove = async () => {
    if (!confirm("샘플 데이터를 모두 삭제할까요? 직접 입력한 데이터는 유지됩니다.")) return;
    setBusy(true);
    try {
      await api("/api/sample", { method: "DELETE" });
      toast("샘플 데이터를 삭제했습니다.");
      bump();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2">
        <FlaskConical className="mt-0.5 size-4 shrink-0" />
        <span>
          체험용 <b>샘플 데이터</b>가 포함되어 있습니다 (내역 {me.counts.sampleTransactions}건, 정기 결제 {me.counts.sampleSubscriptions}건). 샘플 항목에는 &lsquo;샘플&rsquo; 표시가 붙습니다.
        </span>
      </p>
      <Button size="sm" variant="outline" onClick={remove} loading={busy} className="self-start sm:self-auto">
        샘플 삭제
      </Button>
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
