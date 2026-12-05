import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Saveon 세이브온 — 당신의 소비를 똑똑하게.", template: "%s | Saveon" },
  description: "AI가 소비 내역과 정기 결제를 분석해 불필요한 지출을 찾고 절약 방법을 추천하는 개인 금융 관리 서비스",
};

export const viewport: Viewport = {
  themeColor: "#05966d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
