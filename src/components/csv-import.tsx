"use client";

import { useState } from "react";
import { FileUp, Download } from "lucide-react";
import { Button, Field, Modal, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import { FIELD_LABELS, guessMapping, normalizeRows, parseCsvText, type CsvField, type RawRow } from "@/lib/csv";
import { won } from "@/lib/format";

const REQUIRED: CsvField[] = ["date", "amount", "merchant"];
const OPTIONAL: CsvField[] = ["category", "memo", "type"];

/** CSV 파일을 브라우저에서 읽어 컬럼을 매핑하고 미리보기 후 서버로 전송 */
export function CsvImport({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const toast = useToast();
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<RawRow[]>([]);
  const [mapping, setMapping] = useState<Partial<Record<CsvField, string>>>({});
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: number; errorCount: number; errors: { line: number; message: string }[] } | null>(null);

  const reset = () => {
    setFileName("");
    setHeaders([]);
    setRows([]);
    setMapping({});
    setParseErrors([]);
    setResult(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    reset();
    if (file.size > 5 * 1024 * 1024) {
      toast("5MB 이하의 CSV 파일만 업로드할 수 있습니다.", "error");
      return;
    }
    const buf = await file.arrayBuffer();
    // 국내 카드사 CSV 는 EUC-KR 인 경우가 많아, UTF-8 해석이 깨지면 EUC-KR 로 재시도
    let text = new TextDecoder("utf-8").decode(buf);
    if (text.includes("�")) {
      try {
        text = new TextDecoder("euc-kr").decode(buf);
      } catch {
        /* 브라우저가 euc-kr 미지원 시 utf-8 유지 */
      }
    }
    const parsed = parseCsvText(text);
    setFileName(file.name);
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setParseErrors(parsed.errors);
    setMapping(guessMapping(parsed.headers));
  };

  const mapped = rows.map((r) => ({
    date: mapping.date ? r[mapping.date] : "",
    amount: mapping.amount ? r[mapping.amount] : "",
    merchant: mapping.merchant ? r[mapping.merchant] : "",
    category: mapping.category ? r[mapping.category] : null,
    memo: mapping.memo ? r[mapping.memo] : null,
    type: mapping.type ? r[mapping.type] : null,
  }));
  const ready = REQUIRED.every((f) => mapping[f]);
  const preview = ready ? normalizeRows(mapped) : null;

  const submit = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const res = await api<{ imported: number; skipped: number; errorCount: number; errors: { line: number; message: string }[] }>("/api/transactions/import", {
        method: "POST",
        json: { rows: mapped.map((r) => ({ ...r, amount: r.amount ?? "" })), skipDuplicates: true },
      });
      setResult(res);
      toast(`${res.imported}건을 가져왔습니다.`);
      onImported();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="CSV 파일로 가져오기">
      {result ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="가져옴" value={result.imported} tone="text-brand-600" />
            <Stat label="중복 건너뜀" value={result.skipped} tone="text-gray-600" />
            <Stat label="오류" value={result.errorCount} tone="text-red-500" />
          </div>
          {result.errors.length > 0 && <ErrorList errors={result.errors} />}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={reset}>
              다른 파일 올리기
            </Button>
            <Button onClick={close}>완료</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-8 text-center hover:border-brand-300 hover:bg-brand-50/40">
            <FileUp className="size-7 text-brand-600" />
            <span className="text-sm font-semibold">{fileName || "CSV 파일 선택"}</span>
            <span className="text-xs text-muted">카드사·은행에서 내려받은 CSV (UTF-8 / EUC-KR, 최대 5MB)</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <a href="/sample.csv" download className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
            <Download className="size-3.5" /> 예시 CSV 내려받기
          </a>

          {headers.length > 0 && (
            <>
              <div className="rounded-xl bg-gray-50 p-3">
                <p className="mb-3 text-sm font-semibold">컬럼 연결 <span className="font-normal text-muted">· {rows.length}행</span></p>
                <div className="grid grid-cols-2 gap-3">
                  {[...REQUIRED, ...OPTIONAL].map((f) => (
                    <Field key={f} label={`${FIELD_LABELS[f]}${REQUIRED.includes(f) ? " *" : ""}`}>
                      <Select value={mapping[f] ?? ""} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value || undefined })}>
                        <option value="">{REQUIRED.includes(f) ? "선택하세요" : "사용 안 함"}</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">카테고리가 비어 있으면 사용처 이름으로 자동 분류합니다. 같은 날짜·금액·사용처 내역은 중복으로 건너뜁니다.</p>
              </div>

              {parseErrors.length > 0 && <p className="text-xs text-amber-700">파일 읽기 경고: {parseErrors.slice(0, 3).join(", ")}</p>}

              {preview && (
                <div>
                  <p className="mb-2 text-sm">
                    유효한 행 <b className="text-brand-600">{preview.valid.length}</b>건 · 오류 <b className="text-red-500">{preview.errors.length}</b>건 · 합계{" "}
                    <b className="num">{won(preview.valid.reduce((s, r) => s + r.amount, 0))}</b>
                  </p>
                  <div className="max-h-48 overflow-auto rounded-xl border border-line">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-gray-50 text-left text-muted">
                        <tr>
                          <th className="px-2 py-1.5">날짜</th>
                          <th className="px-2 py-1.5">사용처</th>
                          <th className="px-2 py-1.5 text-right">금액</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.valid.slice(0, 8).map((r) => (
                          <tr key={r.line} className="border-t border-line">
                            <td className="px-2 py-1.5">{r.date}</td>
                            <td className="max-w-40 truncate px-2 py-1.5">{r.merchant}</td>
                            <td className="num px-2 py-1.5 text-right">{won(r.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {preview.errors.length > 0 && <ErrorList errors={preview.errors} />}
                </div>
              )}
            </>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>
              취소
            </Button>
            <Button onClick={submit} disabled={!preview || preview.valid.length === 0} loading={busy}>
              {preview ? `${preview.valid.length}건 가져오기` : "가져오기"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl bg-gray-50 py-3">
      <p className={`num text-2xl font-extrabold ${tone}`}>{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function ErrorList({ errors }: { errors: { line: number; message: string }[] }) {
  return (
    <ul className="mt-2 max-h-28 space-y-0.5 overflow-auto rounded-xl bg-red-50 p-2 text-xs text-red-700">
      {errors.slice(0, 50).map((e, i) => (
        <li key={i}>
          {e.line}행: {e.message}
        </li>
      ))}
    </ul>
  );
}
