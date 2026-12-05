import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { assetUpdateSchema } from "@/lib/validators";
import { serializeAsset } from "@/lib/server/serialize";

async function getOwnAsset(userId: string, id: string) {
  const a = await prisma.asset.findFirst({ where: { id, userId }, select: { id: true } });
  if (!a) throw new ApiError(404, "자산을 찾을 수 없습니다.");
}

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/assets/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnAsset(userId, id);
  const body = assetUpdateSchema.parse(await readJson(req));
  const asset = await prisma.asset.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.amount !== undefined ? { amount: body.amount } : {}),
    },
  });
  return json({ item: serializeAsset(asset) });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/assets/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnAsset(userId, id);
  await prisma.asset.delete({ where: { id } });
  return json({ ok: true });
});
