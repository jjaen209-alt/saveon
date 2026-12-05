import "server-only";
/**
 * 챗봇 한 턴 실행: DB 에서 대화 기록 읽기 → LangGraph 실행 → 결과 저장
 *
 * 이 앱은 LangGraph 의 '체크포인터'(대화 상태를 자동 저장해 주는 기능) 대신 우리 DB(Prisma)에
 * 대화를 저장하고, 매 턴마다 기록을 읽어 그래프에 넣는다.
 *   - 이유 1: 대화방 소유자 검사 등 권한 규칙을 기존 DB 규칙 그대로 적용하기 쉽다
 *   - 이유 2: 서버리스(Vercel)+무료 DB 에서 별도 연결/테이블을 늘리지 않는다
 * 그래프 입장에서는 '메시지 배열'이 입력일 뿐이라 어느 쪽이든 그래프 코드는 같다.
 */
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { currentMonthKey } from "@/lib/dates";
import { buildMonthAnalysis } from "@/lib/server/data";
import { serializePurchase } from "@/lib/server/serialize";
import { AI_MODEL, toAiApiError } from "@/lib/ai/claude";
import { buildChatGraph } from "@/lib/ai/chat/graph";
import { buildSavedProfile } from "@/lib/ai/finance";
import { createChatLLM } from "@/lib/ai/chat/llm";
import type { PurchaseAnalysisResult } from "@/lib/ai/purchase-schema";
import type { ChatLLM } from "@/lib/ai/chat/types";

/** LLM 에 넘기는 최근 대화 길이 (메시지 수) */
const HISTORY_WINDOW = 14;

function toLangChainMessages(rows: { role: "USER" | "ASSISTANT"; content: string }[]): BaseMessage[] {
  const msgs = rows.map((r) => (r.role === "USER" ? new HumanMessage(r.content) : new AIMessage(r.content)));
  while (msgs.length && msgs[0].getType() !== "human") msgs.shift(); // Claude 는 첫 메시지가 사용자 메시지여야 한다
  return msgs;
}

export async function runChat(args: { userId: string; threadId?: string | null; text: string; llm?: ChatLLM }) {
  const { userId, text } = args;

  // 1) 대화방 확인 (남의 대화방이면 404)
  let thread: { id: string; title: string } | null = null;
  if (args.threadId) {
    thread = await prisma.chatThread.findFirst({ where: { id: args.threadId, userId }, select: { id: true, title: true } });
    if (!thread) throw new ApiError(404, "대화를 찾을 수 없습니다.");
  }

  // 2) 최근 대화 + 직전 분석 결과 읽기
  const recent = thread
    ? await prisma.chatMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: "desc" }, take: HISTORY_WINDOW, select: { role: true, content: true } })
    : [];
  const lastCard = thread
    ? await prisma.chatMessage.findFirst({ where: { threadId: thread.id, purchaseId: { not: null } }, orderBy: { createdAt: "desc" }, include: { purchase: { select: { result: true } } } })
    : null;
  const lastAnalysis = (lastCard?.purchase?.result as PurchaseAnalysisResult | undefined) ?? null;

  // 2b) 설정에 저장된 소득·자산 (소비 상담의 자산 대비 비교, 구매 분석의 예산 부담 판단에 사용)
  const [owner, savedAssets] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { monthlyIncome: true } }),
    prisma.asset.findMany({ where: { userId }, select: { kind: true, amount: true } }),
  ]);
  const profile = buildSavedProfile(owner?.monthlyIncome ?? null, savedAssets);

  // 3) 그래프 준비: 바깥세상(DB)과 만나는 부분을 여기서 연결한다
  const graph = buildChatGraph({
    llm: args.llm ?? createChatLLM(),
    loadContext: async () => {
      const [analysis, wishlist] = await Promise.all([
        buildMonthAnalysis(userId, currentMonthKey(), "include"),
        prisma.purchaseAnalysis.findMany({ where: { userId, status: "WISHLIST" }, orderBy: { createdAt: "desc" }, take: 10, select: { itemName: true, price: true } }),
      ]);
      return { analysis, wishlist };
    },
    saveAnalysis: async ({ analysis, slots, inputText }) => {
      const price = analysis.price ?? slots.price ?? null;
      const saved = await prisma.purchaseAnalysis.create({
        data: {
          userId,
          input: inputText,
          itemName: analysis.itemName.slice(0, 100),
          price: price !== null && Number.isFinite(price) && price > 0 && price < 2_000_000_000 ? Math.round(price) : null,
          verdict: analysis.verdict,
          result: { ...analysis, price },
          model: AI_MODEL,
        },
        select: { id: true },
      });
      return saved.id;
    },
  });

  // 4) 실행 (이번 사용자 메시지를 대화 끝에 붙여 입력)
  let out;
  try {
    out = await graph.invoke({ messages: [...toLangChainMessages([...recent].reverse()), new HumanMessage(text)], lastAnalysis, profile });
  } catch (err) {
    throw toAiApiError(err);
  }

  // 5) 저장: 성공했을 때만 사용자 메시지와 답변을 함께 기록 (실패한 턴이 대화에 남지 않게)
  const now = Date.now();
  const saved = await prisma.$transaction(async (tx) => {
    const t =
      thread ??
      (await tx.chatThread.create({ data: { userId, title: text.replace(/\s+/g, " ").slice(0, 30) }, select: { id: true, title: true } }));
    const userMsg = await tx.chatMessage.create({ data: { threadId: t.id, userId, role: "USER", content: text, createdAt: new Date(now) } });
    const botMsg = await tx.chatMessage.create({
      data: { threadId: t.id, userId, role: "ASSISTANT", content: out.reply, purchaseId: out.purchaseId, createdAt: new Date(now + 1) },
      include: { purchase: true },
    });
    await tx.chatThread.update({ where: { id: t.id }, data: { updatedAt: new Date(now + 2) } });
    return { thread: t, userMsg, botMsg };
  });

  return {
    thread: saved.thread,
    messages: [serializeChatMessage(saved.userMsg), serializeChatMessage(saved.botMsg)],
    trace: out.trace,
  };
}

type MessageRow = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: Date;
  purchase?: Parameters<typeof serializePurchase>[0] | null;
};

export function serializeChatMessage(m: MessageRow) {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    createdAt: m.createdAt.toISOString(),
    purchase: m.purchase ? serializePurchase(m.purchase) : null,
  };
}
