# Saveon (세이브온)

> 당신의 소비를 똑똑하게.

![Saveon 대시보드](docs/images/03-dashboard.png)

**운영 사이트: <https://saveon-omega.vercel.app>** · 📚 [문서 모음](docs/README.md) — [앱 가이드(스크린샷)](docs/app-guide.md) · [구조 문서](docs/architecture.md) · [LangChain·LangGraph 학습 가이드](docs/langchain-langgraph-guide.md)

AI(Claude)가 소비 내역과 정기 결제를 분석해 불필요한 지출을 찾고 절약 방법을 추천하는 개인 금융 관리 웹 서비스입니다.

## 주요 기능

- **대시보드**: 이번 달 총지출, 전월(같은 기간) 대비, 고정비/변동비, 카테고리 차트, 일별 누적, 6개월 추이, 예상 절약 가능 금액
- **소비 내역**: 등록·수정·삭제, 날짜/카테고리/구분/검색 필터, CSV 업로드(컬럼 자동 매핑, UTF-8/EUC-KR, 자동 분류, 중복 건너뛰기)
- **정기 결제**: 구독·고정비 등록, 다음 결제일 자동 갱신, 결제일이 지나면 소비 내역에 자동 기록, 중복 구독·같은 분야 동시 구독·장기 미사용 탐지
- **AI 분석**: Claude(`claude-sonnet-5-5`)가 월간 집계를 분석해 패턴, 과다 지출, 해지 추천, 실천 절약법을 제안(구조화 JSON 출력)
- **소비 상담 챗봇**(`/consult`): 이번 달 지출·지난달 비교·구독 정리·월급/자산 대비 소비 같은 소비 전반을 대화로 상담하고(자산 대비 개월 수·비상금 개월 수 등은 코드로 계산), 사고 싶은 물건은 정보가 부족하면 되묻고 구매 타당성을 분석·저장합니다. 구매 예정 목록 관리 포함
- **자산·소득 등록**(설정): 월 소득과 자산(현금·예적금·투자·부동산·기타)을 등록해 두면 챗봇이 자동으로 반영합니다. AI에는 자산 이름 없이 **종류별 합계**만 전달되며, 대화에서 직접 말한 값이 우선합니다 ([LangChain·LangGraph 학습 가이드](docs/langchain-langgraph-guide.md))
- **목표·리포트**: 월 예산 목표, 달성률, 월말 예상, 카테고리 전월 비교, 월별 달성 기록
- **샘플 데이터**: `isSample=true`로 저장해 실제 데이터와 구분, 화면에 '샘플' 표시, 한 번에 삭제

## 기술 스택

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Recharts · Prisma 7 + PostgreSQL · Auth.js v5 (이메일/비밀번호) · Zod · Anthropic SDK · LangChain · LangGraph

## 로컬 실행

필요 조건: Node.js 20 이상

```bash
npm install
cp .env.example .env          # 값 채우기 (아래 참고)
npm run db:dev                # 로컬 Postgres 실행 (prisma dev). 출력된 URL을 .env 의 DATABASE_URL 로
npx prisma migrate dev        # 테이블 생성
npm run dev                   # http://localhost:3000
```

> `prisma dev` 기본 URL은 `template1` DB를 가리킵니다. 마이그레이션 충돌을 막으려면 `saveon` 같은 별도 DB를 만들어 사용하세요. Neon 등 외부 Postgres URL을 써도 됩니다.

### 테스트 계정 (로컬 전용)

로그인해서 바로 써볼 수 있는 계정과 샘플 데이터를 만듭니다.

```bash
npm run db:seed
```

| 항목 | 값 |
| --- | --- |
| 이메일 | `test@naver.com` |
| 비밀번호 | `Test1234!` (로컬 테스트 전용 값) |
| 로그인 | http://localhost:3000/login |

- 소비 내역 6개월치(343건)·정기 결제 8개·이번 달 예산 150만원이 들어가며, 모두 **'샘플'** 로 표시됩니다(설정에서 한 번에 삭제 가능).
- 월 소득 300만원과 자산 3개(입출금 150만원·적금 800만원·주식 400만원)도 들어가 소비 상담 챗봇의 자산 대비 비교를 바로 시험할 수 있습니다(설정 > 자산·소득, 이름에 `[샘플]` 표시).
- 여러 번 실행해도 안전합니다. 계정은 유지되고 비밀번호와 샘플 데이터만 처음 상태로 되돌아갑니다.
- **운영 DB 보호**: `DATABASE_URL`이 `localhost`가 아니면 기본적으로 실행을 거부합니다. 운영(Vercel/Neon)에도 테스트 계정이 필요하다면 아래 "운영 사이트에 테스트 계정 만들기"를 따르세요.

#### 운영 사이트(Vercel)에 테스트 계정 만들기

운영 DB는 로컬 DB와 별개라서 위 계정이 운영 사이트에는 없습니다. 같은 계정을 운영 DB에 만들려면 **직접 정한 비밀번호**로 PowerShell에서 실행하세요(공개된 `Test1234!`는 거부됩니다).

