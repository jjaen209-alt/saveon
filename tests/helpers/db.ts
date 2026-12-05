import { Client } from "pg";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * DB 통합 테스트를 실행해도 되는지 판단한다.
 * - DATABASE_URL 이 로컬(localhost)을 가리킬 때만 실행 (운영/Neon DB 에는 절대 쓰지 않음)
 * - 실제로 연결되고 필요한 테이블이 있어야 함
 */
export async function checkTestDb(): Promise<{ ok: boolean; reason: string }> {
  const url = process.env.DATABASE_URL;
  if (!url || process.env.TEST_DB_PLACEHOLDER) return { ok: false, reason: "DATABASE_URL 이 설정되지 않음" };
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return { ok: false, reason: "DATABASE_URL 형식 오류" };
  }
  if (!LOCAL_HOSTS.has(host)) return { ok: false, reason: `로컬 DB 가 아니므로 건너뜀 (host=${host})` };

  const client = new Client({ connectionString: url, connectionTimeoutMillis: 2500 });
  try {
    await client.connect();
    const r = await client.query(`select to_regclass('public."PurchaseAnalysis"') as t`);
    if (!r.rows[0].t) return { ok: false, reason: "마이그레이션이 적용되지 않음 (npx prisma migrate deploy)" };
    return { ok: true, reason: "" };
  } catch (e) {
    return { ok: false, reason: `DB 연결 실패: ${(e as Error).message}` };
  } finally {
    await client.end().catch(() => {});
  }
}
