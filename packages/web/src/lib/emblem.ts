/**
 * Generative persona seal. Four glyph layers, one per axis letter, so each of the 24 codes
 * gets its own emblem; the persona's `visual_motif` is engraved on the ring.
 * Returned as an SVG string so the page and the canvas poster share one drawing.
 */
export interface EmblemColors { ink: string; accent: string; glow: string }
const DEF: EmblemColors = { ink: '#f3ede2', accent: '#ff4b2b', glow: '#d4ff3f' };

function clock(c: string, k: EmblemColors) {
  if (c === 'N') return `<g transform="translate(76 78)"><path d="M5 -13 A14 14 0 1 0 5 13 A10.5 10.5 0 1 1 5 -13Z" fill="${k.glow}"/><circle cx="12" cy="-12" r="1.6" fill="${k.ink}"/><circle cx="17" cy="-3" r="1" fill="${k.ink}"/></g>`;
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4, x1 = Math.cos(a) * 10.5, y1 = Math.sin(a) * 10.5, x2 = Math.cos(a) * 15, y2 = Math.sin(a) * 15;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }).join('');
  return `<g transform="translate(76 78)" stroke="${k.glow}" stroke-width="2.4" stroke-linecap="round"><circle r="6.5" fill="${k.glow}" stroke="none"/>${rays}</g>`;
}
function temper(c: string, k: EmblemColors) {
  if (c === 'R') return `<g transform="translate(164 80)"><path d="M0 -17 C8 -8 12 -2 10 6 C8 13 -8 13 -10 6 C-12 -2 -5 -5 -2 -12 C-1 -5 3 -3 3 -3 C4 -8 2 -13 0 -17Z" fill="${k.accent}"/><path d="M0 -2 C3 2 4 5 3 8 C1 10 -3 10 -4 8 C-5 5 -2 3 0 -2Z" fill="${k.glow}"/></g>`;
  return `<g transform="translate(164 80)" fill="none" stroke="${k.glow}" stroke-width="2.4"><ellipse cx="0" cy="-8" rx="13" ry="4.5"/><circle cx="0" cy="6" r="6" fill="${k.glow}" stroke="none"/></g>`;
}
function prompting(c: string, k: EmblemColors) {
  if (c === 'V') return `<g transform="translate(120 170)" stroke="${k.ink}" stroke-width="3" stroke-linecap="round"><line x1="-22" y1="-7" x2="22" y2="-7"/><line x1="-22" y1="0" x2="16" y2="0"/><line x1="-22" y1="7" x2="20" y2="7"/><line x1="-22" y1="14" x2="6" y2="14"/></g>`;
  return `<g transform="translate(120 172)" stroke="${k.ink}" stroke-width="5" stroke-linecap="round"><line x1="-9" y1="0" x2="9" y2="0"/></g>`;
}
function craft(c: string, k: EmblemColors) {
  if (c === 'A') {
    let grid = '';
    for (let v = -40; v <= 40; v += 13.3) {
      grid += `<line x1="${v.toFixed(1)}" y1="-44" x2="${v.toFixed(1)}" y2="44"/><line x1="-44" y1="${v.toFixed(1)}" x2="44" y2="${v.toFixed(1)}"/>`;
    }
    return `<g transform="translate(120 120)"><clipPath id="cg"><circle r="44"/></clipPath><g clip-path="url(#cg)" stroke="${k.ink}" stroke-opacity=".28" stroke-width="1">${grid}</g>
      <path d="M0 -36 L32 22 L-32 22Z" fill="none" stroke="${k.accent}" stroke-width="3.2" stroke-linejoin="round"/>
      <circle cy="-36" r="4" fill="${k.ink}"/><circle cx="32" cy="22" r="4" fill="${k.ink}"/><circle cx="-32" cy="22" r="4" fill="${k.ink}"/>
      <circle r="9" fill="none" stroke="${k.ink}" stroke-width="2"/></g>`;
  }
  if (c === 'F') return `<g transform="translate(120 118)" stroke-linecap="round" stroke-linejoin="round">
      <line x1="-14" y1="40" x2="-40" y2="14" stroke="${k.ink}" stroke-opacity=".35" stroke-width="3"/>
      <line x1="2" y1="44" x2="-24" y2="18" stroke="${k.ink}" stroke-opacity=".35" stroke-width="3"/>
      <path d="M-30 30 L22 -22" stroke="${k.accent}" stroke-width="7"/>
      <path d="M36 -36 L4 -30 L30 -4Z" fill="${k.accent}"/>
      <circle cx="-30" cy="30" r="6" fill="${k.glow}"/></g>`;
  return `<g transform="translate(120 120)" fill="none" stroke-linecap="round">
      <circle r="34" stroke="${k.ink}" stroke-width="2.4"/><circle r="17" stroke="${k.accent}" stroke-width="3"/>
      <g stroke="${k.ink}" stroke-width="3"><line x1="0" y1="-46" x2="0" y2="-22"/><line x1="0" y1="22" x2="0" y2="46"/><line x1="-46" y1="0" x2="-22" y2="0"/><line x1="22" y1="0" x2="46" y2="0"/></g>
      <circle r="4.5" fill="${k.accent}" stroke="none"/></g>`;
}

