# LangChain · LangGraph 학습 가이드 — 소비 상담 챗봇 따라 읽기

Saveon 의 **소비 상담 챗봇**(`/consult`)은 LangChain 과 LangGraph 로 만들었습니다. 지출 현황·지난달 비교·구독 정리·월급/자산 대비 소비 같은 **일반 소비 상담**과, 사고 싶은 물건이 괜찮은지 따지는 **구매 타당성 분석**을 한 챗봇이 함께 합니다. 이 문서는 "코드의 어느 부분이 어떤 개념인지"를 짚어서, 코드를 읽으며 배울 수 있게 정리한 안내서입니다.

> 먼저 `npm run graph` 로 그래프 구조도를 출력해 보고, 아래 순서대로 파일을 열어 보세요.

---

## 1. 한눈에 보기

사용자가 메시지를 보내면 그래프가 한 번 실행됩니다. 그래프는 **상태(State)** 를 들고 **노드(Node)** 들을 지나며, **조건부 분기(Conditional Edge)** 로 갈 길을 고릅니다.

```mermaid
graph TD;
	__start__([start])
	classify(classify)
	ask(ask)
	offtopic(offtopic)
	followup(followup)
	load_context(load_context)
	compute_metrics(compute_metrics)
	answer(answer)
	analyze(analyze)
	save(save)
	fail(fail)
	__end__([end])
	__start__ --> classify;
	classify -.-> offtopic;
	classify -.-> followup;
	classify -.-> ask;
	classify -.-> load_context;
	load_context -.-> compute_metrics;
	load_context -.-> analyze;
	compute_metrics --> answer;
	analyze -.-> save;
	analyze -.-> fail;
	analyze -.-> analyze;
	ask --> __end__;
	offtopic --> __end__;
	followup --> __end__;
	answer --> __end__;
	save --> __end__;
	fail --> __end__;
```

(실선 `-->` 은 무조건 이동, 점선 `-.->` 은 조건에 따라 이동)

`classify` 가 마지막 말을 네 가지 의도 중 하나로 분류하고, 그에 따라 길이 갈립니다.

| 의도 | 예시 | 지나가는 길 |
| --- | --- | --- |
| `spending` (소비·자산 상담) | "이번 달 지난달보다 얼마나 더 썼어?", "월급 300만원인데 지출 괜찮아?", "자산 2천만원이면 몇 달 버텨?" | `load_context → compute_metrics → answer` |
| `new_purchase` (구매 문의) | "에어팟 29만원 사도 될까?" | 정보가 부족하면 `ask`, 충분하면 `load_context → analyze → save` (분석 카드 생성) |
| `followup` (분석 카드 질문) | "왜 보류야?" | `followup` |
| `offtopic` (무관한 말) | "오늘 날씨 어때?" | `offtopic` |

| 노드 | 하는 일 | LLM 호출 |
| --- | --- | --- |
| `classify` | 마지막 말의 **의도 분류** + 대화에서 **상품명·가격·월급·자산 추출** | 1회 |
| `ask` | 구매 문의인데 상품명·가격이 비었으면 **되묻고** 이번 턴 종료 | 0회 (classify 가 만든 질문 사용) |
| `offtopic` | 소비 상담과 무관하면 안내문으로 종료 | 0회 |
| `followup` | 직전 분석 카드를 근거로 "왜 보류야?" 같은 질문에 답변 | 1회 |
| `load_context` | 이번 달 지출·비교·예산·구독·구매 예정 목록 **DB 조회** | 0회 |
| `compute_metrics` | 월평균 지출, 소득 대비 지출 비율, **자산으로 버틸 개월 수**를 **코드로 계산** | 0회 |
| `answer` | 소비 데이터 + 계산된 지표를 근거로 **소비 상담 답변** 생성 | 1회 |
| `analyze` | 구조화된 **구매 타당성 분석** 생성. 형식이 틀리면 **재시도(루프)** | 1회 (실패 시 최대 2회) |
| `save` | 분석을 DB 에 저장하고 답변 문장 생성 | 0회 |
| `fail` | 재시도 끝에도 실패하면 사과하고 종료 | 0회 |

