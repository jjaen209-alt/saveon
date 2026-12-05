import Link from "next/link";
import { BarChart3, Repeat, Sparkles, Target, Upload, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";

const FEATURES = [
  { icon: BarChart3, title: "한눈에 보는 대시보드", desc: "이번 달 총지출, 전월 대비 변화, 고정비·변동비와 카테고리별 비중을 차트로 확인하세요." },
  { icon: Upload, title: "간편한 내역 관리", desc: "직접 입력하거나 카드사·은행 CSV 파일을 그대로 올리면 카테고리까지 자동 분류됩니다." },
  { icon: Repeat, title: "정기 결제 탐지", desc: "OTT·음악 중복 구독, 오래 쓰지 않은 구독을 찾아 해지 시 절약액을 알려드려요." },
  { icon: Sparkles, title: "AI 소비 분석", desc: "Claude AI가 소비 패턴과 과다 지출을 분석해 바로 실천할 수 있는 절약 방법을 제안합니다." },
  { icon: Target, title: "절약 목표와 리포트", desc: "월 예산 목표를 세우고 달성률과 월별 비교 리포트로 습관을 만들어 보세요." },
  { icon: ShieldCheck, title: "안전한 데이터 관리", desc: "내 데이터는 나만 볼 수 있으며, AI에는 집계된 요약 정보만 전달됩니다." },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          <Link href="/login" className="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50">
            로그인
          </Link>
          <Link href="/signup" className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            무료로 시작하기
          </Link>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-10 lg:grid-cols-2 lg:pt-20">
        <div>
          <p className="mb-4 inline-flex rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700">AI 개인 소비 코치</p>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            당신의 소비를
            <br />
            <span className="text-brand-600">똑똑하게.</span>
          </h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-gray-600">
            새는 돈은 찾아내고, 아낄 방법은 구체적으로. Saveon이 소비 내역과 정기 결제를 분석해 매달 절약할 수 있는 금액을 알려드려요.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white hover:bg-brand-700">
              무료로 시작하기
            </Link>
            <Link href="/login" className="rounded-xl border border-line px-6 py-3 font-semibold text-ink hover:bg-gray-50">
              로그인
            </Link>
          </div>
        </div>

        <div className="relative">
          <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-brand-100 via-white to-sky-50" />
          <div className="rounded-3xl border border-line bg-white p-6 shadow-xl">
            <p className="text-sm text-muted">이번 달 총지출</p>
            <p className="num mt-1 text-3xl font-extrabold">1,284,500원</p>
            <p className="mt-1 text-sm font-semibold text-red-500">지난달 같은 기간보다 12% ↑</p>
            <div className="mt-6 space-y-3">
              {[
                { name: "식비", w: "78%", c: "#f97316" },
                { name: "카페·간식", w: "54%", c: "#a16207" },
                { name: "구독", w: "36%", c: "#8b5cf6" },
                { name: "교통", w: "28%", c: "#0ea5e9" },
              ].map((r) => (
                <div key={r.name} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-gray-600">{r.name}</span>
                  <div className="h-2.5 flex-1 rounded-full bg-gray-100">
                    <div className="h-full rounded-full" style={{ width: r.w, background: r.c }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-2xl bg-brand-50 p-4">
              <p className="flex items-center gap-1.5 text-sm font-bold text-brand-800">
                <Sparkles className="size-4" /> 예상 절약 가능 금액
              </p>
              <p className="num mt-1 text-2xl font-extrabold text-brand-700">월 68,300원</p>
              <p className="mt-1 text-xs text-brand-800/80">OTT 3개 동시 구독 · 카페 지출 평소 대비 45% 증가</p>
            </div>
            <p className="mt-3 text-center text-xs text-gray-400">화면 예시</p>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-canvas py-20">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">돈 관리, 이렇게 쉬워집니다</h2>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-2xl border border-line bg-white p-6">
                <div className="mb-4 inline-flex rounded-xl bg-brand-50 p-2.5 text-brand-600">
                  <f.icon className="size-5" />
                </div>
                <h3 className="font-bold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="py-10 text-center text-sm text-muted">
        © {2026} Saveon. Saveon의 분석은 참고용이며 투자 조언이 아닙니다.
      </footer>
    </div>
  );
}
