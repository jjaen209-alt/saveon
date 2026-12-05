import "server-only";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";

/** categoryId 가 해당 사용자 소유인지 확인 (다른 사용자 카테고리 연결 방지) */
export async function assertOwnCategory(userId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const c = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { id: true } });
  if (!c) throw new ApiError(400, "존재하지 않는 카테고리입니다.");
}

export async function getOwnTransaction(userId: string, id: string) {
  const t = await prisma.transaction.findFirst({ where: { id, userId } });
  if (!t) throw new ApiError(404, "소비 내역을 찾을 수 없습니다.");
  return t;
}

export async function getOwnSubscription(userId: string, id: string) {
  const s = await prisma.subscription.findFirst({ where: { id, userId } });
  if (!s) throw new ApiError(404, "정기 결제를 찾을 수 없습니다.");
  return s;
}