턴마다 LLM 호출 횟수: 되묻기 1회 · 주제 이탈 1회 · 소비 상담 2회 · 구매 분석 2회 · 분석 카드 후속 질문 2회. **LLM 이 필요 없는 노드는 LLM 을 부르지 않게** 만들어 비용과 응답 시간을 줄였습니다.

---

## 2. 파일 지도 (이 순서로 읽기를 추천)

| 순서 | 파일 | 무엇이 들어 있나 |
| --- | --- | --- |
| 1 | `src/lib/ai/chat/types.ts` | Zod 스키마(LLM 이 내야 할 JSON 모양), `ChatLLM` 인터페이스 |
| 1' | `src/lib/ai/finance.ts` | 소비 상담 프롬프트, 소비 데이터 요약, **지표 계산(`computeMetrics`)**, 저장된 자산 요약(`buildSavedProfile`) |
| 1'' | `src/app/api/assets/*`, `src/app/api/profile`, `src/components/assets-card.tsx` | 자산·소득 저장 API(권한·검증)와 설정 화면 카드 |
| 2 | `src/lib/ai/chat/llm.ts` | **LangChain**: 모델·프롬프트·파서를 이어 붙인 체인 |
| 3 | `src/lib/ai/chat/graph.ts` | **LangGraph**: 상태·노드·엣지·분기·루프 |
| 4 | `src/lib/ai/chat/run.ts` | 한 턴 실행: DB 에서 대화 읽기 → 그래프 실행 → 저장 |
| 5 | `src/app/api/chat/*` | HTTP API (권한·한도 검사) |
| 6 | `src/components/consult-chat.tsx`, `src/app/(app)/consult/page.tsx` | 채팅 화면 |
| 7 | `tests/unit/chat-graph.test.ts` | **가짜 LLM 으로 그래프 흐름만 검증** — 고쳐 보며 실험할 때의 안전망 |

---

## 3. LangChain 개념 ↔ 코드 (`llm.ts`)

| 개념 | 한 줄 설명 | 코드 |
| --- | --- | --- |
| `ChatAnthropic` | Claude 를 LangChain 의 "채팅 모델" 규격으로 감싼 것 | `getChatModel()` |
| `ChatPromptTemplate` | `{변수}` 가 들어가는 프롬프트 틀 | `promptTemplate` |
| `MessagesPlaceholder` | 대화 기록(메시지 배열)을 프롬프트 중간에 끼우는 자리 | `promptTemplate` 의 `history` |
| LCEL `.pipe()` | 프롬프트 → 모델 → 파서를 파이프로 이은 "체인" | `promptTemplate.pipe(model).pipe(parser)` |
| `JsonOutputParser` | LLM 텍스트에서 JSON 을 꺼내 객체로 | `invokeJson()` |
| Zod 검증 | 꺼낸 JSON 이 약속한 모양인지 확인 | `schema.safeParse(raw)` |

**흐름:** `프롬프트 틀 + 변수` → `모델 호출` → `텍스트` → `JsonOutputParser` → `객체` → `Zod 검증`

### 왜 `withStructuredOutput()` 이 아니라 `JsonOutputParser` 인가?
- LangChain 의 `withStructuredOutput()` 은 보통 "이 도구를 반드시 호출하라"(forced tool use)는 방식으로 동작합니다. 그런데 이 프로젝트가 쓰는 Claude Sonnet 5.5 는 **강제 도구 호출을 거절(400)** 합니다.
- 그래서 "JSON 으로만 답하라" + JSON Schema 를 프롬프트에 넣고 `JsonOutputParser` 로 파싱한 뒤 **Zod 로 한 번 더 검증**합니다. 어느 모델에서도 통하는 방식이라 개념을 배우기에도 좋습니다.

### 단계마다 다른 모델 설정
`getChatModel({ maxTokens, effort })` — 가벼운 단계(이해·후속 질문)는 `effort: "low"` 와 작은 토큰, 무거운 단계(분석)는 `"medium"` 과 큰 토큰. **작업 난이도에 맞춰 비용·속도를 조절**하는 연습입니다.

