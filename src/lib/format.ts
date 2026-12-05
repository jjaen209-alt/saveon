const krw = new Intl.NumberFormat("ko-KR");

export function won(n: number): string {
  return `${krw.format(Math.round(n))}원`;
}

/** 짧은 금액 표기: 1,234,000 → 123.4만원 */
export function wonShort(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, "")}억원`;
  if (abs >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, "")}만원`;
  return won(n);
}

export function percent(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "-";
  return `${n.toFixed(digits)}%`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${y}년 ${Number(m)}월`;
}

export function dateLabel(dateKey: string): string {
  const [, m, d] = dateKey.split("-");
  return `${Number(m)}월 ${Number(d)}일`;
}