```powershell
$env:DATABASE_URL = "<Neon 연결 문자열 (Pooled)>"   # Neon 콘솔 > Connect 에서 복사. 비밀번호가 들어 있으니 어디에도 공유하지 마세요
$env:ALLOW_REMOTE_SEED = "1"
$env:TEST_PASSWORD = "<직접 정한 비밀번호>"          # 8자 이상, 영문+숫자
npm run db:seed
Remove-Item Env:DATABASE_URL, Env:ALLOW_REMOTE_SEED, Env:TEST_PASSWORD   # 끝나면 반드시 지우기(이후 로컬 작업이 운영 DB로 가지 않게)
```

- 이메일은 `test@naver.com`, 비밀번호는 방금 정한 값입니다. 샘플 데이터·소득·자산이 함께 들어갑니다.
- 운영 사이트에 샘플 데이터가 들어가므로, 쓰고 난 뒤 설정에서 **샘플 삭제**를 누르거나 계정을 탈퇴(설정 > 회원 탈퇴)하세요.
- 공개 사이트에는 AI 키가 연결돼 있으면 누구나 계정을 만들어 쓸 수 있으니, 이 계정을 오래 두지 마세요.
- AI 분석·구매 분석을 써보려면 `.env`에 `ANTHROPIC_API_KEY`가 필요합니다.

### 환경 변수 (`.env`)

| 이름 | 설명 |
| --- | --- |
| `DATABASE_URL` | Postgres 연결 문자열 |
| `AUTH_SECRET` | 세션 암호화 키 (`npx auth secret` 또는 32바이트 이상 임의 문자열) |
| `ANTHROPIC_API_KEY` | Claude API 키. 없으면 AI 분석만 비활성화되고 나머지는 동작 |
| `ANTHROPIC_MODEL` | 기본값 `claude-sonnet-5-5` |

`.env*` 파일은 git에 올라가지 않습니다(`.env.example` 제외).

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 프로덕션 빌드 |
| `npm run typecheck` / `npm run lint` | 타입 검사 / 린트 |
| `npm run db:migrate` | 마이그레이션 생성·적용 (개발) |
| `npm run db:deploy` | 마이그레이션 적용 (운영) |
| `npm run db:studio` | DB 브라우저 |
| `npm run graph` | 챗봇 LangGraph 구조를 Mermaid 다이어그램으로 출력 |

## 테스트

```bash
npm run check   # 타입 검사 + 코드 점검 + 테스트를 한 번에 실행하고 결과를 요약
npm test        # 테스트만 실행
```

- `tests/unit/` — 날짜·구독 탐지·CSV·집계·검증·구매 분석·소비 지표 계산·오류 처리 단위 테스트 (DB 불필요)
- `tests/unit/chat-graph.test.ts` — 챗봇 그래프의 분기·재시도 루프를 **가짜 LLM** 으로 검증 (API 비용 없음)
- `tests/integration/authorization.test.ts` — **권한 검사**. 실제 라우트 핸들러와 로컬 DB로 "사용자 B가 사용자 A의 데이터를 읽거나 수정·삭제할 수 없는지", 미인증 요청이 모두 401인지, 구매 분석의 연타·일일 한도가 지켜지는지 확인합니다. Claude 호출은 모의(mock) 처리하므로 API 비용이 들지 않습니다.
  - **안전장치**: `DATABASE_URL`이 `localhost`가 아니면(운영·Neon DB 등) 이 테스트를 자동으로 건너뜁니다. DB가 없거나 마이그레이션이 적용되지 않은 경우에도 건너뜁니다.
  - 테스트가 만든 사용자(`authz-test-*`)는 종료 시 삭제됩니다.
  - 실행 전 로컬 DB가 떠 있어야 합니다 (`npm run db:dev`, `npx prisma migrate deploy`).

## 배포 (Vercel + Neon)

1. Neon에서 프로젝트를 만들고 연결 문자열을 복사합니다.
2. GitHub 저장소에 push합니다.
3. Vercel에서 저장소를 Import하고 환경 변수 `DATABASE_URL`, `AUTH_SECRET`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`을 설정합니다.
4. Build Command를 `npm run vercel-build`로 지정합니다(마이그레이션 적용 후 빌드).

## 보안

- 모든 API는 로그인한 사용자의 `userId` 조건으로만 조회하며, 다른 사용자의 데이터를 수정·삭제하려 하면 404를 반환합니다.
- 비밀번호는 bcrypt로 해시하고, 입력값은 Zod로 검증합니다.
- Claude에는 거래 원본이 아니라 카테고리별 합계 등 집계 정보만 전송합니다.
- DB 연결 실패는 503, 검증 실패는 400, 기타 오류는 500 응답과 함께 사용자용 메시지를 반환합니다.

## 폴더 구조

```
prisma/              스키마, 마이그레이션
src/app/(auth)       로그인·회원가입
src/app/(app)        대시보드·소비 내역·정기 결제·AI 분석·목표·설정
src/app/api          백엔드 API
src/lib              집계(analytics), 구독 탐지(subscriptions), CSV, 검증, AI(ai/)
src/lib/server       DB 접근 계층
src/components       UI 컴포넌트, 차트
```