---

## 4. LangGraph 개념 ↔ 코드 (`graph.ts`)

| 개념 | 한 줄 설명 | 코드 |
| --- | --- | --- |
| **State** | 그래프 전체가 공유하는 작업 메모장 | `ChatGraphState = Annotation.Root({...})` |
| **Reducer** | 같은 칸에 값이 또 들어올 때 합치는 규칙 | `lastValue()`(덮어쓰기), `messages`(`messagesStateReducer`), `trace`(이어 붙이기) |
| **Node** | 상태를 받아 **바꿀 부분만** 돌려주는 함수 | `.addNode("classify", async (state) => ({...}))` |
| **Edge** | 노드 → 노드 연결 | `.addEdge("load_context", "analyze")` |
| **START / END** | 시작과 끝 | `.addEdge(START, "classify")`, `.addEdge("ask", END)` |
| **Conditional Edge** | 상태를 보고 다음 노드를 고르는 분기 | `.addConditionalEdges("classify", routeAfterClassify, [...])` |
| **Cycle(루프)** | 앞 노드로 되돌아가는 연결 → 재시도 | `analyze` → (실패 시) `analyze` |
| `compile()` | 그래프를 실행 가능한 형태로 완성 | `.compile()` 뒤 `graph.invoke(입력)` |

### 노드는 "바꿀 부분만" 돌려준다
```ts
.addNode("ask", async (state) => {
  return { reply: "가격은 얼마인가요?", trace: ["ask"] };   // 상태 전체가 아니라 바꾸는 칸만
})
```
LangGraph 가 돌려받은 값을 **Reducer 규칙으로** 상태에 합칩니다. `trace` 는 이어 붙이기 규칙이라 지나간 노드 이름이 차곡차곡 쌓입니다. (화면의 "처리 과정: 의도 파악 → 소비 데이터 조회 → …" 가 이 값입니다)

### 분기는 "순수 함수"
```ts
export function routeAfterAnalyze(state) {
  if (state.analysis) return "save";                                   // 성공 → 저장
  return state.attempts < MAX_ANALYZE_ATTEMPTS ? "analyze" : "fail";   // 실패 → 재시도 or 포기
}
```
분기 함수는 상태만 보고 노드 이름을 돌려줍니다. DB 도 LLM 도 쓰지 않아서 테스트하기 쉽습니다.

### 의존성 주입 (테스트하기 좋은 구조)
`buildChatGraph(deps)` 는 LLM·DB 를 `deps` 로 **받습니다**. 실제 앱은 진짜 Claude 와 DB 를 넣고, 테스트는 가짜를 넣습니다 → **API 비용 없이** 분기와 루프가 맞게 도는지 검증됩니다.

---

### 코드가 계산하고, LLM 은 설명한다 (`compute_metrics` 노드)
"자산 2천만원이면 몇 달 버텨?" 같은 질문의 핵심은 **숫자 계산**입니다. LLM 은 암산을 틀릴 수 있어서, 이 앱은 계산을 LLM 에게 맡기지 않습니다.

