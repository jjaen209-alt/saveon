import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { profileSchema } from "@/lib/validators";

/** 월 소득 저장 (null 이면 삭제). 자산은 /api/assets */
export const PUT = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = profileSchema.parse(await readJson(req));
  const user = await prisma.user.update({ where: { id: userId }, data: { monthlyIncome: body.monthlyIncome }, select: { monthlyIncome: true } });
  return json({ monthlyIncome: user.monthlyIncome });
});
