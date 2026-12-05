# Saveon 구조 문서

기술 구성, 데이터 모델, API, 보안, 배포 흐름을 한곳에 정리했습니다. 화면 사용법은 [앱 가이드](app-guide.md), 챗봇 내부(LangChain·LangGraph)는 [학습 가이드](langchain-langgraph-guide.md)를 보세요.

## 1. 전체 구성

```mermaid
flowchart LR
  U[사용자 브라우저] -->|HTTPS| V[Vercel<br/>Next.js 앱 + API]
  V -->|Prisma| N[(Neon Postgres)]
  V -->|요약 정보만| A[Anthropic API<br/>Claude]
  G[GitHub 저장소] -->|push 시 자동 배포| V
```

- 화면(React)과 백엔드 API(Route Handler)가 **하나의 Next.js 앱**에 들어 있고 Vercel 에 배포됩니다.
- DB 는 Neon Postgres, 로컬 개발은 `prisma dev` 로 띄운 로컬 Postgres 를 씁니다.
- GitHub 에 push 하면 Vercel 이 빌드하며 **DB 마이그레이션도 자동 적용**합니다(`npm run vercel-build`).

## 2. 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 프레임워크 | Next.js 16 (App Router) · React 19 · TypeScript |
| 화면 | Tailwind CSS 4 · Recharts(차트) · lucide-react(아이콘) |
| DB·ORM | PostgreSQL(Neon) · Prisma 7 |
| 인증 | Auth.js v5 (이메일·비밀번호, bcrypt 해시, JWT 세션) |
| 검증 | Zod (API 입력, AI 응답 구조) |
| AI | Anthropic Claude(기본 `claude-sonnet-5-5`) · LangChain · LangGraph |
| 테스트 | Vitest (단위·통합) |
| 배포 | Vercel · GitHub |

## 3. 폴더 구조

```
prisma/              스키마, 마이그레이션, 로컬 테스트 계정 시드(seed.ts)
src/app/(auth)       로그인·회원가입
src/app/(app)        대시보드·소비 내역·정기 결제·AI 분석·소비 상담(consult)·목표·설정
src/app/api          백엔드 API (Route Handler)
src/lib              집계(analytics)·구독 탐지·CSV·검증·날짜/금액 형식
src/lib/ai           Claude 호출, 프롬프트, 소비·자산 지표 계산(finance.ts)
src/lib/ai/chat      소비 상담 챗봇: LangGraph 그래프(graph.ts), LangChain 호출(llm.ts), 실행(run.ts)
src/lib/server       DB 접근 계층, 권한 확인, 호출 제한(rate-limit.ts)
src/components       화면 컴포넌트, 차트, 채팅 UI
tests/unit           단위 테스트 (DB 불필요)
tests/integration    권한 검사·호출 제한 통합 테스트 (로컬 DB 필요)
docs                 문서와 스크린샷
```

## 4. 데이터 모델

| 모델 | 설명 |
| --- | --- |
| `User` | 계정(이메일·비밀번호 해시·이름), 월 소득 |
| `Category` | 사용자별 소비 카테고리 (기본 10개 + 직접 추가) |
| `Transaction` | 소비 내역. 고정/변동, 출처(직접·CSV·정기 결제), **샘플 여부** |
| `Subscription` | 정기 결제. 주기, 다음 결제일, 마지막 사용일, 자동 기록 여부, **샘플 여부** |
| `SavingGoal` | 월 예산 목표 (사용자·월당 1개) |
| `AiReport` | AI 소비 분석 결과 이력 |
| `Asset` | 사용자가 입력한 자산 (종류·금액) |
| `PurchaseAnalysis` | 구매 타당성 분석 결과(구매 예정 목록 겸용: 분석·구매 예정·구매함·안 삼) |
| `ChatThread` · `ChatMessage` | 소비 상담 대화방과 메시지 (답변에 분석 카드 연결 가능) |
| `RateLimit` | 가입·로그인·AI 분석 호출 제한 카운터 |

모든 사용자 데이터 테이블은 `userId` 를 가지며 사용자 삭제 시 함께 지워집니다(Cascade).

## 5. API

모든 API 는 로그인한 사용자만 호출할 수 있고(미로그인은 401), 항상 **본인 `userId` 조건으로만** 조회·수정합니다. 남의 데이터 id 는 존재하지 않는 것처럼 404 를 돌려줍니다.

