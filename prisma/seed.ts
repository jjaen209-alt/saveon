/**
 * 로컬 개발·수동 테스트용 계정 시드.
 *
 *   npm run db:seed
 *
 * 만들어지는 것
 *   - 계정: test@naver.com / 비밀번호는 아래 TEST_PASSWORD (로컬 전용 테스트 값)
 *   - 기본 카테고리, 샘플 소비 내역 6개월치·정기 결제 8개 (모두 isSample=true → 화면에 '샘플' 표시)
 *   - 이번 달 예산 목표
 *   - 월 소득과 자산 3개 (소비 상담 챗봇의 자산 대비 비교 시험용, 이름에 [샘플] 표시)
 *
 * 여러 번 실행해도 안전합니다(계정은 유지하고 비밀번호·샘플 데이터를 초기 상태로 되돌림).
 * 안전장치: DATABASE_URL 이 localhost 가 아니면(운영/Neon DB 등) 기본적으로 실행을 거부합니다.
 *   운영 DB 에 테스트 계정을 만들어야 한다면 아래 조건을 모두 직접 지정해야 합니다.
 *     - ALLOW_REMOTE_SEED=1
 *     - TEST_PASSWORD=<직접 정한 비밀번호>  (8자 이상·영문+숫자, 문서에 공개된 기본값은 사용 불가)
 */
import "dotenv/config";

const TEST_EMAIL = "test@naver.com";
const TEST_NAME = "테스트 계정";
const DEFAULT_PASSWORD = "Test1234!"; // 로컬 전용 테스트 값(문서에 공개됨). 운영 DB 에는 절대 사용하지 마세요.
const TEST_PASSWORD = process.env.TEST_PASSWORD || DEFAULT_PASSWORD;
const MONTHLY_BUDGET = 1_500_000;
const MONTHLY_INCOME = 3_000_000;
const SAMPLE_ASSETS = [
  { name: "[샘플] 입출금 통장", kind: "CASH", amount: 1_500_000 },
  { name: "[샘플] 적금", kind: "SAVINGS", amount: 8_000_000 },
  { name: "[샘플] 주식 계좌", kind: "INVESTMENT", amount: 4_000_000 },
] as const;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** 비밀번호 규칙(회원가입과 동일) + 공개된 기본값 금지 */
function isStrongCustomPassword(pw: string) {
  return pw !== DEFAULT_PASSWORD && pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw);
}

/** 로컬 DB 는 그대로 허용. 원격(운영) DB 는 명시적 허용 + 직접 정한 강한 비밀번호가 있을 때만 */
function assertSafeDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL 이 설정되지 않았습니다. .env 를 확인하세요.");
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    if (process.env.ALLOW_REMOTE_SEED === "1") {
      if (!isStrongCustomPassword(process.env.TEST_PASSWORD ?? "")) {
        throw new Error("원격 DB 에는 직접 정한 비밀번호(TEST_PASSWORD, 8자 이상·영문+숫자, 공개된 기본값 제외)가 있어야 시드를 실행합니다.");
      }
      console.warn(`
⚠️  원격 DB(${host})에 테스트 계정을 만듭니다. 이 계정의 비밀번호는 직접 정한 값입니다.`);
      return;
    }
    throw new Error(`로컬 DB 가 아니라서 시드를 실행하지 않습니다 (host=${host}). 운영 DB 에 만들려면 ALLOW_REMOTE_SEED=1 과 TEST_PASSWORD 를 직접 지정하세요.`);
  }
}

async function main() {
  assertSafeDatabase();

  // 환경 변수를 확인한 뒤에 불러온다 (db.ts 는 import 시점에 DATABASE_URL 을 읽음)
  const [{ prisma }, { default: bcrypt }, { loadSampleData }, { currentMonthKey }] = await Promise.all([
    import("../src/lib/db"),
    import("bcryptjs"),
    import("../src/lib/server/data"),
    import("../src/lib/dates"),
  ]);

  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);
  const user = await prisma.user.upsert({
    where: { email: TEST_EMAIL },
    create: { email: TEST_EMAIL, name: TEST_NAME, passwordHash, isDemo: true },
    update: { name: TEST_NAME, passwordHash, isDemo: true },
  });

  const created = await loadSampleData(user.id);

  // 소득·자산: 다시 실행해도 같은 상태가 되도록 기존 자산을 지우고 새로 만든다
  await prisma.user.update({ where: { id: user.id }, data: { monthlyIncome: MONTHLY_INCOME } });
  await prisma.asset.deleteMany({ where: { userId: user.id } });
  await prisma.asset.createMany({ data: SAMPLE_ASSETS.map((a) => ({ userId: user.id, ...a })) });

  const month = currentMonthKey();
  await prisma.savingGoal.upsert({
    where: { userId_month: { userId: user.id, month } },
    create: { userId: user.id, month, targetAmount: MONTHLY_BUDGET },
    update: { targetAmount: MONTHLY_BUDGET },
  });

  console.log("\n✅ 테스트 계정이 준비되었습니다.");
  console.log(`   이메일      : ${TEST_EMAIL}`);
  console.log(`   비밀번호    : ${process.env.TEST_PASSWORD ? "(직접 지정한 TEST_PASSWORD)" : TEST_PASSWORD}`);
  console.log(`   샘플 데이터 : 소비 내역 ${created.transactions}건, 정기 결제 ${created.subscriptions}개, ${month} 예산 ${MONTHLY_BUDGET.toLocaleString("ko-KR")}원`);
  console.log(`   소득·자산   : 월 소득 ${MONTHLY_INCOME.toLocaleString("ko-KR")}원, 자산 ${SAMPLE_ASSETS.length}개 (설정 > 자산·소득)`);
  console.log("   로그인      : http://localhost:3000/login\n");

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(`\n❌ ${e instanceof Error ? e.message : e}\n`);
  process.exit(1);
});
