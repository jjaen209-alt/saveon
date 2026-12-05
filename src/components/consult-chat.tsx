"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Plus, Send, ShieldCheck, Trash2, MessageSquare } from "lucide-react";
import { useApp } from "@/components/app-context";
import { PurchaseResult } from "@/components/purchase-result";
import { Button, ErrorState, Spinner, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import type { Purchase } from "@/lib/client/types";
import { MAX_PURCHASE_INPUT } from "@/lib/ai/purchase-schema";
import { cn } from "@/lib/cn";

type ChatMsg = { id: string; role: "USER" | "ASSISTANT"; content: string; createdAt: string; purchase: Purchase | null };
type ThreadItem = { id: string; title: string; updatedAt: string };

const EXAMPLES = [
  "이번 달 지난달보다 얼마나 더 썼어?",
  "구독 중에 줄일 만한 거 알려줘",
  "월급 300만원인데 내 지출 괜찮은 편이야?",
  "자산이 2천만원인데 월 지출 기준으로 몇 달 버틸 수 있어?",
  "에어팟 프로 2세대 29만원인데 지금 사도 될까?",
];

// 단계 이름 → 사람이 읽는 말 (LangGraph 노드 이름)
const STEP_LABEL: Record<string, string> = {
  classify: "의도 파악",
  ask: "되묻기",
  offtopic: "범위 안내",
  followup: "후속 답변",
  load_context: "소비 데이터 조회",
  compute_metrics: "지표 계산",
  answer: "답변 생성",
  save: "저장",
  fail: "실패 처리",
};
/** "analyze#1(형식 오류)" 같은 트레이스 문자열을 "분석#1(형식 오류)" 로 */
function stepLabel(s: string) {
  const m = /^([a-z_]+)(#\d+)?(\(.*\))?$/.exec(s);
  if (!m) return s;
  const [, name, n, note] = m;
  const base = name === "analyze" ? "분석" : (STEP_LABEL[name] ?? name);
  return `${base}${n ?? ""}${note ?? ""}`;
}

export function ConsultChat({ onChanged }: { onChanged: () => void }) {
  const { me } = useApp();
  const toast = useToast();
  const [threads, setThreads] = useState<ThreadItem[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [traces, setTraces] = useState<Record<string, string[]>>({});
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState("");
  const [showThreads, setShowThreads] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const tempSeq = useRef(0);

  const loadThreads = useCallback(async () => {
    try {
      setThreads((await api<{ threads: ThreadItem[] }>("/api/chat/threads")).threads);
    } catch {
      /* 목록은 보조 정보라 실패해도 채팅은 계속 가능 */
    }
  }, []);
  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const openThread = async (id: string) => {
    setShowThreads(false);
    setThreadId(id);
    setError("");
    setLoadingThread(true);
    try {
      const r = await api<{ messages: ChatMsg[] }>(`/api/chat/threads/${id}`);
      setMessages(r.messages);
      setTraces({});
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingThread(false);
    }
  };

  const newChat = () => {
    setThreadId(null);
    setMessages([]);
    setTraces({});
    setError("");
    setShowThreads(false);
  };

  const removeThread = async (id: string) => {
    if (!confirm("이 대화를 삭제할까요? 저장된 구매 분석 기록은 남아 있어요.")) return;
    try {
      await api(`/api/chat/threads/${id}`, { method: "DELETE" });
      if (id === threadId) newChat();
      await loadThreads();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || sending) return;
    setError("");
    setSending(true);
    setInput("");
    tempSeq.current += 1;
    const temp: ChatMsg = { id: `tmp-${tempSeq.current}`, role: "USER", content: text, createdAt: "", purchase: null }; // 서버 응답 전 임시 표시용
    setMessages((m) => [...m, temp]);
    try {
      const r = await api<{ threadId: string; messages: ChatMsg[]; trace: string[] }>("/api/chat", { method: "POST", json: { threadId, text } });
      setThreadId(r.threadId);
      setMessages((m) => [...m.filter((x) => x.id !== temp.id), ...r.messages]);
      const bot = r.messages.find((x) => x.role === "ASSISTANT");
      if (bot) setTraces((t) => ({ ...t, [bot.id]: r.trace }));
      if (r.messages.some((x) => x.purchase)) onChanged();
      await loadThreads();
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== temp.id));
      setInput(text); // 실패하면 입력을 되돌려 다시 보낼 수 있게
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const setStatus = async (p: Purchase, status: Purchase["status"], msg: string) => {
    try {
      const r = await api<{ item: Purchase }>(`/api/purchases/${p.id}`, { method: "PATCH", json: { status } });
      setMessages((ms) => ms.map((m) => (m.purchase?.id === p.id ? { ...m, purchase: r.item } : m)));
      toast(msg);
      onChanged();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const aiOff = me?.aiEnabled === false;

  const ThreadList = (
    <ul className="space-y-1">
      {threads.length === 0 && <li className="px-3 py-2 text-sm text-muted">아직 대화가 없어요</li>}
      {threads.map((t) => (
        <li key={t.id} className={cn("group flex items-center gap-1 rounded-lg", t.id === threadId ? "bg-brand-50" : "hover:bg-gray-50")}>
          <button onClick={() => openThread(t.id)} className={cn("min-w-0 flex-1 truncate px-3 py-2 text-left text-sm", t.id === threadId ? "font-semibold text-brand-700" : "text-gray-700")}>
            {t.title}
          </button>
          <button onClick={() => removeThread(t.id)} className="mr-1 rounded-md p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-600" aria-label="대화 삭제">
            <Trash2 className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
      {/* 대화 목록: 데스크톱은 왼쪽, 모바일은 접이식 */}
      <aside className={cn("rounded-2xl border border-line/70 bg-white p-3 lg:block", showThreads ? "block" : "hidden")}>
        <Button variant="secondary" size="sm" className="mb-2 w-full" onClick={newChat}>
          <Plus className="size-4" /> 새 대화
        </Button>
        {ThreadList}
      </aside>

      <section className="flex h-[calc(100dvh-15rem)] min-h-[460px] flex-col overflow-hidden rounded-2xl border border-line/70 bg-white lg:h-[calc(100dvh-13rem)]">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5 lg:hidden">
          <button onClick={() => setShowThreads((v) => !v)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600">
            <MessageSquare className="size-4" /> 대화 목록 {threads.length > 0 && <span className="text-xs text-muted">({threads.length})</span>}
          </button>
          <button onClick={newChat} className="text-sm font-semibold text-brand-600">
            새 대화
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {loadingThread ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : (
            <>
              <Bubble role="ASSISTANT">
                안녕하세요! 소비 상담 챗봇이에요 💬 이번 달 지출 현황, 지난달과 비교, 구독·절약 방법, 월급이나 자산 대비 소비, 사고 싶은 물건이 괜찮은지까지 편하게 물어보세요. 월급·자산은 설정의 자산·소득 카드에 등록해 두면 자동으로 반영하고, 대화로 알려주셔도 돼요.
              </Bubble>
              {messages.length === 0 && (
                <div className="flex flex-wrap gap-2 pl-10">
                  {EXAMPLES.map((ex) => (
                    <button key={ex} onClick={() => send(ex)} disabled={sending || aiOff} className="rounded-xl border border-line bg-gray-50 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                      {ex}
                    </button>
                  ))}
                </div>
              )}
              {messages.map((m) => (
                <div key={m.id} className="space-y-3">
                  <Bubble role={m.role}>{m.content}</Bubble>
                  {m.role === "ASSISTANT" && traces[m.id] && (
                    <p className="pl-10 text-[11px] text-gray-400" title="이번 답변을 만들 때 LangGraph 가 거친 단계">
                      처리 과정: {traces[m.id].map(stepLabel).join(" → ")}
                    </p>
                  )}
                  {m.purchase && (
                    <div className="pl-0 sm:pl-10">
                      <PurchaseResult p={m.purchase} onStatus={setStatus} />
                    </div>
                  )}
                </div>
              ))}
              {sending && (
                <Bubble role="ASSISTANT">
                  <span className="inline-flex items-center gap-1 text-muted" aria-label="답변을 만드는 중">
                    <span className="size-1.5 animate-bounce rounded-full bg-gray-400" />
                    <span className="size-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:150ms]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:300ms]" />
                  </span>
                </Bubble>
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="px-4 pb-2">
            <ErrorState message={error} />
          </div>
        )}
        {aiOff && <p className="mx-4 mb-2 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">AI 키(ANTHROPIC_API_KEY)가 설정되지 않아 챗봇을 사용할 수 없습니다.</p>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="border-t border-line p-3"
        >
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // 한글 입력 중(조합 중) Enter 로 전송되지 않게 isComposing 확인
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              maxLength={MAX_PURCHASE_INPUT}
              placeholder="소비에 대해 무엇이든 물어보세요 (Enter 전송, Shift+Enter 줄바꿈)"
              aria-label="메시지 입력"
              disabled={aiOff}
              className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-line px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50"
            />
            <Button type="submit" disabled={!input.trim() || sending || aiOff} className="h-10 shrink-0" aria-label="보내기">
              <Send className="size-4" />
            </Button>
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted">
            <ShieldCheck className="size-3" /> 대화 내용과 소비 요약(합계·예산 등)만 AI에 전달됩니다. 등록한 자산은 이름 없이 종류별 합계만 전달돼요 · {input.length}/{MAX_PURCHASE_INPUT}
          </p>
        </form>
      </section>
    </div>
  );
}

function Bubble({ role, children }: { role: "USER" | "ASSISTANT"; children: React.ReactNode }) {
  const mine = role === "USER";
  return (
    <div className={cn("flex items-start gap-2", mine && "flex-row-reverse")}>
      {!mine && (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
          <Bot className="size-4" />
        </span>
      )}
      <div className={cn("max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed", mine ? "rounded-tr-md bg-brand-600 text-white" : "rounded-tl-md bg-gray-100 text-gray-800")}>{children}</div>
    </div>
  );
}