| 영역 | 엔드포인트 |
| --- | --- |
| 인증·계정 | `POST /api/register` · `/api/auth/*` · `GET·DELETE /api/me` · `PUT /api/profile`(월 소득) |
| 소비 내역 | `GET·POST /api/transactions` · `PATCH·DELETE /api/transactions/[id]` · `POST /api/transactions/import`(CSV) |
| 정기 결제 | `GET·POST /api/subscriptions` · `PATCH·DELETE /api/subscriptions/[id]` |
| 대시보드·목표 | `GET /api/dashboard` · `GET·PUT·DELETE /api/goals` · `GET·POST /api/categories` |
| 샘플 데이터 | `POST·DELETE /api/sample` |
| AI 분석 | `POST /api/ai/analyze` · `GET /api/ai/reports` |
| 소비 상담 | `POST /api/chat` · `GET /api/chat/threads` · `GET·DELETE /api/chat/threads/[id]` |
| 구매 분석 기록 | `GET /api/purchases` · `PATCH·DELETE /api/purchases/[id]` |
| 자산 | `GET·POST /api/assets` · `PATCH·DELETE /api/assets/[id]` |

오류 응답은 일관된 형식(`{ error }`)이며, 입력 검증 실패 400, 권한 없음 401, 없음/남의 데이터 404, 한도 초과 429, DB 연결 실패 503 으로 구분합니다.

## 6. 소비 상담 챗봇 흐름 (요약)

```
메시지 → classify(의도 분류·정보 추출)
  ├─ 소비·자산 상담  → load_context → compute_metrics(코드로 계산) → answer
  ├─ 구매 문의       → (정보 부족 시 ask) / load_context → analyze → save(카드 저장)
  ├─ 분석 카드 질문  → followup
  └─ 그 밖           → offtopic
```

자세한 설명과 실험 과제는 [LangChain · LangGraph 학습 가이드](langchain-langgraph-guide.md) 에 있습니다. `npm run graph` 로 구조도를 출력할 수 있습니다.

## 7. 보안·개인정보

| 항목 | 내용 |
| --- | --- |
| 데이터 격리 | 모든 쿼리를 `userId` 조건으로 제한, 수정·삭제 전 소유권 확인. **권한 검사 통합 테스트**로 사용자 간 접근 차단을 검증 |
| 입력 검증 | Zod 로 모든 API 입력 검증(금액·날짜·길이 한도, 모르는 필드 무시) |
| 인증 | bcrypt 해시, JWT 세션, 화면은 proxy 에서 미로그인 접근 차단 |
| 비밀 관리 | API 키·DB 주소·세션 키는 환경 변수로만 관리(`.env` 는 git 제외) |
| AI 로 가는 정보 | 거래 원본·자산 이름이 아니라 **합계·비교 같은 요약**만 전송 |
| 비용 보호 | 소비 상담·AI 분석·가입·로그인 호출 제한 ([앱 가이드 10장](app-guide.md#10-데이터개인정보사용-한도)) |
| 테스트 데이터 구분 | 샘플은 `isSample` 로 분리 저장, 화면에 표시, 일괄 삭제 가능. 시드 스크립트는 로컬 DB 에서만 기본 동작 |

## 8. 환경 변수

| 이름 | 설명 |
| --- | --- |
| `DATABASE_URL` | Postgres 연결 문자열 |
| `DATABASE_URL_UNPOOLED` | (선택) 마이그레이션용 직접 연결. Neon 연동이 자동으로 넣어 줌 |
| `AUTH_SECRET` | 세션 암호화 키 |
| `ANTHROPIC_API_KEY` | Claude API 키. 없으면 AI 기능만 꺼지고 나머지는 동작 |
| `ANTHROPIC_MODEL` | 사용할 모델 (기본 `claude-sonnet-5-5`) |

## 9. 개발·테스트·배포

```powershell
npm install
npm run db:dev          # 로컬 Postgres 실행
npx prisma migrate deploy
npm run db:seed         # 테스트 계정 + 샘플 데이터 (로컬 전용)
npm run dev             # http://localhost:3000
npm run check           # 타입 검사 + 코드 점검 + 테스트를 한 번에
```

- **테스트**: 단위 테스트는 DB 없이 돌고, 권한 검사 통합 테스트는 **로컬 DB 에서만** 실행됩니다(원격 DB 주소면 자동으로 건너뜀). Claude 호출은 가짜(mock)로 대체되어 비용이 들지 않습니다.
- **배포**: 코드를 GitHub 에 push 하면 Vercel 이 빌드합니다. 빌드 명령은 `npm run vercel-build` (Prisma 클라이언트 생성 → 마이그레이션 적용 → `next build`). 환경 변수는 Vercel 프로젝트 설정에서 관리합니다.
- **무료 구성**: Vercel Hobby · Neon Free · GitHub 로 운영 비용이 들지 않습니다(Claude API 만 사용량만큼 별도 비용).