```ts
// finance.ts — 순수 함수라서 테스트가 쉽다
computeMetrics(월간 분석, { monthlyIncome: 3_000_000, assets: 20_000_000 })
// → { averageMonthlySpending: 1_250_000, assetsCoverMonths: 16, spendingToIncomePercent: 33.3, ... }
```
- `compute_metrics` 노드가 계산 → 결과를 상태(`metrics`)에 저장 → `answer` 노드가 프롬프트의 `<metrics>` 로 받아 **그대로 인용**합니다.
- 계산에 필요한 정보(월급·자산)가 없으면 값이 `null` 이고, 프롬프트가 "null 이면 사용자에게 물어보라"고 지시합니다.
- 월평균에서 **진행 중인 달은 제외**합니다(5일만 지난 달을 한 달로 치면 평균이 왜곡되므로).
- 월 소득·자산은 **두 곳**에서 옵니다: ① 사용자가 대화에서 말한 값(`slots`) ② 설정 > 자산·소득에 **저장해 둔 값**(`profile`). 둘 다 있으면 **대화에서 말한 값이 우선**이고, `metrics.incomeSource`/`assetsSource` 가 어느 쪽을 썼는지 알려 줍니다(답변이 "등록해 두신 자산 기준"이라고 밝히는 근거).
- 저장된 자산은 종류별로 합쳐 **비상금 개월 수**(현금·예적금 ÷ 월평균 지출)도 계산합니다. 투자·부동산은 바로 쓸 수 없어 제외합니다.
- **개인정보 최소화**: AI 에는 자산 *이름·메모*를 보내지 않고 월 소득과 종류별 합계(`SavedProfile`)만 보냅니다. 이 원칙은 코드 구조(이름을 아예 불러오지 않음)와 권한 테스트로 지킵니다.
- 투자 조언(주식·코인 추천 등)은 하지 않습니다. 그런 질문도 `spending` 으로 분류해, 답변 단계가 "투자 조언은 드릴 수 없고, 소비 관점에서만 안내한다"로 답합니다.

## 5. 한 턴이 처리되는 과정 (실제 예시)

**① 가격이 빠진 질문**
```
사용자: 에어팟 프로 2세대 사도 될까?
trace : classify → ask
챗봇  : 에어팟 프로 2세대는 얼마에 사실 예정이세요?
```
- `classify` 가 상품명은 뽑았지만 가격이 `null` → `routeAfterClassify` 가 `ask` 로 보냄. 분석은 하지 않고 이번 턴 종료.

**② 가격을 알려주면** — 이전 대화가 함께 입력되므로 상품명을 기억합니다
```
사용자: 29만원이야. 지금 쓰는 건 3년 됐고 배터리가 빨리 닳아
trace : classify → load_context → analyze#1 → save
챗봇  : 에어팟 프로 2세대 (290,000원) 분석을 마쳤어요. 판단: ... (+ 분석 카드)
```

**③ 분석 후 질문**
```
사용자: 왜 그렇게 판단했어?
trace : classify → followup
```
- 새 분석을 만들지 않고, 직전 분석 결과를 근거로 설명만 합니다.

**④ 상관없는 말**
```
사용자: 오늘 날씨 어때?
trace : classify → offtopic    (LLM 은 classify 1번만)
```

**⑤ 소비·자산 상담** — 상품명이나 가격이 없어도 되묻지 않습니다
```
사용자: 월급 300만원이고 자산은 예금 2천만원이야. 내 소비 괜찮은 편이야?
trace : classify → load_context → compute_metrics → answer
챗봇  : 네, 전반적으로 괜찮은 편이에요. 월급 대비 월말 예상 지출은 42.5%, 예금 2천만원은 생활비 약 11.8개월치예요 ...
```
- 이어서 "그럼 자산으로 몇 달 버틸 수 있어?" 라고 물으면, 앞서 말한 월급·자산을 대화 기록에서 다시 읽어 갑니다(슬롯은 매 턴 대화 전체에서 추출).

---

## 6. 직접 해보기 (실험 과제)

고친 뒤에는 `npm run graph`(구조 확인)와 `npm test`(흐름 검증)를 돌려 보세요. `tests/unit/chat-graph.test.ts` 가 안전망입니다.

