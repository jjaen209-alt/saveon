# Saveon 문서

| 문서 | 내용 | 이런 때 보세요 |
| --- | --- | --- |
| [앱 가이드](app-guide.md) | **화면 스크린샷**과 함께 보는 기능별 사용법 | 서비스가 무엇을 하는지, 어떻게 쓰는지 알고 싶을 때 |
| [구조 문서](architecture.md) | 구성도, 기술 스택, 데이터 모델, API, 보안, 배포 | 코드를 이해하거나 이어서 개발할 때 |
| [LangChain · LangGraph 학습 가이드](langchain-langgraph-guide.md) | 소비 상담 챗봇을 따라 읽으며 배우는 개념 설명과 실험 과제 | 챗봇 내부 구현을 공부할 때 |

## 빠른 링크

- 운영 사이트: <https://saveon-omega.vercel.app>
- 설치·실행·테스트·배포 방법: 저장소 루트의 [README](../README.md)
- 스크린샷 원본: [`images/`](images/) (17장, 로컬 테스트 계정·샘플 데이터 기준)

## 스크린샷 목록

| 파일 | 화면 |
| --- | --- |
| `01-landing.png` | 랜딩 페이지 |
| `02-signup.png` · `02-login.png` | 회원가입 · 로그인 |
| `03-dashboard.png` · `04-dashboard-charts.png` | 대시보드 (요약 카드 · 차트) |
| `05-transactions.png` · `06-csv-import.png` | 소비 내역 · CSV 가져오기 |
| `07-subscriptions.png` | 정기 결제 |
| `08-ai-insights.png` | AI 소비 분석 |
| `09-consult-empty.png` · `09-consult-chat.png` | 소비 상담 챗봇 (시작 · 대화) |
| `10-consult-purchase-card.png` · `11-consult-wishlist.png` | 구매 분석 카드 · 구매 예정 목록 |
| `12-goals.png` | 목표·리포트 |
| `13-settings-assets.png` | 설정 — 자산·소득 |
| `14-mobile-dashboard.png` · `15-mobile-consult.png` | 모바일 화면 |

> 화면을 바꾼 뒤 스크린샷을 새로 찍을 때는 로컬에서 `npm run db:seed` 로 테스트 계정을 초기 상태로 만든 뒤, 개발 서버의 'N' 표시(개발 모드 아이콘)가 찍히지 않게 숨기고 촬영하세요.
