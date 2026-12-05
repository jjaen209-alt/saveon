import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { signupSchema } from "@/lib/validators";
import { ensureDefaultCategories } from "@/lib/server/data";
import { clientIp, enforceRateLimit } from "@/lib/server/rate-limit";

// IP 당 1시간에 가입 5회까지 (계정 대량 생성으로 AI 호출 한도를 우회하는 것 방지)
const SIGNUP_LIMIT = 5;
const HOUR_MS = 60 * 60 * 1000;

export const POST = handle(async (req: Request) => {
  await enforceRateLimit(
    `register:${clientIp(req)}`,
    SIGNUP_LIMIT,
    HOUR_MS,
    (min) => `가입 시도가 너무 많습니다. 약 ${min}분 후 다시 시도해주세요.`,
  );
  const body = signupSchema.parse(await readJson(req));
  const email = body.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (exists) throw new ApiError(409, "이미 가입된 이메일입니다.");
  const passwordHash = await bcrypt.hash(body.password, 10);
  const user = await prisma.user.create({ data: { email, name: body.name, passwordHash } });
  await ensureDefaultCategories(user.id);
  return json({ id: user.id, email: user.email, name: user.name }, 201);
});