1. **루프 횟수 바꾸기** — `MAX_ANALYZE_ATTEMPTS` 를 3 으로. 테스트가 어떻게 실패하는지, 왜 그런지 읽어 보기.
2. **가격 보정 규칙 바꾸기** — `classify` 노드의 `extractKrwPrice` 보정을 끄면 어떤 테스트가 깨질까?
3. **새 노드 추가: "예산 경고"** — 분석 결과의 예산 부담이 "부담 큼"이면 `save` 뒤에 경고 문장을 덧붙이는 노드를 추가하고, 조건부 엣지로 연결해 보기.
4. **되묻기 정보 늘리기** — "사려는 이유"도 비어 있으면 되묻도록 `missingSlots` 를 확장하기. (너무 많이 물으면 불편한지도 생각해 보기)
5. **프롬프트 실험** — `CLASSIFY_SYSTEM` 의 intent 기준을 바꿔 보고, 어떤 말이 어떻게 분류되는지 확인하기. (실제 호출은 비용이 드니 소량으로)
6. **지표 추가하기** — `computeMetrics` 에 "저축 목표(예: 1년 1천만원) 달성까지 걸리는 개월 수"를 추가하고 `tests/unit/finance.test.ts` 에 테스트를 먼저 써 보기.
7. **의도 추가하기** — `INTENTS` 에 새 의도(예: `compare_months`)를 넣고 `routeAfterClassify` 와 새 노드를 연결해 보기. 노드 이름이 상태 항목 이름과 같으면 오류가 난다는 점도 직접 확인해 보세요(실제로 `metrics` → `compute_metrics` 로 바꾼 이유).
8. **부채(대출) 추가하기** — `Asset` 과 별도로 대출을 저장하고 `computeMetrics` 에 순자산(자산 − 부채) 지표를 넣어 보기. 어떤 테스트를 먼저 써야 할까요?
9. **더 나아가기** — 가격 시세를 검색하는 도구(Tool) 노드 추가, 스트리밍 응답, LangGraph 체크포인터로 대화 상태 저장(아래 참고).

---

## 7. 설계 결정과 이유

| 결정 | 이유 |
| --- | --- |
| 대화를 LangGraph **체크포인터 대신 우리 DB(Prisma)** 에 저장 | 대화방 소유자 검사 같은 권한 규칙을 기존 DB 규칙 그대로 적용하기 쉽고, 서버리스+무료 DB 에서 연결·테이블을 늘리지 않으려고. 그래프 코드는 "메시지 배열이 입력"이라 어느 방식이든 같음 → 나중에 체크포인터로 바꿔 보는 것도 좋은 학습 과제 |
| 의도 분류 + 정보 추출 + 되물을 질문을 **한 번의 호출**로 | 호출 수가 줄어 응답이 빠르고 저렴. 단, 한 번에 많은 걸 시키므로 스키마와 프롬프트를 명확히 써야 함 |
| 분기(`ask` 여부)는 **LLM 이 아니라 코드**가 결정 | "상품명·가격이 비었는가"는 규칙으로 정확히 판단 가능. LLM 이 "충분하다"고 착각해도 코드가 막음 |
| 답변 문장(`save`)은 **템플릿** | 말투가 일정하고 LLM 호출이 줄어듦. 자세한 내용은 카드가 보여 줌 |
| 구매 상담 챗봇을 **소비 전반 상담**으로 확장하면서 별도 챗봇이 아니라 **같은 그래프에 경로를 추가** | 대화 기록·슬롯 추출·데이터 조회를 공유하고, 한 대화 안에서 "소비 질문 → 구매 고민"이 자연스럽게 이어지게 하려고 |
| 자산 대비 비교는 **코드로 계산**(`compute_metrics`) | LLM 암산 오류 방지, 같은 입력이면 항상 같은 결과(테스트 가능) |
| 자산·소득은 **설정에 저장**하고, 대화에서 말한 값이 있으면 **그것을 우선** | 매번 말하지 않아도 되는 편의 + 대화 속 가정("자산이 5천만원이라면?")을 그대로 계산할 수 있게. 저장 정보는 사용자별로 격리하고 AI 에는 이름 없이 합계만 전달 |
| 형식 오류만 재시도, 인증·네트워크 오류는 즉시 중단 | 재시도해도 소용없는 오류로 시간·비용을 쓰지 않으려고 |
| 연타 3초·하루 60개·대화방 60개 제한 | 공개 사이트에서 API 비용이 폭주하지 않게 |

---

## 8. 더 공부하려면
- LangChain·LangGraph 공식 문서: `docs.langchain.com` (JavaScript/TypeScript 섹션)
- 이 저장소에서 같은 기능의 **이전 방식**(Anthropic SDK 직접 호출)과 비교해 보면 LangChain/LangGraph 가 무엇을 대신해 주는지 보입니다 — `git log` 에서 "구매 타당성 AI 분석 기능 추가" 커밋.
