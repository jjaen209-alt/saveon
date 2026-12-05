import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json } from "@/lib/api";

/** 내 대화방 목록 (최근 대화 순) */
export const GET = handle(async () => {
  const userId = await requireUserId();
  const threads = await prisma.chatThread.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 30,
    select: { id: true, title: true, updatedAt: true },
  });
  return json({ threads: threads.map((t) => ({ id: t.id, title: t.title, updatedAt: t.updatedAt.toISOString() })) });
});
