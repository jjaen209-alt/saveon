import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { MAX_ASSETS_PER_USER, assetSchema } from "@/lib/validators";
import { serializeAsset } from "@/lib/server/serialize";
import { buildSavedProfile } from "@/lib/ai/finance";

/** 내 자산 목록 + 월 소득 + 종류별 합계 */
export const GET = handle(async () => {
  const userId = await requireUserId();
  const [user, assets] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { monthlyIncome: true } }),
    prisma.asset.findMany({ where: { userId }, orderBy: [{ amount: "desc" }, { createdAt: "asc" }] }),
  ]);
  return json({ items: assets.map(serializeAsset), profile: buildSavedProfile(user?.monthlyIncome ?? null, assets) });
});

export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = assetSchema.parse(await readJson(req));
  const count = await prisma.asset.count({ where: { userId } });
  if (count >= MAX_ASSETS_PER_USER) throw new ApiError(400, `자산은 최대 ${MAX_ASSETS_PER_USER}개까지 등록할 수 있어요.`);
  const asset = await prisma.asset.create({ data: { userId, name: body.name, kind: body.kind, amount: body.amount } });
  return json({ item: serializeAsset(asset) }, 201);
});
