import type { NextAuthConfig } from "next-auth";

// proxy(미들웨어)에서도 쓰는 가벼운 설정: DB·bcrypt 를 import 하지 않는다.
export const PUBLIC_PATHS = ["/", "/login", "/signup"];

export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 14 },
  trustHost: true,
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isLoggedIn = !!auth?.user;
      const isPublic = PUBLIC_PATHS.includes(pathname);
      if (isPublic) {
        // 로그인 상태로 로그인/회원가입 페이지 접근 시 대시보드로
        if (isLoggedIn && (pathname === "/login" || pathname === "/signup")) {
          return Response.redirect(new URL("/dashboard", request.nextUrl));
        }
        return true;
      }
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.uid && session.user) session.user.id = token.uid as string;
      return session;
    },
  },
} satisfies NextAuthConfig;
