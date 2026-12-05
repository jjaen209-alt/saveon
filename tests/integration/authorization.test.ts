/**
 * 권한 검사 통합 테스트
 *
 * 실제 라우트 핸들러를 호출하고 실제(로컬) DB 를 사용한다. 로그인 상태만 모의(mock)한다.
 *  - 시나리오: 사용자 A 가 데이터를 가지고 있고, 사용자 B(공격자)가 A 의 데이터를 읽거나 바꾸려 시도한다.
 *  - 안전장치: DATABASE_URL 이 localhost 가 아니면 전체를 건너뛴다 (운영 DB 보호).
 *  - 테스트가 만든 사용자(authz-test-*)는 종료 시 삭제된다.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkTestDb } from "../helpers/db";

const session = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/lib/auth", async () => {
  const { ApiError } = await import("@/lib/api");
  return {
    requireUserId: async () => {
      if (!session.userId) throw new ApiError(401, "로그인이 필요합니다.");
      return session.userId;
    },
  };
});

// Claude 호출은 모의 (비용·외부 의존 제거). 실제 LangGraph·DB 는 그대로 쓰고 LLM 만 가짜로 바꾼다.
const fakeLlm = vi.hoisted(() => ({ classify: vi.fn(), analyze: vi.fn(), followup: vi.fn(), answer: vi.fn() }));
vi.mock("@/lib/ai/chat/llm", () => ({ createChatLLM: () => fakeLlm }));
vi.mock("@/lib/ai/claude", () => ({ AI_MODEL: "test-model", analyzeSpending: vi.fn(), toAiApiError: (e: unknown) => e }));

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { currentMonthKey, toDateKey, todayKST, addDays } from "@/lib/dates";
import * as txList from "@/app/api/transactions/route";
import * as txOne from "@/app/api/transactions/[id]/route";
import * as txImport from "@/app/api/transactions/import/route";
import * as subList from "@/app/api/subscriptions/route";
import * as subOne from "@/app/api/subscriptions/[id]/route";
import * as purList from "@/app/api/purchases/route";
import * as purOne from "@/app/api/purchases/[id]/route";
import * as chat from "@/app/api/chat/route";
import * as threadList from "@/app/api/chat/threads/route";
import * as threadOne from "@/app/api/chat/threads/[id]/route";
import * as assetList from "@/app/api/assets/route";
import * as assetOne from "@/app/api/assets/[id]/route";
import * as profile from "@/app/api/profile/route";
import * as goals from "@/app/api/goals/route";
import * as cats from "@/app/api/categories/route";
import * as dash from "@/app/api/dashboard/route";
import * as sample from "@/app/api/sample/route";
import * as me from "@/app/api/me/route";
import * as aiReports from "@/app/api/ai/reports/route";
import * as aiAnalyze from "@/app/api/ai/analyze/route";

const dbCheck = await checkTestDb();
if (!dbCheck.ok) console.warn(`[권한 검사 테스트 건너뜀] ${dbCheck.reason}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: Request, ctx?: any) => Promise<Response>;

async function call(handler: Handler, method: string, path: string, opts: { body?: unknown; params?: Record<string, string>; rawBody?: string } = {}) {
  const hasBody = opts.body !== undefined || opts.rawBody !== undefined;
  const req = new Request(`http://localhost${path}`, {
    method,
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const res = await handler(req, opts.params ? { params: Promise.resolve(opts.params) } : undefined);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const as = (userId: string | null) => {
  session.userId = userId;
};

const TAG = `authz-test-${Date.now()}`;
const today = toDateKey(todayKST());
const month = currentMonthKey();
const A_CAT_NAME = "AUTHZ-A-전용카테고리";

const FAKE_ANALYSIS = {
  itemName: "테스트 상품",
  price: 50000,
  verdict: "보류",
  summary: "요약",
  necessity: { score: 3, comment: "c" },
  valueForMoney: { score: 3, comment: "c" },
  budgetImpact: { level: "보통", comment: "c", percentOfMonthlySpending: 5 },
  duplication: { level: "낮음", comment: "c" },
  priority: { level: "보통", comment: "c" },
  considerations: ["a"],
  alternatives: [],
  suggestedWaitDays: null,
};

type Fx = { userA: string; userB: string; userC: string; catA: string; txA: string; txSampleA: string; subA: string; purA: string; threadA: string; assetA: string };
const fx = {} as Fx;

async function makeUser(label: string) {
  const u = await prisma.user.create({ data: { email: `${TAG}-${label}@saveon.test`, name: `권한테스트${label}`, passwordHash: await bcrypt.hash("x", 4) } });
  return u.id;
}

describe.skipIf(!dbCheck.ok)("권한 검사: 사용자 간 데이터 격리", () => {
  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: "authz-test-" } } }); // 이전 실행의 잔여물 정리
    fx.userA = await makeUser("A");
    fx.userB = await makeUser("B");
    fx.userC = await makeUser("C");

    const catA = await prisma.category.create({ data: { userId: fx.userA, name: A_CAT_NAME, color: "#112233" } });
    fx.catA = catA.id;
    const tx = await prisma.transaction.create({ data: { userId: fx.userA, date: new Date(today), amount: 12345, merchant: "A전용상점", categoryId: catA.id } });
    fx.txA = tx.id;
    const sampleTx = await prisma.transaction.create({ data: { userId: fx.userA, date: new Date(today), amount: 777, merchant: "A샘플", isSample: true } });
    fx.txSampleA = sampleTx.id;
    const sub = await prisma.subscription.create({ data: { userId: fx.userA, name: "A구독", amount: 9900, nextBillingDate: new Date(toDateKey(addDays(todayKST(), 20))) } });
    fx.subA = sub.id;
    const pur = await prisma.purchaseAnalysis.create({
      data: { userId: fx.userA, input: "A의 구매 문의", itemName: "A상품", price: 100000, verdict: "보류", result: FAKE_ANALYSIS, model: "test" },
    });
    fx.purA = pur.id;
    const asset = await prisma.asset.create({ data: { userId: fx.userA, name: "A의 비밀 적금", kind: "SAVINGS", amount: 7_777_000 } });
    fx.assetA = asset.id;
    await prisma.user.update({ where: { id: fx.userA }, data: { monthlyIncome: 4_321_000 } });
    const thread = await prisma.chatThread.create({ data: { userId: fx.userA, title: "A의 비공개 대화" } });
    fx.threadA = thread.id;
    await prisma.chatMessage.createMany({
      data: [
        { threadId: thread.id, userId: fx.userA, role: "USER", content: "A의 비밀 질문: 에어팟 살까", createdAt: new Date(Date.now() - 3_600_000) },
        { threadId: thread.id, userId: fx.userA, role: "ASSISTANT", content: "A의 비밀 답변", purchaseId: pur.id, createdAt: new Date(Date.now() - 3_599_000) },
      ],
    });
    await prisma.savingGoal.create({ data: { userId: fx.userA, month, targetAmount: 1_000_000 } });
    await prisma.aiReport.create({ data: { userId: fx.userA, month, kind: "ANALYSIS", result: { headline: "A의 분석" }, model: "test" } });
  }, 30_000);

  afterAll(async () => {
    as(null);
    await prisma.user.deleteMany({ where: { email: { startsWith: "authz-test-" } } });
    await prisma.$disconnect();
  });

  beforeEach(() => {
    as(null);
    fakeLlm.classify.mockReset().mockResolvedValue({
      intent: "new_purchase",
      slots: { itemName: "노트북", price: 800000, priceUnknown: false, reason: null, ownedItems: null, monthlyIncome: null, assets: null },
      question: null,
    });
    fakeLlm.analyze.mockReset().mockResolvedValue(FAKE_ANALYSIS);
    fakeLlm.followup.mockReset().mockResolvedValue("후속 답변");
    fakeLlm.answer.mockReset().mockResolvedValue("소비 상담 답변");
  });

  // ───────────────────────────── 미인증 ─────────────────────────────
  describe("로그인하지 않으면 모든 API 가 401", () => {
    const cases: [string, Handler, string, string, { body?: unknown; params?: Record<string, string> }?][] = [
      ["GET 거래 목록", txList.GET, "GET", "/api/transactions"],
      ["POST 거래 추가", txList.POST, "POST", "/api/transactions", { body: { date: "2026-12-01", amount: 1000, merchant: "x" } }],
      ["PATCH 거래", txOne.PATCH, "PATCH", "/api/transactions/x", { body: { amount: 1 }, params: { id: "x" } }],
      ["DELETE 거래", txOne.DELETE, "DELETE", "/api/transactions/x", { params: { id: "x" } }],
      ["POST CSV 가져오기", txImport.POST, "POST", "/api/transactions/import", { body: { rows: [{ date: "2026-12-01", amount: "1", merchant: "x" }] } }],
      ["GET 정기 결제", subList.GET, "GET", "/api/subscriptions"],
      ["POST 정기 결제", subList.POST, "POST", "/api/subscriptions", { body: { name: "x", amount: 1, nextBillingDate: "2026-12-01" } }],
      ["PATCH 정기 결제", subOne.PATCH, "PATCH", "/api/subscriptions/x", { body: { amount: 1 }, params: { id: "x" } }],
      ["DELETE 정기 결제", subOne.DELETE, "DELETE", "/api/subscriptions/x", { params: { id: "x" } }],
      ["GET 구매 분석", purList.GET, "GET", "/api/purchases"],
      ["PATCH 구매 분석", purOne.PATCH, "PATCH", "/api/purchases/x", { body: { status: "WISHLIST" }, params: { id: "x" } }],
      ["DELETE 구매 분석", purOne.DELETE, "DELETE", "/api/purchases/x", { params: { id: "x" } }],
      ["POST 챗봇 메시지", chat.POST, "POST", "/api/chat", { body: { text: "에어팟 29만원 살까 말까" } }],
      ["GET 대화 목록", threadList.GET, "GET", "/api/chat/threads"],
      ["GET 대화 내용", threadOne.GET, "GET", "/api/chat/threads/x", { params: { id: "x" } }],
      ["DELETE 대화", threadOne.DELETE, "DELETE", "/api/chat/threads/x", { params: { id: "x" } }],
      ["GET 자산", assetList.GET, "GET", "/api/assets"],
      ["POST 자산", assetList.POST, "POST", "/api/assets", { body: { name: "x", amount: 1000 } }],
      ["PATCH 자산", assetOne.PATCH, "PATCH", "/api/assets/x", { body: { amount: 1000 }, params: { id: "x" } }],
      ["DELETE 자산", assetOne.DELETE, "DELETE", "/api/assets/x", { params: { id: "x" } }],
      ["PUT 월 소득", profile.PUT, "PUT", "/api/profile", { body: { monthlyIncome: 1000 } }],
      ["GET 목표", goals.GET, "GET", "/api/goals"],
      ["PUT 목표", goals.PUT, "PUT", "/api/goals", { body: { month: "2026-12", targetAmount: 1000 } }],
      ["DELETE 목표", goals.DELETE, "DELETE", `/api/goals?month=${month}`],
      ["GET 카테고리", cats.GET, "GET", "/api/categories"],
      ["POST 카테고리", cats.POST, "POST", "/api/categories", { body: { name: "x" } }],
      ["GET 대시보드", dash.GET, "GET", "/api/dashboard"],
      ["POST 샘플 불러오기", sample.POST, "POST", "/api/sample"],
      ["DELETE 샘플 삭제", sample.DELETE, "DELETE", "/api/sample"],
      ["GET 내 정보", me.GET, "GET", "/api/me"],
      ["DELETE 회원 탈퇴", me.DELETE, "DELETE", "/api/me"],
      ["GET AI 분석 이력", aiReports.GET, "GET", "/api/ai/reports"],
      ["POST AI 분석", aiAnalyze.POST, "POST", "/api/ai/analyze", { body: {} }],
    ];

    it.each(cases)("%s", async (_name, handler, method, path, opts) => {
      const r = await call(handler, method, path, opts);
      expect(r.status).toBe(401);
      expect(JSON.stringify(r.body)).not.toContain("A전용상점");
    });

    it("인증 실패 시 Claude 를 호출하지 않는다 (비용 보호)", async () => {
      await call(chat.POST, "POST", "/api/chat", { body: { text: "에어팟 29만원 살까 말까" } });
      expect(fakeLlm.classify).not.toHaveBeenCalled();
    });
  });

  // ───────────────────────────── 소비 내역 ─────────────────────────────
  describe("소비 내역", () => {
    it("소유자는 자신의 내역을 조회할 수 있다 (기준선)", async () => {
      as(fx.userA);
      const r = await call(txList.GET, "GET", "/api/transactions?sample=exclude");
      expect(r.status).toBe(200);
      expect(r.body.items.map((i: { id: string }) => i.id)).toContain(fx.txA);
    });

    it("다른 사용자의 목록에는 보이지 않는다", async () => {
      as(fx.userB);
      const r = await call(txList.GET, "GET", "/api/transactions");
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(0);
      expect(r.body.sum).toBe(0);
      expect(JSON.stringify(r.body)).not.toContain("A전용상점");
    });

    it("검색·카테고리 필터로도 남의 내역을 찾을 수 없다", async () => {
      as(fx.userB);
      for (const qs of [`q=${encodeURIComponent("A전용상점")}`, `categoryId=${fx.catA}`, `from=2000-01-01&to=2100-01-01`]) {
        const r = await call(txList.GET, "GET", `/api/transactions?${qs}`);
        expect(r.body.total, qs).toBe(0);
      }
    });

    it("다른 사용자는 수정할 수 없다 (404, 데이터 불변)", async () => {
      as(fx.userB);
      const r = await call(txOne.PATCH, "PATCH", `/api/transactions/${fx.txA}`, { body: { amount: 1, merchant: "해킹" }, params: { id: fx.txA } });
      expect(r.status).toBe(404);
      const row = await prisma.transaction.findUnique({ where: { id: fx.txA } });
      expect(row).toMatchObject({ amount: 12345, merchant: "A전용상점", userId: fx.userA });
    });

    it("다른 사용자는 삭제할 수 없다 (404, 데이터 유지)", async () => {
      as(fx.userB);
      const r = await call(txOne.DELETE, "DELETE", `/api/transactions/${fx.txA}`, { params: { id: fx.txA } });
      expect(r.status).toBe(404);
      expect(await prisma.transaction.count({ where: { id: fx.txA } })).toBe(1);
    });

    it("존재하지 않는 id 와 남의 id 의 응답이 같아 존재 여부를 알 수 없다", async () => {
      as(fx.userB);
      const other = await call(txOne.DELETE, "DELETE", `/api/transactions/${fx.txA}`, { params: { id: fx.txA } });
      const none = await call(txOne.DELETE, "DELETE", `/api/transactions/nonexistent`, { params: { id: "nonexistent" } });
      expect(other).toEqual(none);
    });

    it("요청 본문에 userId·isSample 을 넣어도 무시되고 본인 소유로 저장된다", async () => {
      as(fx.userB);
      const r = await call(txList.POST, "POST", "/api/transactions", {
        body: { date: today, amount: 5000, merchant: "B가 만든 내역", userId: fx.userA, isSample: true, source: "CSV" },
      });
      expect(r.status).toBe(201);
      const row = await prisma.transaction.findUnique({ where: { id: r.body.item.id } });
      expect(row).toMatchObject({ userId: fx.userB, isSample: false, source: "MANUAL" });
    });

    it("남의 카테고리를 자기 내역에 연결할 수 없다 (400)", async () => {
      as(fx.userB);
      const created = await call(txList.POST, "POST", "/api/transactions", { body: { date: today, amount: 1000, merchant: "내 내역" } });
      const post = await call(txList.POST, "POST", "/api/transactions", { body: { date: today, amount: 1000, merchant: "x", categoryId: fx.catA } });
      expect(post.status).toBe(400);
      const patch = await call(txOne.PATCH, "PATCH", `/api/transactions/${created.body.item.id}`, { body: { categoryId: fx.catA }, params: { id: created.body.item.id } });
      expect(patch.status).toBe(400);
      expect((await prisma.transaction.findUnique({ where: { id: created.body.item.id } }))?.categoryId).toBeNull();
    });

    it("CSV 가져오기: 남의 내역과 중복으로 판단하지 않고, 남의 카테고리에 연결하지 않는다", async () => {
      as(fx.userB);
      const r = await call(txImport.POST, "POST", "/api/transactions/import", {
        body: { rows: [{ date: today, amount: "12345", merchant: "A전용상점", category: A_CAT_NAME }], skipDuplicates: true },
      });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ imported: 1, skipped: 0 });
      const row = await prisma.transaction.findFirst({ where: { userId: fx.userB, merchant: "A전용상점" } });
      expect(row).not.toBeNull();
      expect(row?.categoryId).not.toBe(fx.catA);
      // 같은 파일을 다시 올리면 B 자신의 내역과는 중복 처리된다
      const again = await call(txImport.POST, "POST", "/api/transactions/import", {
        body: { rows: [{ date: today, amount: "12345", merchant: "A전용상점" }], skipDuplicates: true },
      });
      expect(again.body).toMatchObject({ imported: 0, skipped: 1 });
    });
  });

  // ───────────────────────────── 정기 결제 ─────────────────────────────
  describe("정기 결제", () => {
    it("다른 사용자의 목록·집계에 보이지 않는다", async () => {
      as(fx.userB);
      const r = await call(subList.GET, "GET", "/api/subscriptions");
      expect(r.body.items).toEqual([]);
      expect(r.body.monthlyTotal).toBe(0);
      expect(r.body.findings).toEqual([]);
    });

    it("소유자는 조회·수정할 수 있다 (기준선)", async () => {
      as(fx.userA);
      const list = await call(subList.GET, "GET", "/api/subscriptions");
      expect(list.body.items.map((s: { id: string }) => s.id)).toContain(fx.subA);
      const patch = await call(subOne.PATCH, "PATCH", `/api/subscriptions/${fx.subA}`, { body: { memo: "소유자 수정" }, params: { id: fx.subA } });
      expect(patch.status).toBe(200);
    });

    it("다른 사용자는 수정·삭제할 수 없다", async () => {
      as(fx.userB);
      const patch = await call(subOne.PATCH, "PATCH", `/api/subscriptions/${fx.subA}`, { body: { amount: 1, isActive: false }, params: { id: fx.subA } });
      const del = await call(subOne.DELETE, "DELETE", `/api/subscriptions/${fx.subA}`, { params: { id: fx.subA } });
      expect([patch.status, del.status]).toEqual([404, 404]);
      expect(await prisma.subscription.findUnique({ where: { id: fx.subA } })).toMatchObject({ amount: 9900, isActive: true, userId: fx.userA });
    });

    it("남의 카테고리를 연결할 수 없다 (400)", async () => {
      as(fx.userB);
      const r = await call(subList.POST, "POST", "/api/subscriptions", { body: { name: "x", amount: 1000, nextBillingDate: today, categoryId: fx.catA } });
      expect(r.status).toBe(400);
    });
  });

  // ───────────────────────────── 구매 분석 기록 ─────────────────────────────
  describe("구매 분석 기록", () => {
    it("다른 사용자의 기록 목록에 보이지 않는다", async () => {
      as(fx.userB);
      const r = await call(purList.GET, "GET", "/api/purchases");
      expect(r.body.items).toEqual([]);
      expect(r.body.wishlistTotal).toBe(0);
    });

    it("다른 사용자는 상태 변경·삭제할 수 없다", async () => {
      as(fx.userB);
      const patch = await call(purOne.PATCH, "PATCH", `/api/purchases/${fx.purA}`, { body: { status: "WISHLIST" }, params: { id: fx.purA } });
      const del = await call(purOne.DELETE, "DELETE", `/api/purchases/${fx.purA}`, { params: { id: fx.purA } });
      expect([patch.status, del.status]).toEqual([404, 404]);
      expect(await prisma.purchaseAnalysis.findUnique({ where: { id: fx.purA } })).toMatchObject({ status: "ANALYZED", userId: fx.userA });
    });

    it("소유자는 구매 예정 목록에 추가할 수 있고 허용되지 않은 상태 값은 400", async () => {
      as(fx.userA);
      const ok = await call(purOne.PATCH, "PATCH", `/api/purchases/${fx.purA}`, { body: { status: "WISHLIST" }, params: { id: fx.purA } });
      expect(ok.status).toBe(200);
      const bad = await call(purOne.PATCH, "PATCH", `/api/purchases/${fx.purA}`, { body: { status: "HACKED" }, params: { id: fx.purA } });
      expect(bad.status).toBe(400);
    });

    it("구매 분석을 만드는 별도 API(POST /api/purchases)는 더 이상 없다 (챗봇으로 일원화)", () => {
      expect("POST" in purList).toBe(false);
    });
  });

  // ───────────────────────────── 구매 상담 챗봇 ─────────────────────────────
  describe("구매 상담 챗봇", () => {
    const post = (body: unknown) => call(chat.POST, "POST", "/api/chat", { body });
    const reset = (userId: string) => prisma.chatThread.deleteMany({ where: { userId } }); // 메시지는 대화방과 함께 삭제됨

    it("소유자는 자신의 대화와 분석 카드를 조회할 수 있다 (기준선)", async () => {
      as(fx.userA);
      const list = await call(threadList.GET, "GET", "/api/chat/threads");
      expect(list.body.threads.map((t: { id: string }) => t.id)).toContain(fx.threadA);
      const one = await call(threadOne.GET, "GET", `/api/chat/threads/${fx.threadA}`, { params: { id: fx.threadA } });
      expect(one.status).toBe(200);
      expect(one.body.messages).toHaveLength(2);
      expect(one.body.messages[1].purchase.id).toBe(fx.purA);
    });

    it("다른 사용자의 대화 목록·내용에 A 의 대화가 보이지 않는다", async () => {
      as(fx.userB);
      const list = await call(threadList.GET, "GET", "/api/chat/threads");
      expect(JSON.stringify(list.body)).not.toContain("A의 비공개 대화");
      expect(list.body.threads.map((t: { id: string }) => t.id)).not.toContain(fx.threadA);
      const one = await call(threadOne.GET, "GET", `/api/chat/threads/${fx.threadA}`, { params: { id: fx.threadA } });
      expect(one.status).toBe(404);
      expect(JSON.stringify(one.body)).not.toContain("A의 비밀");
    });

    it("다른 사용자는 대화를 삭제할 수 없다 (404, 데이터 유지)", async () => {
      as(fx.userB);
      const r = await call(threadOne.DELETE, "DELETE", `/api/chat/threads/${fx.threadA}`, { params: { id: fx.threadA } });
      expect(r.status).toBe(404);
      expect(await prisma.chatThread.count({ where: { id: fx.threadA } })).toBe(1);
      expect(await prisma.chatMessage.count({ where: { threadId: fx.threadA } })).toBe(2);
    });

    it("다른 사용자의 대화방에 메시지를 보낼 수 없다 (404, AI 호출 없음, A 의 대화 불변)", async () => {
      as(fx.userB);
      await reset(fx.userB);
      const r = await post({ threadId: fx.threadA, text: "A의 대화에 끼어들기" });
      expect(r.status).toBe(404);
      expect(fakeLlm.classify).not.toHaveBeenCalled();
      expect(await prisma.chatMessage.count({ where: { threadId: fx.threadA } })).toBe(2);
      expect(await prisma.chatMessage.count({ where: { content: "A의 대화에 끼어들기" } })).toBe(0);
    });

    it("요청자 소유로 대화·메시지·분석이 저장되고, 본문의 userId 는 무시된다", async () => {
      as(fx.userC);
      await reset(fx.userC);
      const r = await post({ text: "노트북 80만원 살까 말까", userId: fx.userA });
      expect(r.status).toBe(201);
      const thread = await prisma.chatThread.findUnique({ where: { id: r.body.threadId }, include: { messages: { orderBy: { createdAt: "asc" } } } });
      expect(thread?.userId).toBe(fx.userC);
      expect(thread?.messages.map((m) => [m.role, m.userId])).toEqual([
        ["USER", fx.userC],
        ["ASSISTANT", fx.userC],
      ]);
      const purchaseId = thread?.messages[1].purchaseId;
      expect(purchaseId).toBeTruthy();
      expect(await prisma.purchaseAnalysis.findUnique({ where: { id: purchaseId! } })).toMatchObject({ userId: fx.userC });
    });

    it("AI 에 전달되는 입력(대화·직전 분석·소비 요약·구매 예정 목록)에 다른 사용자의 데이터가 섞이지 않는다", async () => {
      as(fx.userB);
      await reset(fx.userB);
      const r = await post({ text: "에어팟 29만원 살까 말까" });
      expect(r.status).toBe(201);

      // 이해 단계: 대화는 B 의 메시지 1개뿐, A 의 직전 분석(lastAnalysis)은 없음
      const classifyArg = fakeLlm.classify.mock.calls[0][0];
      expect(classifyArg.messages).toHaveLength(1);
      expect(classifyArg.lastAnalysis).toBeNull();

      // 분석 단계: 소비 요약은 B 자신의 데이터와 정확히 일치 (A 의 12,345원·구독이 섞이면 어긋남)
      const { context, messages } = fakeLlm.analyze.mock.calls[0][0];
      expect(JSON.stringify(messages)).not.toContain("A의");
      expect(JSON.stringify(context.wishlist)).not.toContain("A상품");
      const start = new Date(`${month}-01`);
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
      const mine = await prisma.transaction.findMany({ where: { userId: fx.userB, date: { gte: start, lt: end } }, select: { amount: true } });
      expect(context.analysis.summary.total).toBe(mine.reduce((s, t) => s + t.amount, 0));
      expect(context.analysis.subscriptions.count).toBe(0);
    });

    it("소비·자산 상담: AI 에 전달되는 소비 요약과 지표에 다른 사용자의 데이터가 섞이지 않는다", async () => {
      as(fx.userB);
      await reset(fx.userB);
      fakeLlm.classify.mockResolvedValue({
        intent: "spending",
        slots: { itemName: null, price: null, priceUnknown: false, reason: null, ownedItems: null, monthlyIncome: 3_000_000, assets: 20_000_000 },
        question: null,
      });
      const purchasesBefore = await prisma.purchaseAnalysis.count({ where: { userId: fx.userB } });
      const r = await post({ text: "월급 300만원 자산 2천만원인데 내 소비 어때?" });
      expect(r.status).toBe(201);
      expect(r.body.trace).toEqual(["classify", "load_context", "compute_metrics", "answer"]);
      expect(fakeLlm.analyze).not.toHaveBeenCalled();

      const { context, metrics, messages } = fakeLlm.answer.mock.calls[0][0];
      expect(messages).toHaveLength(1); // A 의 대화가 섞이지 않음
      const start = new Date(`${month}-01`);
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
      const mine = await prisma.transaction.findMany({ where: { userId: fx.userB, date: { gte: start, lt: end } }, select: { amount: true } });
      expect(context.analysis.summary.total).toBe(mine.reduce((s, t) => s + t.amount, 0));
      expect(context.analysis.subscriptions.count).toBe(0);
      expect(JSON.stringify(context)).not.toContain("A구독");
      expect(metrics).toMatchObject({ monthlyIncome: 3_000_000, assets: 20_000_000 });

      // 소비 상담은 구매 분석 기록·카드를 만들지 않고 답변만 저장한다
      const bot = await prisma.chatMessage.findFirst({ where: { threadId: r.body.threadId, role: "ASSISTANT" } });
      expect(bot?.content).toBe("소비 상담 답변");
      expect(bot?.purchaseId).toBeNull();
      expect(await prisma.purchaseAnalysis.count({ where: { userId: fx.userB } })).toBe(purchasesBefore);
    });

    it("후속 질문에는 같은 대화방의 직전 분석만 사용된다", async () => {
      as(fx.userB);
      await reset(fx.userB);
      const first = await post({ text: "에어팟 29만원 살까 말까" });
      const myPurchase = (await prisma.chatMessage.findFirst({ where: { threadId: first.body.threadId, purchaseId: { not: null } } }))!.purchaseId!;
      // 연타 제한 해제: 2시간 전으로 옮기되 사용자→챗봇 순서는 유지한다
      const old = Date.now() - 2 * 3_600_000;
      await prisma.chatMessage.updateMany({ where: { userId: fx.userB, role: "USER" }, data: { createdAt: new Date(old) } });
      await prisma.chatMessage.updateMany({ where: { userId: fx.userB, role: "ASSISTANT" }, data: { createdAt: new Date(old + 1000) } });
      fakeLlm.classify.mockClear();
      const second = await post({ threadId: first.body.threadId, text: "왜 보류야?" });
      expect(second.status).toBe(201);
      const arg = fakeLlm.classify.mock.calls[0][0];
      expect(arg.lastAnalysis).toMatchObject({ itemName: FAKE_ANALYSIS.itemName });
      expect(arg.messages.length).toBe(3); // 질문, 답변, 새 질문 (A 의 대화는 없음)
      expect(await prisma.purchaseAnalysis.count({ where: { id: myPurchase, userId: fx.userB } })).toBe(1);
    });

    it("입력 검증: 빈 메시지·너무 긴 메시지·누락·잘못된 JSON 은 400 이고 AI 를 호출하지 않는다", async () => {
      as(fx.userC);
      const bad = [{ body: { text: "" } }, { body: { text: "   " } }, { body: { text: "가".repeat(501) } }, { body: {} }, { rawBody: "{not json" }];
      for (const b of bad) expect((await call(chat.POST, "POST", "/api/chat", b)).status).toBe(400);
      expect(fakeLlm.classify).not.toHaveBeenCalled();
    });

    it("연타 제한: 직전 메시지 후 3초 이내에는 429 이고 AI 를 호출하지 않는다", async () => {
      as(fx.userC);
      await reset(fx.userC);
      expect((await post({ text: "모니터 40만원 살까 말까" })).status).toBe(201);
      expect((await post({ text: "모니터 40만원 살까 말까" })).status).toBe(429);
      expect(fakeLlm.classify).toHaveBeenCalledTimes(1);
    });

    it("하루 60개 제한: 59개까지는 허용되고 60개째 이후는 429", async () => {
      as(fx.userC);
      await reset(fx.userC);
      const old = new Date(Date.now() - 2 * 3_600_000);
      const t = await prisma.chatThread.create({ data: { userId: fx.userC, title: "한도 시험" } });
      await prisma.chatMessage.createMany({ data: Array.from({ length: 59 }, (_, i) => ({ threadId: t.id, userId: fx.userC, role: "USER" as const, content: `이전 ${i}`, createdAt: old })) });
      const allowed = await post({ text: "마지막으로 허용되는 메시지" });
      expect(allowed.status).toBe(201); // 60번째
      await prisma.chatMessage.updateMany({ where: { userId: fx.userC }, data: { createdAt: old } }); // 연타 제한 해제
      fakeLlm.classify.mockClear();
      const blocked = await post({ text: "한도를 넘은 메시지" });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error).toContain("60");
      expect(fakeLlm.classify).not.toHaveBeenCalled();
    });

    it("하루 한도는 사용자별로 따로 계산된다", async () => {
      as(fx.userB);
      await reset(fx.userB);
      expect((await post({ text: "한도가 다른 사용자 영향 없음" })).status).toBe(201);
    });

    it("대화방 길이 제한: 메시지 60개가 찬 대화방에는 더 보낼 수 없다 (400)", async () => {
      as(fx.userC);
      await reset(fx.userC);
      const old = new Date(Date.now() - 2 * 3_600_000);
      const t = await prisma.chatThread.create({ data: { userId: fx.userC, title: "긴 대화" } });
      await prisma.chatMessage.createMany({
        data: Array.from({ length: 60 }, (_, i) => ({ threadId: t.id, userId: fx.userC, role: (i % 2 ? "ASSISTANT" : "USER") as "USER" | "ASSISTANT", content: `m${i}`, createdAt: old })),
      });
      const r = await post({ threadId: t.id, text: "더 보내기" });
      expect(r.status).toBe(400);
      expect(r.body.error).toContain("새 대화");
      expect(fakeLlm.classify).not.toHaveBeenCalled();
    });

    it("AI 오류로 실패한 턴은 대화에 남지 않는다 (사용자 메시지·분석 기록 모두)", async () => {
      as(fx.userC);
      await reset(fx.userC);
      vi.spyOn(console, "error").mockImplementation(() => {});
      const before = await prisma.purchaseAnalysis.count({ where: { userId: fx.userC } });
      fakeLlm.analyze.mockRejectedValue(new Error("boom"));
      const r = await post({ text: "실패하는 요청 노트북 80만원" });
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect(await prisma.chatThread.count({ where: { userId: fx.userC } })).toBe(0);
      expect(await prisma.chatMessage.count({ where: { userId: fx.userC } })).toBe(0);
      expect(await prisma.asset.count({ where: { userId: fx.userC } })).toBe(0); // 자산도 함께 삭제
      expect(await prisma.purchaseAnalysis.count({ where: { userId: fx.userC } })).toBe(before);
    });

    it("대화를 삭제해도 저장된 구매 분석 기록(구매 예정 목록)은 남는다", async () => {
      as(fx.userC);
      await reset(fx.userC);
      const r = await post({ text: "노트북 80만원 살까 말까" });
      const purchaseId = (await prisma.chatMessage.findFirst({ where: { threadId: r.body.threadId, purchaseId: { not: null } } }))!.purchaseId!;
      const del = await call(threadOne.DELETE, "DELETE", `/api/chat/threads/${r.body.threadId}`, { params: { id: r.body.threadId } });
      expect(del.status).toBe(200);
      expect(await prisma.chatThread.count({ where: { id: r.body.threadId } })).toBe(0);
      expect(await prisma.purchaseAnalysis.count({ where: { id: purchaseId } })).toBe(1);
    });
  });

  // ───────────────────────────── 자산 · 소득 ─────────────────────────────
  describe("자산 · 소득 (민감 정보)", () => {
    it("소유자는 자신의 자산·소득과 종류별 합계를 조회할 수 있다 (기준선)", async () => {
      as(fx.userA);
      const r = await call(assetList.GET, "GET", "/api/assets");
      expect(r.status).toBe(200);
      expect(r.body.items.map((i: { id: string }) => i.id)).toContain(fx.assetA);
      expect(r.body.profile).toMatchObject({ monthlyIncome: 4_321_000, assetsTotal: 7_777_000, liquidAssets: 7_777_000 });
    });

    it("다른 사용자의 목록·합계·소득에 A 의 자산과 소득이 보이지 않는다", async () => {
      as(fx.userB);
      await prisma.asset.deleteMany({ where: { userId: fx.userB } });
      await prisma.user.update({ where: { id: fx.userB }, data: { monthlyIncome: null } });
      const r = await call(assetList.GET, "GET", "/api/assets");
      expect(r.status).toBe(200);
      expect(r.body.items).toEqual([]);
      expect(r.body.profile).toMatchObject({ monthlyIncome: null, assetsTotal: 0, liquidAssets: 0, byKind: [] });
      const text = JSON.stringify(r.body);
      for (const secret of ["A의 비밀 적금", "7777000", "4321000"]) expect(text).not.toContain(secret);
    });

    it("다른 사용자는 수정·삭제할 수 없다 (404, 데이터 불변)", async () => {
      as(fx.userB);
      const patch = await call(assetOne.PATCH, "PATCH", `/api/assets/${fx.assetA}`, { body: { amount: 1, name: "해킹" }, params: { id: fx.assetA } });
      const del = await call(assetOne.DELETE, "DELETE", `/api/assets/${fx.assetA}`, { params: { id: fx.assetA } });
      expect([patch.status, del.status]).toEqual([404, 404]);
      expect(await prisma.asset.findUnique({ where: { id: fx.assetA } })).toMatchObject({ name: "A의 비밀 적금", amount: 7_777_000, userId: fx.userA });
    });

    it("존재하지 않는 id 와 남의 id 의 응답이 같아 존재 여부를 알 수 없다", async () => {
      as(fx.userB);
      const other = await call(assetOne.DELETE, "DELETE", `/api/assets/${fx.assetA}`, { params: { id: fx.assetA } });
      const none = await call(assetOne.DELETE, "DELETE", `/api/assets/nonexistent`, { params: { id: "nonexistent" } });
      expect(other).toEqual(none);
    });

    it("요청 본문의 userId 는 무시되고 본인 소유로 저장된다", async () => {
      as(fx.userB);
      const r = await call(assetList.POST, "POST", "/api/assets", { body: { name: "B의 통장", kind: "CASH", amount: 2_000_000, userId: fx.userA } });
      expect(r.status).toBe(201);
      expect(await prisma.asset.findUnique({ where: { id: r.body.item.id } })).toMatchObject({ userId: fx.userB });
      expect(await prisma.asset.count({ where: { userId: fx.userA } })).toBe(1);
    });

    it("월 소득 저장은 본인 것만 바꾼다 (A 의 소득은 그대로), null 이면 삭제", async () => {
      as(fx.userB);
      expect((await call(profile.PUT, "PUT", "/api/profile", { body: { monthlyIncome: 1_000_000, userId: fx.userA } })).status).toBe(200);
      expect((await prisma.user.findUnique({ where: { id: fx.userA } }))?.monthlyIncome).toBe(4_321_000);
      expect((await prisma.user.findUnique({ where: { id: fx.userB } }))?.monthlyIncome).toBe(1_000_000);
      expect((await call(profile.PUT, "PUT", "/api/profile", { body: { monthlyIncome: null } })).body.monthlyIncome).toBeNull();
      await call(profile.PUT, "PUT", "/api/profile", { body: { monthlyIncome: 1_000_000 } });
    });

    it("입력 검증: 0원·음수·20억 초과·이름 없음·잘못된 종류는 400", async () => {
      as(fx.userC);
      const bad = [{ name: "a", amount: 0 }, { name: "a", amount: -1 }, { name: "a", amount: 2_000_000_001 }, { name: " ", amount: 1000 }, { name: "a", amount: 1000, kind: "CRYPTO" }];
      for (const b of bad) expect((await call(assetList.POST, "POST", "/api/assets", { body: b })).status, JSON.stringify(b)).toBe(400);
      expect((await call(profile.PUT, "PUT", "/api/profile", { body: { monthlyIncome: 0 } })).status).toBe(400);
      expect((await call(assetList.POST, "POST", "/api/assets", { rawBody: "{not json" })).status).toBe(400);
    });

    it("자산은 사용자당 최대 30개 (사용자별로 따로 계산)", async () => {
      as(fx.userC);
      await prisma.asset.deleteMany({ where: { userId: fx.userC } });
      await prisma.asset.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ userId: fx.userC, name: `자산${i}`, kind: "CASH" as const, amount: 1000 })) });
      const over = await call(assetList.POST, "POST", "/api/assets", { body: { name: "31번째", amount: 1000 } });
      expect(over.status).toBe(400);
      expect(over.body.error).toContain("30");
      as(fx.userB);
      expect((await call(assetList.POST, "POST", "/api/assets", { body: { name: "B 추가", amount: 1000 } })).status).toBe(201);
      await prisma.asset.deleteMany({ where: { userId: fx.userC } });
    });

    it("소비 상담 AI 에는 본인의 소득·종류별 합계만 전달되고, 자산 이름과 다른 사용자의 값은 전달되지 않는다", async () => {
      as(fx.userB);
      await prisma.asset.deleteMany({ where: { userId: fx.userB } });
      await prisma.user.update({ where: { id: fx.userB }, data: { monthlyIncome: 1_000_000 } });
      await call(assetList.POST, "POST", "/api/assets", { body: { name: "B의 비밀 통장", kind: "CASH", amount: 2_000_000 } });
      await prisma.chatThread.deleteMany({ where: { userId: fx.userB } });
      fakeLlm.classify.mockResolvedValue({
        intent: "spending",
        slots: { itemName: null, price: null, priceUnknown: false, reason: null, ownedItems: null, monthlyIncome: null, assets: null },
        question: null,
      });
      const r = await call(chat.POST, "POST", "/api/chat", { body: { text: "내 자산으로 몇 달 버틸 수 있어?" } });
      expect(r.status).toBe(201);
      const arg = fakeLlm.answer.mock.calls[0][0];
      expect(arg.profile).toMatchObject({ monthlyIncome: 1_000_000, assetsTotal: 2_000_000, liquidAssets: 2_000_000 });
      expect(arg.metrics).toMatchObject({ assets: 2_000_000, assetsSource: "저장된 정보", monthlyIncome: 1_000_000, incomeSource: "저장된 정보" });
      const sent = JSON.stringify(arg);
      for (const secret of ["A의 비밀 적금", "B의 비밀 통장", "7777000", "4321000"]) expect(sent, secret).not.toContain(secret);
    });

    it("구매 분석에도 본인의 저장된 월 소득만 쓰인다 (대화에서 말하지 않은 경우)", async () => {
      as(fx.userB);
      await prisma.chatThread.deleteMany({ where: { userId: fx.userB } });
      const r = await call(chat.POST, "POST", "/api/chat", { body: { text: "노트북 80만원 살까 말까" } });
      expect(r.status).toBe(201);
      expect(fakeLlm.analyze.mock.calls[0][0].slots.monthlyIncome).toBe(1_000_000); // A 의 4,321,000 이 아님
    });
  });

  // ───────────────────────────── 목표·카테고리·대시보드·AI 이력 ─────────────────────────────
  describe("목표 / 카테고리 / 대시보드 / AI 이력", () => {
    it("목표: 다른 사용자가 같은 달 목표를 설정·삭제해도 A 의 목표는 그대로", async () => {
      as(fx.userB);
      expect((await call(goals.GET, "GET", "/api/goals")).body.goals).toEqual([]);
      const put = await call(goals.PUT, "PUT", "/api/goals", { body: { month, targetAmount: 500_000 } });
      expect(put.status).toBe(200);
      expect(await prisma.savingGoal.findUnique({ where: { userId_month: { userId: fx.userA, month } } })).toMatchObject({ targetAmount: 1_000_000 });
      expect(await prisma.savingGoal.findUnique({ where: { userId_month: { userId: fx.userB, month } } })).toMatchObject({ targetAmount: 500_000 });
      await call(goals.DELETE, "DELETE", `/api/goals?month=${month}`);
      expect(await prisma.savingGoal.count({ where: { userId: fx.userA, month } })).toBe(1);
      expect(await prisma.savingGoal.count({ where: { userId: fx.userB, month } })).toBe(0);
    });

    it("카테고리: 다른 사용자의 목록에 A 의 카테고리가 없다", async () => {
      as(fx.userB);
      const r = await call(cats.GET, "GET", "/api/categories");
      expect(r.status).toBe(200);
      expect(r.body.categories.length).toBeGreaterThan(0);
      expect(JSON.stringify(r.body)).not.toContain(A_CAT_NAME);
      expect(r.body.categories.map((c: { id: string }) => c.id)).not.toContain(fx.catA);
    });

    it("대시보드: 다른 사용자의 집계에 A 의 지출·구독이 섞이지 않는다", async () => {
      as(fx.userA);
      const a = await call(dash.GET, "GET", `/api/dashboard?month=${month}`);
      expect(a.status).toBe(200);
      expect(a.body.summary.total).toBeGreaterThanOrEqual(12345);
      expect(a.body.subscriptions.count).toBeGreaterThan(0);

      as(fx.userC);
      await prisma.transaction.deleteMany({ where: { userId: fx.userC } });
      const c = await call(dash.GET, "GET", `/api/dashboard?month=${month}`);
      expect(c.body.summary.total).toBe(0);
      expect(c.body.subscriptions.count).toBe(0);
      expect(c.body.goal).toBeNull();
      expect(c.body.ai).toBeNull();
      expect(JSON.stringify(c.body)).not.toContain(A_CAT_NAME);
    });

    it("AI 분석 이력은 본인 것만 조회된다", async () => {
      as(fx.userA);
      expect((await call(aiReports.GET, "GET", "/api/ai/reports")).body.reports).toHaveLength(1);
      as(fx.userB);
      expect((await call(aiReports.GET, "GET", "/api/ai/reports")).body.reports).toEqual([]);
    });
  });

  // ───────────────────────────── 샘플 데이터 · 내 정보 · 탈퇴 ─────────────────────────────
  describe("샘플 데이터 / 내 정보 / 회원 탈퇴", () => {
    it("다른 사용자가 샘플을 불러오거나 삭제해도 A 의 샘플은 유지된다", async () => {
      as(fx.userB);
      const load = await call(sample.POST, "POST", "/api/sample");
      expect(load.status).toBe(201);
      expect(await prisma.transaction.count({ where: { id: fx.txSampleA } })).toBe(1);
      const del = await call(sample.DELETE, "DELETE", "/api/sample");
      expect(del.body.deleted.transactions).toBeGreaterThan(0);
      expect(await prisma.transaction.count({ where: { id: fx.txSampleA } })).toBe(1);
      expect(await prisma.transaction.count({ where: { userId: fx.userB, isSample: true } })).toBe(0);
    }, 30_000);

    it("내 정보에는 본인 데이터만, 비밀번호 해시는 포함되지 않는다", async () => {
      as(fx.userA);
      const r = await call(me.GET, "GET", "/api/me");
      expect(r.status).toBe(200);
      expect(r.body.user.email).toBe(`${TAG}-A@saveon.test`);
      expect(r.body.counts.sampleTransactions).toBe(1);
      expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    });

    it("탈퇴는 본인 데이터만 삭제하고 다른 사용자의 데이터는 건드리지 않는다", async () => {
      as(fx.userC);
      await prisma.asset.create({ data: { userId: fx.userC, name: "탈퇴 전 자산", amount: 5000 } });
      const t = await prisma.chatThread.create({ data: { userId: fx.userC, title: "탈퇴 전 대화" } });
      await prisma.chatMessage.create({ data: { threadId: t.id, userId: fx.userC, role: "USER", content: "탈퇴 전 메시지" } });
      const r = await call(me.DELETE, "DELETE", "/api/me");
      expect(r.status).toBe(200);
      expect(await prisma.user.count({ where: { id: fx.userC } })).toBe(0);
      expect(await prisma.chatThread.count({ where: { userId: fx.userC } })).toBe(0);
      expect(await prisma.chatMessage.count({ where: { userId: fx.userC } })).toBe(0);
      expect(await prisma.purchaseAnalysis.count({ where: { userId: fx.userC } })).toBe(0);
      // A 의 데이터는 모두 그대로
      expect(await prisma.user.count({ where: { id: fx.userA } })).toBe(1);
      expect(await prisma.transaction.count({ where: { userId: fx.userA } })).toBe(2);
      expect(await prisma.subscription.count({ where: { userId: fx.userA } })).toBe(1);
      expect(await prisma.asset.count({ where: { userId: fx.userA } })).toBe(1); // A 의 자산은 그대로
      expect(await prisma.purchaseAnalysis.count({ where: { userId: fx.userA } })).toBe(1);
    });

    it("탈퇴한 사용자의 세션으로는 더 이상 데이터를 만들 수 없다", async () => {
      as(fx.userC); // 삭제된 계정의 (아직 유효한) 토큰
      const r = await call(txList.POST, "POST", "/api/transactions", { body: { date: today, amount: 1000, merchant: "유령 계정" } });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(await prisma.transaction.count({ where: { merchant: "유령 계정" } })).toBe(0);
    });
  });
});
