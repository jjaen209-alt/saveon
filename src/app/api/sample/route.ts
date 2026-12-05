import { requireUserId } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { deleteSampleData, loadSampleData } from "@/lib/server/data";

/** 체험용 샘플 데이터 불러오기 (isSample=true 로 저장) */
export const POST = handle(async () => {
  const userId = await requireUserId();
  const created = await loadSampleData(userId);
  return json({ created }, 201);
});

/** 샘플 데이터만 일괄 삭제 (실제 데이터는 유지) */
export const DELETE = handle(async () => {
  const userId = await requireUserId();
  const deleted = await deleteSampleData(userId);
  return json({ deleted });
});
