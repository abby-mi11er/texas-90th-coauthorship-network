export const fmtInt = (n: number | null | undefined) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
export const fmtDec = (n: number | null | undefined, d = 2) => (n == null ? "–" : n.toFixed(d));
export const fmtPct = (n: number | null | undefined, d = 0) => (n == null ? "–" : `${(n * 100).toFixed(d)}%`);
/** Permutation p-value with the number of draws: 0 of 1,000 draws is shown as "< 0.001". */
export function fmtP(p: number | null | undefined, draws: number): string {
  if (p == null) return "not defined";
  if (p === 0) return `< ${(1 / draws).toFixed(3)}`;
  return p.toFixed(3);
}
/** "T1 Public schools: testing" -> "Public schools: testing" (the T# codes are internal labels). */
export const areaName = (a: string | null | undefined) => (a ? a.replace(/^T\d+\s+/, "") : "");
