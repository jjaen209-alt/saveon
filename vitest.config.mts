import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": p("./src"),
      // server-only 는 서버 컴포넌트 밖에서 import 하면 에러를 던지므로 테스트에서는 빈 모듈로 대체
      "server-only": p("./tests/helpers/empty.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
    restoreMocks: true,
    // DB 를 쓰는 통합 테스트가 같은 DB 를 공유하므로 파일 단위 병렬 실행을 피한다
    fileParallelism: false,
  },
});
