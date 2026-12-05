import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError } from "@/lib/api";
import { aiAnalysisSchema, type AiAnalysis } from "@/lib/ai/schema";
import { SYSTEM_PROMPT, buildAnalysisInput } from "@/lib/ai/prompts";
import type { MonthAnalysis } from "@/lib/server/data";

export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

let client: Anthropic | null = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ApiError(503, "AI 분석이 설정되지 않았습니다. 서버의 ANTHROPIC_API_KEY 환경 변수를 확인해주세요.");
  }
  client ??= new Anthropic({ timeout: 120_000, maxRetries: 2 });
  return client;
}

/**
 * 월간 집계 데이터를 Claude 에 보내 소비 분석을 받는다.
 * 원본 거래 전체가 아니라 집계값과 상위 항목만 전송한다(개인정보·토큰 최소화).
 */
export async function analyzeSpending(analysis: MonthAnalysis): Promise<AiAnalysis> {
  const anthropic = getClient();
  const input = buildAnalysisInput(analysis);
  try {
    const response = await anthropic.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      // 안전 분류기가 요청을 거절하면 서버에서 대체 모델로 자동 재시도
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(aiAnalysisSchema) },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `다음은 사용자의 소비 데이터 집계입니다. 분석 결과를 JSON 으로 작성해주세요.\n\n<data>\n${JSON.stringify(input)}\n</data>`,
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      throw new ApiError(502, "AI 가 이 요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.");
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      throw new ApiError(502, "AI 응답을 해석하지 못했습니다. 다시 시도해주세요.");
    }
    return response.parsed_output;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Anthropic.AuthenticationError) {
      throw new ApiError(503, "AI API 키가 올바르지 않습니다. 관리자에게 문의해주세요.");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new ApiError(429, "AI 요청이 많아 잠시 후 다시 시도해주세요.");
    }
    if (err instanceof Anthropic.APIConnectionTimeoutError) {
      throw new ApiError(504, "AI 응답 시간이 초과되었습니다. 다시 시도해주세요.");
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new ApiError(503, "AI 서버에 연결할 수 없습니다.");
    }
    if (err instanceof Anthropic.APIError) {
      console.error("[ai] api error", err.status, err.message);
      throw new ApiError(502, "AI 분석 중 오류가 발생했습니다.");
    }
    throw err;
  }
}
