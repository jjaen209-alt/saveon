import { describe, expect, it } from "vitest";
import { authConfig, PUBLIC_PATHS } from "@/lib/auth.config";

// proxy(미들웨어)가 화면 접근을 허용할지 결정하는 규칙
const authorized = authConfig.callbacks!.authorized!;

function run(path: string, loggedIn: boolean) {
  return authorized({
    auth: loggedIn ? ({ user: { id: "u1" } } as never) : null,
    request: { nextUrl: new URL(`http://localhost${path}`) } as never,
  });
}

describe("화면 접근 제어 (authorized)", () => {
  it("공개 경로는 로그인 없이 접근 가능", () => {
    for (const p of ["/", "/login", "/signup"]) expect(run(p, false)).toBe(true);
    expect(PUBLIC_PATHS).toEqual(["/", "/login", "/signup"]);
  });

  it.each(["/dashboard", "/transactions", "/subscriptions", "/insights", "/purchases", "/goals", "/settings", "/dashboard/anything", "/unknown-page"])(
    "로그인하지 않으면 %s 접근 불가",
    (p) => {
      expect(run(p, false)).toBe(false);
    },
  );

  it.each(["/dashboard", "/transactions", "/purchases", "/settings"])("로그인하면 %s 접근 가능", (p) => {
    expect(run(p, true)).toBe(true);
  });

  it("로그인한 사용자가 /login, /signup 에 가면 대시보드로 보낸다", () => {
    for (const p of ["/login", "/signup"]) {
      const r = run(p, true) as Response;
      expect(r).toBeInstanceOf(Response);
      expect(new URL(r.headers.get("location")!).pathname).toBe("/dashboard");
    }
  });

  it("로그인한 사용자도 랜딩(/)은 볼 수 있다", () => {
    expect(run("/", true)).toBe(true);
  });
});

describe("세션 토큰 콜백", () => {
  const { jwt, session } = authConfig.callbacks!;

  it("로그인 시 사용자 id 를 토큰에 담고, 세션에 복원한다", async () => {
    const token = await jwt!({ token: {}, user: { id: "u1" } } as never);
    expect(token.uid).toBe("u1");
    const s = await session!({ session: { user: {} }, token } as never);
    expect((s as { user: { id: string } }).user.id).toBe("u1");
  });

  it("user 가 없는 후속 요청에서는 기존 토큰의 uid 를 유지한다", async () => {
    const token = await jwt!({ token: { uid: "u1" } } as never);
    expect(token.uid).toBe("u1");
  });

  it("토큰에 uid 가 없으면 세션에 id 를 만들어 주지 않는다", async () => {
    const s = await session!({ session: { user: {} }, token: {} } as never);
    expect((s as { user: { id?: string } }).user.id).toBeUndefined();
  });
});
