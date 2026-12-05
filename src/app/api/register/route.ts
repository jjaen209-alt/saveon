import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { signupSchema } from "@/lib/validators";
import { ensureDefaultCategories } from "@/lib/server/data";

export const POST = handle(async (req: Request) => {
  const body = signupSchema.parse(await readJson(req));
  const email = body.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (exists) throw new ApiError(409, "이미 가입된 이메일입니다.");
  const passwordHash = await bcrypt.hash(body.password, 10);
  const user = await prisma.user.create({ data: { email, name: body.name, passwordHash } });
  await ensureDefaultCategories(user.id);
  return json({ id: user.id, email: user.email, name: user.name }, 201);
});
