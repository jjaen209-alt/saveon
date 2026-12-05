// npm run check — 타입 검사 · 코드 점검 · 테스트를 한 번에 실행하고 결과를 요약한다.
import { spawnSync } from "node:child_process";

const steps = [
  { name: "타입 검사", cmd: "npm run typecheck", detail: () => "" },
  {
    name: "코드 점검",
    cmd: "npx eslint src tests",
    detail: (out) => {
      const m = out.match(/\((\d+) errors?, (\d+) warnings?\)/);
      return m ? `오류 ${m[1]}개, 경고 ${m[2]}개` : "";
    },
  },
  {
    name: "테스트",
    cmd: "npx vitest run",
    detail: (out) => {
      const m = out.match(/Tests\s+(?:(\d+) failed \| )?(\d+) passed(?: \| (\d+) skipped)?/);
      if (!m) return "";
      return `${m[2]}건 통과${m[1] ? `, ${m[1]}건 실패` : ""}${m[3] ? `, ${m[3]}건 건너뜀(DB 없음)` : ""}`;
    },
  },
];

let failed = false;
console.log("\nSaveon 점검을 시작합니다...\n");

for (const s of steps) {
  const t0 = Date.now();
  const r = spawnSync(s.cmd, { shell: true, encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0" } });
  // 도구가 내보내는 색상 코드(ANSI)를 제거해 요약·출력이 깨지지 않게 한다
  // eslint-disable-next-line no-control-regex
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.replace(/\x1b\[[0-9;]*m/g, "");
  const ok = r.status === 0;
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  const extra = s.detail(out);
  console.log(`${ok ? "✅" : "❌"} ${s.name.padEnd(6)} ${ok ? "통과" : "실패"}${extra ? ` (${extra})` : ""}  ${sec}초`);
  if (!ok) {
    failed = true;
    console.log(`\n--- ${s.name} 출력 ---\n${out.trim().split("\n").slice(-40).join("\n")}\n`);
  }
}

console.log(failed ? "\n❌ 실패한 항목이 있습니다. 위 출력을 확인하세요.\n" : "\n🎉 모두 통과했습니다.\n");
process.exit(failed ? 1 : 0);
