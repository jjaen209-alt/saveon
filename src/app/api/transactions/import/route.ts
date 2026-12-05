import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { csvImportSchema } from "@/lib/validators";
import { dedupeKey, normalizeRows } from "@/lib/csv";
import { guessCategoryName } from "@/lib/categories";
import { parseDateKey, toDateKey } from "@/lib/dates";
import { ensureDefaultCategories } from "@/lib/server/data";

/**
 * CSV 가져오기. 클라이언트에서 컬럼 매핑을 마친 행을 받아 서버에서 다시 검증한다.
 * - 카테고리: 이름이 일치하면 연결, 없으면 사용처 키워드로 추정, 그래도 없으면 미분류
 * - 중복: 같은 날짜·금액·사용처가 이미 있으면 건너뜀 (skipDuplicates)
 */
export const POST = handle(async (req: Request) => {
  const userId = await requireUserId();
  const body = csvImportSchema.parse(await readJson(req));
  await ensureDefaultCategories(userId);

  const { valid, errors } = normalizeRows(body.rows);
  const categories = await prisma.category.findMany({ where: { userId }, select: { id: true, name: true } });
  const byName = new Map(categories.map((c) => [c.name.replace(/\s/g, ""), c.id]));
  const resolveCategory = (name: string | null, merchant: string) => {
    if (name) {
      const id = byName.get(name.replace(/\s/g, ""));
      if (id) return id;
    }
    const guess = guessCategoryName(merchant);
    return guess ? (byName.get(guess) ?? null) : null;
  };

  let skipped = 0;
  let toInsert = valid;
  if (body.skipDuplicates && valid.length > 0) {
    const dates = valid.map((r) => parseDateKey(r.date)!.getTime());
    const existing = await prisma.transaction.findMany({
      where: {
        userId,
        isSample: false,
        date: { gte: new Date(Math.min(...dates)), lte: new Date(Math.max(...dates)) },
      },
      select: { date: true, amount: true, merchant: true },
    });
    const seen = new Set(existing.map((e) => dedupeKey(toDateKey(e.date), e.amount, e.merchant)));
    toInsert = [];
    for (const r of valid) {
      const k = dedupeKey(r.date, r.amount, r.merchant);
      if (seen.has(k)) {
        skipped++;
        continue;
      }
      seen.add(k);
      toInsert.push(r);
    }
  }

  const fixedCategoryIds = new Set(
    categories.filter((c) => ["주거·관리비", "통신"].includes(c.name)).map((c) => c.id),
  );
  const data = toInsert.map((r) => {
    const categoryId = resolveCategory(r.category, r.merchant);
    return {
      userId,
      date: parseDateKey(r.date)!,
      amount: r.amount,
      merchant: r.merchant,
      memo: r.memo,
      categoryId,
      type: r.type ?? (categoryId && fixedCategoryIds.has(categoryId) ? ("FIXED" as const) : ("VARIABLE" as const)),
      source: "CSV" as const,
    };
  });
  const created = data.length > 0 ? await prisma.transaction.createMany({ data }) : { count: 0 };

  return json({ imported: created.count, skipped, errors: errors.slice(0, 100), errorCount: errors.length });
});
