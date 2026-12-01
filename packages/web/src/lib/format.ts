const nf = new Intl.NumberFormat('zh-CN');
export const int = (n: number) => nf.format(Math.round(n));
export const pct = (x: number, digits = 0) => (x * 100).toFixed(digits) + '%';

/** 52,694,677 → { value: '5,269.5', unit: '万' } */
export function cn(n: number): { value: string; unit: string } {
  if (n >= 1e8) return { value: trim((n / 1e8).toFixed(2)), unit: '亿' };
  if (n >= 1e4) return { value: nf.format(Number((n / 1e4).toFixed(1))), unit: '万' };
  return { value: nf.format(n), unit: '' };
}
export const cnText = (n: number) => { const c = cn(n); return c.value + c.unit; };
const trim = (s: string) => s.replace(/\.?0+$/, '');

export function usd(n: number) {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function dateParts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}
/** Deterministic short id for the certificate number. */
export function certNo(seed: string) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
}
