import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

// 로그인하지 않은 사용자가 앱 화면에 접근하면 /login 으로 보낸다.
// API 라우트는 각 핸들러에서 requireUserId() 로 401 을 반환하므로 여기서 제외.
const { auth } = NextAuth(authConfig);

export default auth;

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sample.csv|.*\\.(?:png|svg|ico|jpg)$).*)"],
};
