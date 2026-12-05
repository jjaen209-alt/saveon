import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { authConfig } from "@/lib/auth.config";
import { loginSchema } from "@/lib/validators";
import { ApiError } from "@/lib/api";
import { consumeRateLimit } from "@/lib/server/rate-limit";

// 한 계정에 15분당 로그인 시도 10회까지 (무차별 대입 방지)
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) return null;
        // 한도 초과 시 로그인 실패로 처리한다(계정 존재 여부를 드러내지 않도록 동일한 응답)
        const limit = await consumeRateLimit(
          `login:${parsed.data.email.toLowerCase()}`,
          LOGIN_LIMIT,
          LOGIN_WINDOW_MS,
        );
        if (!limit.allowed) return null;
        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        });
        if (!user) return null;
        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
});

/** 로그인한 사용자 id 를 반환. 없으면 401 ApiError */
export async function requireUserId(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new ApiError(401, "로그인이 필요합니다.");
  return id;
}
