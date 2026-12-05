import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function json<T>(data: T, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

/** DB 연결 실패 계열 에러인지 판별 (Prisma / pg 드라이버) */
function isDbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; name?: string; message?: string };
  const codes = ["P1000", "P1001", "P1002", "P1017", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "57P01"];
  if (e.code && codes.includes(e.code)) return true;
  if (e.name === "PrismaClientInitializationError") return true;
  const msg = e.message ?? "";
  return /ECONNREFUSED|Can't reach database|connection terminated|DATABASE_URL/i.test(msg);
}

/** 라우트 핸들러 공통 예외 처리 래퍼 */
export function handle<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return json({ error: err.message, details: err.details }, err.status);
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return json(
      { error: first?.message ?? "입력값이 올바르지 않습니다.", details: err.issues },
      400,
    );
  }
  const code = (err as { code?: string })?.code;
  if (code === "P2002") return json({ error: "이미 존재하는 데이터입니다." }, 409);
  if (code === "P2025") return json({ error: "데이터를 찾을 수 없습니다." }, 404);
  if (isDbConnectionError(err)) {
    console.error("[db] connection error", err);
    return json({ error: "데이터베이스에 연결할 수 없습니다. 잠시 후 다시 시도해주세요." }, 503);
  }
  console.error("[api] unexpected error", err);
  return json({ error: "서버 오류가 발생했습니다." }, 500);
}

/** JSON 본문 파싱 (잘못된 JSON 은 400) */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "요청 본문이 올바른 JSON 이 아닙니다.");
  }
}
