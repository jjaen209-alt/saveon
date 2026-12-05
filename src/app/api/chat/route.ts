import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { ApiError, handle, json, readJson } from "@/lib/api";
import { runPurchaseChat } from "@/lib/ai/chat/run";
import { MAX_PURCHASE_INPUT } from "@/lib/ai/purchase-schema";

export const maxDuration = 120;

const COOLDOWN_MS = 3_000; // 연타 방지
const DAILY_LIMIT = 60; // 사용자당 하루 메시지 수 (API 비용 보호)
const THREAD_LIMIT = 60; // 대화방 하나의 최대 메시지 수

const bodySchema = z.object({
  threadId: z.string().trim().min(1).nullish(),
  text: z.string().trim().min(1, "메시지를 입력해주세요.").max(MAX_PURCHASE_INPUT, `${MAX_PURCHASE_INPUT}자 이내로 입력해주세요.`),
});

/** 챗봇에 메시지 보내기: 한도 확인 → LangGraph 실행 → 대화 저장 */
export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const { threadId, text } = bodySchema.parse(await readJson(req));

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await prisma.chatMessage.findMany({
    where: { userId, role: "USER", createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (recent[0] && Date.now() - recent[0].createdAt.getTime() < COOLDOWN_MS) throw new ApiError(429, "잠시 후 다시 시도해주세요.");
  if (recent.length >= DAILY_LIMIT) throw new ApiError(429, `하루 ${DAILY_LIMIT}개까지 메시지를 보낼 수 있어요. 내일 다시 시도해주세요.`);

  if (threadId) {
    const count = await prisma.chatMessage.count({ where: { threadId, userId } });
    if (count >= THREAD_LIMIT) throw new ApiError(400, "대화가 너무 길어졌어요. 새 대화를 시작해주세요.");
  }

  const result = await runPurchaseChat({ userId, threadId, text });
  return json({ threadId: result.thread.id, title: result.thread.title, messages: result.messages, trace: result.trace }, 201);
});
