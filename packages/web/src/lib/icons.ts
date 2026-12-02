import type { PlaystyleId } from './types';

export type MemeAlertIcon = 'meter' | 'daemon' | 'copy' | 'scalpel' | 'crown' | 'knock' | 'regex' | 'shield' | 'nerf';
export type SecondaryIconId = MemeAlertIcon | PlaystyleId;

export type SvgPrimitive =
  | { tag: 'path'; d: string; sw?: number; fill?: boolean; cap?: 'round'; join?: 'round' }
  | { tag: 'rect'; x: number; y: number; width: number; height: number; rx?: number; sw?: number; fill?: boolean }
  | { tag: 'circle'; cx: number; cy: number; r: number; sw?: number; fill?: boolean };

export const SECONDARY_ICONS: Record<SecondaryIconId, readonly SvgPrimitive[]> = {
  // 9 Meme alert icons (consistent 20x20 viewBox, 1.6-1.8 stroke weight)
  meter: [
    { tag: 'path', d: 'M3.5 14a6.5 6.5 0 1 1 13 0', sw: 1.7, cap: 'round' },
    { tag: 'path', d: 'M10 14l3.8-4.5', sw: 1.8, cap: 'round' },
    { tag: 'circle', cx: 10, cy: 14, r: 1.4, fill: true },
  ],
  daemon: [
    { tag: 'path', d: 'M15.8 10a5.8 5.8 0 1 1-1.7-4.1', sw: 1.7, cap: 'round' },
    { tag: 'path', d: 'M14.2 3.5v3h-3', sw: 1.6, cap: 'round', join: 'round' },
    { tag: 'circle', cx: 10, cy: 10, r: 1.6, fill: true },
  ],
  copy: [
    { tag: 'rect', x: 2.5, y: 4.5, width: 7.5, height: 9, rx: 1.6, sw: 1.6 },
    { tag: 'rect', x: 10, y: 6.5, width: 7.5, height: 9, rx: 1.6, sw: 1.6 },
  ],
  scalpel: [
    { tag: 'path', d: 'M15.5 3.5L7 12l-3 4.5L8.5 15l8-8.5-1-3Z', sw: 1.6, join: 'round' },
  ],
  crown: [
    { tag: 'path', d: 'M3 14.5L4.5 6.5 8 10l2-4.5L12 10l3.5-3.5 1.5 8H3Z', sw: 1.6, join: 'round' },
  ],
  knock: [
    { tag: 'circle', cx: 10, cy: 10, r: 6.8, sw: 1.6 },
    { tag: 'path', d: 'M8.3 8.2a1.8 1.8 0 1 1 2.7 1.5c-.7.4-1 .8-1 1.6M10 13.8h.01', sw: 1.7, cap: 'round' },
  ],
  regex: [
    { tag: 'path', d: 'M10 3L17.5 16H2.5L10 3Z', sw: 1.7, join: 'round' },
    { tag: 'path', d: 'M10 8v3.6M10 13.8h.01', sw: 1.8, cap: 'round' },
  ],
  shield: [
    { tag: 'path', d: 'M10 2.5l6 2.4v4.7c0 3.7-2.5 6.4-6 7.9-3.5-1.5-6-4.2-6-7.9V4.9l6-2.4Z', sw: 1.6, join: 'round' },
    { tag: 'path', d: 'M7.3 10.2l1.9 1.9 3.7-3.8', sw: 1.6, cap: 'round', join: 'round' },
  ],
  nerf: [
    { tag: 'path', d: 'M3 14.5l4-4 3 2.5 6.5-7', sw: 1.7, cap: 'round', join: 'round' },
    { tag: 'path', d: 'M13.5 6h3v3', sw: 1.6, cap: 'round', join: 'round' },
  ],

  // 6 Playstyle icons (matching 20x20 geometric line-art aesthetic)
  auto_foreman: [
    { tag: 'circle', cx: 4.5, cy: 10, r: 2.1, sw: 1.6 },
    { tag: 'path', d: 'M6.6 9l4.2-3H15M6.6 11l4.2 3H15', sw: 1.6, cap: 'round', join: 'round' },
    { tag: 'circle', cx: 16.2, cy: 6, r: 1.4, fill: true },
    { tag: 'circle', cx: 16.2, cy: 14, r: 1.4, fill: true },
  ],
  gate_warden: [
    { tag: 'path', d: 'M3.5 16.5V5.5a1.5 1.5 0 0 1 1.5-1.5h10a1.5 1.5 0 0 1 1.5 1.5v11', sw: 1.6, cap: 'round' },
    { tag: 'path', d: 'M3.5 9.5h13M7 9.5v7M13 9.5v7M2.5 16.5h15', sw: 1.6, cap: 'round' },
  ],
  context_feeder: [
    { tag: 'path', d: 'M10 3.5L17 7l-7 3.5L3 7l7-3.5Z', sw: 1.6, join: 'round' },
    { tag: 'path', d: 'M3.5 10.5L10 13.8l6.5-3.3M3.5 13.8L10 17l6.5-3.2', sw: 1.6, cap: 'round', join: 'round' },
  ],
  swarm_conductor: [
    { tag: 'circle', cx: 10, cy: 4.8, r: 2, sw: 1.6 },
    { tag: 'path', d: 'M10 6.8V10m0 0L4.8 14m5.2-4 5.2 4M10 10v4.2', sw: 1.6, cap: 'round' },
    { tag: 'circle', cx: 4.5, cy: 15.2, r: 1.5, fill: true },
    { tag: 'circle', cx: 10, cy: 15.8, r: 1.5, fill: true },
    { tag: 'circle', cx: 15.5, cy: 15.2, r: 1.5, fill: true },
  ],
  deep_diver: [
    { tag: 'path', d: 'M10 3v13.5m0 0-3.5-3.5M10 16.5l3.5-3.5', sw: 1.7, cap: 'round', join: 'round' },
    { tag: 'path', d: 'M4.5 5.5h3M12.5 5.5h3M5.5 9.2h2M12.5 9.2h2', sw: 1.5, cap: 'round' },
  ],
  quick_draw: [
    { tag: 'path', d: 'M3.5 10h12m0 0-4-4m4 4-4 4', sw: 1.8, cap: 'round', join: 'round' },
    { tag: 'path', d: 'M3.5 6.5h3M3.5 13.5h3', sw: 1.5, cap: 'round' },
  ],
};

function renderPrimitive(p: SvgPrimitive, color: string): string {
  const fill = p.fill ? color : 'none';
  const stroke = p.fill ? '' : ` stroke="${color}" stroke-width="${p.sw ?? 1.6}"`;
  if (p.tag === 'path') {
    const cap = p.cap ? ` stroke-linecap="${p.cap}"` : '';
    const join = p.join ? ` stroke-linejoin="${p.join}"` : '';
    return `<path d="${p.d}" fill="${fill}"${stroke}${cap}${join}/>`;
  }
  if (p.tag === 'rect') {
    const rx = p.rx ? ` rx="${p.rx}"` : '';
    return `<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}"${rx} fill="${fill}"${stroke}/>`;
  }
  return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="${fill}"${stroke}/>`;
}

/** Shared static SVG string generator for Canvas poster & data-URL rendering. */
export function secondaryIconSVG(id: SecondaryIconId, color: string, size = 20): string {
  const shapes = SECONDARY_ICONS[id] ?? SECONDARY_ICONS.nerf;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="${size}" height="${size}">${shapes.map(s => renderPrimitive(s, color)).join('')}</svg>`;
}
