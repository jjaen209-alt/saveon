import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json } from "@/lib/api";
import { serializeChatMessage } from "@/lib/ai/chat/run";

async function getOwnThread(userId: string, id: string) {
  const t = await prisma.chatThread.findFirst({ where: { id, userId }, select: { id: true, title: true } });
  if (!t) throw new ApiError(404, "대화를 찾을 수 없습니다.");
  return t;
}

/** 대화방의 메시지 전체 (답변에 연결된 분석 카드 포함) */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/chat/threads/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  const thread = await getOwnThread(userId, id);
  const messages = await prisma.chatMessage.findMany({
    where: { threadId: thread.id },
    orderBy: { createdAt: "asc" },
    take: 200,
    include: { purchase: true },
  });
  return json({ thread, messages: messages.map(serializeChatMessage) });
});

/** 대화방 삭제. 저장된 구매 분석 기록(구매 예정 목록)은 그대로 남는다 */
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/chat/threads/[id]">) => {
  const userId = await requireUserId();
  const { id } = await ctx.params;
  await getOwnThread(userId, id);
  await prisma.chatThread.delete({ where: { id } });
  return json({ ok: true });
});
