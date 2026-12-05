/**
 * 호출 제한 통합 테스트 (실제 로컬 DB 사용)
 *  - consumeRateLimit: 한도, 창 만료 후 초기화, 동시 요청에서도 한도 초과 없음
 *  - 회원가입: IP 당 한도 초과 시 429
 *  - AI 분석: 하루 한도 초과 시 429, 잘못된 요청은 한도를 차감하지 않음
 *  - 안전장치: DATABASE_URL 이 localhost 가 아니면 전체 건너뜀
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

// Claude 호출은 모의 (비용 방지). 한도 로직만 검증한다.
vi.mock("@/lib/ai/claude", () => ({
  AI_MODEL: "test-model",
  analyzeSpending: vi.fn(async () => ({ summary: "테스트", items: [] })),
}));

import { prisma } from "@/lib/db";
import { consumeRateLimit } from "@/lib/server/rate-limit";
import { currentMonthKey, parseDateKey, toDateKey, todayKST } from "@/lib/dates";
import { POST as register } from "@/app/api/register/route";
import { POST as analyze } from "@/app/api/ai/analyze/route";

const TEST_PREFIX = "ratelimit-test";
const createdUserIds: string[] = [];
const createdKeys: string[] = [];
let dbOk = false;

function jsonReq(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  const check = await checkTestDb();
  dbOk = check.ok;
  if (!check.ok) console.warn(`[rate-limit test] 건너뜀: ${check.reason}`);
});

afterAll(async () => {
  if (!dbOk) return;
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.rateLimit.deleteMany({ where: { key: { in: createdKeys } } });
  await prisma.$disconnect();
});

// DB 가 없으면 각 테스트를 조용히 건너뛴다 (setup 에서 경고 출력)
const run = (name: string, fn: () => Promise<void>) =>
  it(name, async () => {
    if (!dbOk) return;
    await fn();
  });

describe("consumeRateLimit", () => {
  run("한도까지 허용하고 그 이후는 거부한다", async () => {
    const key = `${TEST_PREFIX}:basic:${Date.now()}`;
    createdKeys.push(key);
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(key, 3, 60_000));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[3].count).toBe(4);
  });

  run("창이 지나면 카운터가 초기화된다", async () => {
    const key = `${TEST_PREFIX}:window:${Date.now()}`;
    createdKeys.push(key);
    expect((await consumeRateLimit(key, 1, 300)).allowed).toBe(true);
    expect((await consumeRateLimit(key, 1, 300)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 400));
    expect((await consumeRateLimit(key, 1, 300)).allowed).toBe(true);
  });

  run("동시에 많은 요청이 와도 한도를 넘지 않는다", async () => {
    const key = `${TEST_PREFIX}:race:${Date.now()}`;
    createdKeys.push(key);
    const results = await Promise.all(Array.from({ length: 20 }, () => consumeRateLimit(key, 5, 60_000)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });
});

describe("회원가입 IP 한도", () => {
  run("같은 IP 에서 5회 가입 후 6번째는 429", async () => {
    const ip = `10.99.${Date.now() % 250}.1`;
    createdKeys.push(`register:${ip}`);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await register(
        jsonReq("http://localhost/api/register", {
          name: "테스트",
          email: `${TEST_PREFIX}-${Date.now()}-${i}@example.com`,
          password: "Test1234",
        }, { "x-forwarded-for": ip }),
      );
      statuses.push(res.status);
      if (res.status === 201) {
        const body = (await res.json()) as { id: string };
        createdUserIds.push(body.id);
      }
    }
    expect(statuses.slice(0, 5).every((s) => s === 201)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});

describe("AI 분석 일일 한도", () => {
  run("한도에 도달하면 429, 잘못된 요청은 한도를 차감하지 않는다", async () => {
    const user = await prisma.user.create({
      data: { email: `${TEST_PREFIX}-ai-${Date.now()}@example.com`, name: "한도테스트", passwordHash: "x" },
    });
    createdUserIds.push(user.id);
    session.userId = user.id;
    const key = `ai-analyze:${user.id}`;
    createdKeys.push(key);

    // 분석할 데이터가 없으면 400 이고, 한도는 차감되지 않아야 한다
    const empty = await analyze(jsonReq("http://localhost/api/ai/analyze", { month: currentMonthKey() }));
    expect(empty.status).toBe(400);
    expect(await prisma.rateLimit.findUnique({ where: { key } })).toBeNull();

    // 거래 1건을 넣고 분석하면 성공(201)하고 1회 차감된다
    await prisma.transaction.create({
      data: { userId: user.id, date: parseDateKey(toDateKey(todayKST()))!, amount: 10000, merchant: "테스트", type: "VARIABLE", source: "MANUAL" },
    });
    const ok = await analyze(jsonReq("http://localhost/api/ai/analyze", { month: currentMonthKey() }));
    expect(ok.status).toBe(201);
    expect((await prisma.rateLimit.findUnique({ where: { key } }))?.count).toBe(1);

    // 30초 재실행 쿨다운을 피하려고 직전 기록을 지우고, 한도(10회)를 채운 뒤 다음 요청은 429
    await prisma.aiReport.deleteMany({ where: { userId: user.id } });
    await prisma.rateLimit.update({ where: { key }, data: { count: 10 } });
    const blocked = await analyze(jsonReq("http://localhost/api/ai/analyze", { month: currentMonthKey() }));
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as { error: string };
    expect(body.error).toContain("하루 10회");
    session.userId = null;
  });
});
