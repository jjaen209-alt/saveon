import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json } from "@/lib/api";

export const GET = handle(async () => {
  const userId = await requireUserId();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, createdAt: true },
  });
  if (!user) throw new ApiError(401, "사용자 정보를 찾을 수 없습니다. 다시 로그인해주세요.");
  const [sampleTx, sampleSub, realTx, realSub] = await Promise.all([
    prisma.transaction.count({ where: { userId, isSample: true } }),
    prisma.subscription.count({ where: { userId, isSample: true } }),
    prisma.transaction.count({ where: { userId, isSample: false } }),
    prisma.subscription.count({ where: { userId, isSample: false } }),
  ]);
  return json({
    user,
    counts: { sampleTransactions: sampleTx, sampleSubscriptions: sampleSub, transactions: realTx, subscriptions: realSub },
    aiEnabled: !!process.env.ANTHROPIC_API_KEY,
  });
});

/** 회원 탈퇴: 모든 데이터 삭제 (Cascade) */
export const DELETE = handle(async () => {
  const userId = await requireUserId();
  await prisma.user.delete({ where: { id: userId } });
  return json({ ok: true });
});
