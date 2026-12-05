"use client";

export class ClientApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** /api 호출 공통 함수: 오류 응답을 사용자에게 보여줄 메시지로 변환 */
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      cache: "no-store",
    });
  } catch {
    throw new ClientApiError(0, "네트워크 연결을 확인해주세요.");
  }
  if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/register")) {
    window.location.href = "/login";
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ClientApiError(res.status, (data as { error?: string })?.error ?? `요청에 실패했습니다. (${res.status})`);
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "알 수 없는 오류가 발생했습니다.";
}
