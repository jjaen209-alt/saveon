// 로컬 .env 의 값을 테스트 프로세스에 로드 (이미 설정된 환경 변수는 덮어쓰지 않는다)
import "dotenv/config";

// DATABASE_URL 이 없어도 DB 클라이언트 모듈을 불러올 수는 있도록 자리표시 값을 넣는다.
// (실제 DB 를 쓰는 통합 테스트는 checkTestDb() 가 이 값을 감지해 건너뛴다)
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = "postgresql://placeholder:placeholder@127.0.0.1:1/placeholder";
  process.env.TEST_DB_PLACEHOLDER = "1";
}
