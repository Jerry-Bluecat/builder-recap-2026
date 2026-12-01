/** Fire ramp: ember → vermilion → amber → white-hot. t ∈ [0,1]; perceptual power curve so mid cells stay visible. */
const STOPS: [number, [number, number, number]][] = [
  [0, [52, 24, 18]], [0.22, [112, 30, 18]], [0.45, [204, 52, 27]], [0.68, [255, 108, 44]], [0.86, [255, 182, 64]], [1, [255, 241, 196]],
];
export function heatColor(t: number) {
  const x = Math.pow(Math.max(0, Math.min(1, t)), 0.4);
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i], [p0, c0] = STOPS[i - 1];
    if (x <= p1) {
      const k = (x - p0) / (p1 - p0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return 'rgb(255,241,196)';
}

import type { Report } from './types';

export interface NaEasterEgg {
  kind: 'inverted_clock' | 'tz_override';
  message: string;
  reported_timezone: string;
  system_timezone?: string;
}

const NA_TZ = /^(?:America\/|US\/|Canada\/|Pacific\/Honolulu$)/;
const ASIA_TZ = /^Asia\//;
const REF_UTC = Date.UTC(2026, 0, 15, 12, 0, 0);

function utcOffsetHours(tz?: string): number | null {
  if (!tz) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(REF_UTC));
    const m = Object.fromEntries(parts.map(p => [p.type, Number(p.value)]));
    return Math.round((Date.UTC(m.year, m.month - 1, m.day, m.hour, m.minute) - REF_UTC) / 3600000);
  } catch { return null; }
}

function isNorthAmericaTz(tz?: string): boolean {
  const off = utcOffsetHours(tz);
  return NA_TZ.test(tz ?? '') && off !== null && off >= -10 && off <= -4;
}

function isEastAsiaTz(tz?: string): boolean {
  const off = utcOffsetHours(tz);
  return ASIA_TZ.test(tz ?? '') && off !== null && off >= 6 && off <= 9;
}

export function detectNaEasterEgg(r: Report, browserTz?: string): NaEasterEgg | null {
  const sysTz = browserTz ?? (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } })();
  if (r.chat_style.english_share >= 0.75) return null;
  const byHour = Array(24).fill(0);
  let total = 0;
  for (const row of r.heatmap_7x24) row.forEach((v, h) => { byHour[h] += v; total += v; });
  if (isNorthAmericaTz(r.timezone) && total >= 30) {
    const off = utcOffsetHours(r.timezone)!;
    const shift = ((8 - off) % 24 + 24) % 24;
    let localMidday = 0, localWork = 0, asiaDay = 0, asiaWork = 0, asiaSleep = 0;
    for (let h = 0; h < 24; h++) {
      const v = byHour[h], ah = (h + shift) % 24;
      if (h >= 10 && h <= 15) localMidday += v;
      if (h >= 9 && h <= 20) localWork += v;
      if (ah >= 8 && ah <= 21) asiaDay += v;
      if (ah >= 9 && ah <= 20) asiaWork += v;
      if (ah >= 2 && ah <= 6) asiaSleep += v;
    }
    if (localMidday / total < 0.12 && asiaSleep / total < 0.08 && asiaDay / total >= 0.75 && (asiaWork - localWork) / total >= 0.25) {
      return { kind: 'inverted_clock', message: '你这家伙，是假装到北美的老中对吧', reported_timezone: r.timezone };
    }
  }
  if (isEastAsiaTz(r.timezone) && isNorthAmericaTz(sysTz) && total >= 1) {
    return { kind: 'tz_override', message: '你这家伙，是假装到北美的老中对吧', reported_timezone: r.timezone, system_timezone: sysTz };
  }
  return null;
}
