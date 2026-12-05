import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { categorySchema } from "@/lib/validators";
import { ensureDefaultCategories } from "@/lib/server/data";

export const GET = handle(async () => {
  const userId = await requireUserId();
  await ensureDefaultCategories(userId);
  const categories = await prisma.category.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    select: { id: true, name: true, color: true, icon: true, isDefault: true },
  });
  return json({ categories });
});

export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = categorySchema.parse(await readJson(req));
  const category = await prisma.category.create({ data: { userId, name: body.name, color: body.color } });
  return json({ category }, 201);
});
