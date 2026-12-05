import "server-only";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";

/**
 * 고정 창(fixed window) 호출 제한.
 * 카운터는 DB 의 RateLimit 테이블에 두어 서버리스 인스턴스끼리 공유한다(메모리 카운터는 인스턴스마다 달라 무력화됨).
 * 증가는 한 번의 원자적 UPSERT 로 처리하므로 동시 요청이 와도 한도를 넘지 않는다.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; count: number; resetAt: Date }> {
  const seconds = windowMs / 1000;
  const [row] = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, timezone('UTC', now()) + make_interval(secs => ${seconds}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= timezone('UTC', now()) THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= timezone('UTC', now())
                       THEN timezone('UTC', now()) + make_interval(secs => ${seconds})
                       ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"
  `;
  return { allowed: row.count <= limit, count: row.count, resetAt: row.resetAt };
}

/** 한도를 넘으면 429 를 던진다. 남은 대기 시간을 분 단위로 안내한다. */
export async function enforceRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message: (retryAfterMinutes: number) => string,
) {
  const { allowed, resetAt } = await consumeRateLimit(key, limit, windowMs);
  if (!allowed) {
    const minutes = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 60_000));
    throw new ApiError(429, message(minutes));
  }
}

/** 요청자 IP. Vercel 은 x-forwarded-for 의 첫 값에 실제 클라이언트 IP 를 넣는다. */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