export function emblemSVG(code: string, motif: string, colors: Partial<EmblemColors> = {}, ringFont = 'JetBrains Mono, monospace', handle?: string) {
  const k = { ...DEF, ...colors };
  const [c, p, t, f] = code.split('');
  const tag = (handle ?? code).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const label = `AI BUILDER · ${tag} · DIAGNOSIS · 2026 · `;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <defs><path id="ring" d="M120 120 m-95 0 a95 95 0 1 1 190 0 a95 95 0 1 1 -190 0"/></defs>
  <circle cx="120" cy="120" r="114" fill="none" stroke="${k.accent}" stroke-width="3"/>
  <circle cx="120" cy="120" r="106" fill="none" stroke="${k.accent}" stroke-width="1"/>
  <text font-family="${ringFont}" font-size="10.5" font-weight="700" letter-spacing="2.2" fill="${k.accent}"><textPath href="#ring" textLength="590">${label}</textPath></text>
  <circle cx="120" cy="120" r="82" fill="none" stroke="${k.ink}" stroke-opacity=".18" stroke-width="1" stroke-dasharray="2 4"/>
  ${craft(f, k)}${clock(c, k)}${temper(t, k)}${prompting(p, k)}
</svg>`;
}

/* ---------- 10 badge glyphs (keyed by visual_motif) ---------- */
const B: Record<string, (k: EmblemColors) => string> = {
  halo_chip: k => `<ellipse cx="24" cy="9" rx="11" ry="3.5" fill="none" stroke="${k.glow}" stroke-width="2"/><rect x="13" y="17" width="22" height="22" rx="3" fill="none" stroke="${k.ink}" stroke-width="2.2"/><rect x="19" y="23" width="10" height="10" fill="${k.accent}"/><path d="M17 17v-3M24 17v-3M31 17v-3M17 42v-3M24 42v-3M31 42v-3" stroke="${k.ink}" stroke-width="2"/>`,
  burning_gpu: k => `<rect x="6" y="22" width="36" height="18" rx="2" fill="none" stroke="${k.ink}" stroke-width="2.2"/><circle cx="17" cy="31" r="5" fill="none" stroke="${k.ink}" stroke-width="2"/><circle cx="31" cy="31" r="5" fill="none" stroke="${k.ink}" stroke-width="2"/><path d="M24 4c5 5 7 8 6 12-1 4-11 4-12 0-1-4 3-5 4-9 1 3 3 3 3 3 0-2 0-4-1-6Z" fill="${k.accent}"/>`,
  throttle_warning: k => `<path d="M24 5 L44 41 H4Z" fill="none" stroke="${k.accent}" stroke-width="2.6" stroke-linejoin="round"/><text x="24" y="36" text-anchor="middle" font-family="monospace" font-weight="700" font-size="11" fill="${k.ink}">429</text>`,
  moon_terminal: k => `<rect x="4" y="10" width="40" height="30" rx="3" fill="none" stroke="${k.ink}" stroke-width="2.2"/><path d="M10 22l5 4-5 4M19 31h8" stroke="${k.glow}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M38 4a7 7 0 1 0 4 12 5.5 5.5 0 1 1-4-12Z" fill="${k.accent}"/>`,
  juggling_orbs: k => `<path d="M8 38 Q24 0 40 38" fill="none" stroke="${k.ink}" stroke-opacity=".4" stroke-width="1.6" stroke-dasharray="3 3"/><circle cx="10" cy="30" r="5.5" fill="${k.accent}"/><circle cx="24" cy="12" r="5.5" fill="${k.glow}"/><circle cx="38" cy="30" r="5.5" fill="${k.ink}"/>`,
  streak_flame: k => `<path d="M24 4c8 8 12 14 10 22-2 9-18 9-20 0-2-8 4-10 6-17 2 6 5 7 5 7 1-4 0-8-1-12Z" fill="${k.accent}"/><path d="M6 44h36" stroke="${k.ink}" stroke-width="2.2"/><path d="M10 40v4M18 40v4M26 40v4M34 40v4" stroke="${k.glow}" stroke-width="2.2"/>`,
  monolith_tower: k => `<rect x="17" y="4" width="14" height="38" fill="${k.ink}"/><rect x="17" y="4" width="14" height="9" fill="${k.accent}"/><path d="M6 44h36" stroke="${k.ink}" stroke-width="2.2"/><circle cx="9" cy="14" r="1.6" fill="${k.glow}"/><circle cx="40" cy="22" r="1.6" fill="${k.glow}"/>`,
  steam_keyboard: k => `<rect x="4" y="26" width="40" height="16" rx="2" fill="none" stroke="${k.ink}" stroke-width="2.2"/><path d="M9 32h4M17 32h4M25 32h4M33 32h6M12 37h22" stroke="${k.ink}" stroke-width="2"/><path d="M14 20c-3-3 3-5 0-9M24 20c-3-3 3-5 0-9M34 20c-3-3 3-5 0-9" stroke="${k.accent}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
  dual_speech: k => `<path d="M4 8h22v14H13l-5 5v-5H4Z" fill="${k.accent}"/><text x="15" y="19" text-anchor="middle" font-size="9" font-weight="700" fill="#0d0c0a">中</text><path d="M22 22h22v14h-4v5l-5-5H22Z" fill="none" stroke="${k.glow}" stroke-width="2.2"/><text x="33" y="33" text-anchor="middle" font-family="monospace" font-size="8" font-weight="700" fill="${k.glow}">EN</text>`,
  crown_spark: k => `<path d="M6 36 L9 14 L18 24 L24 8 L30 24 L39 14 L42 36Z" fill="${k.glow}" stroke="${k.glow}" stroke-linejoin="round" stroke-width="2"/><rect x="6" y="38" width="36" height="5" fill="${k.ink}"/><circle cx="24" cy="29" r="3" fill="${k.accent}"/>`,
};
export function badgeSVG(motif: string, colors: Partial<EmblemColors> = {}) {
  const k = { ...DEF, ...colors };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">${(B[motif] ?? B.crown_spark)(k)}</svg>`;
}
export const svgURL = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
export const stickerURL = (code: string) => `${import.meta.env.BASE_URL ?? '/'}stickers/${code}.webp`;
export const badgeURL = (motif: string) => `${import.meta.env.BASE_URL ?? '/'}badges/${motif}.webp`;
