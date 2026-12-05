import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadingBlock } from "@/components/ui";

// 앱 화면은 사용자·오늘 날짜에 따라 달라지므로 요청 시점에 렌더링(Suspense 경계)
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Suspense fallback={<LoadingBlock />}>{children}</Suspense>
    </AppShell>
  );
}
