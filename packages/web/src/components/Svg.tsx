import { useMemo, useState } from 'react';
import { badgeSVG, badgeURL, emblemSVG, stickerURL, type EmblemColors } from '../lib/emblem';
import { SECONDARY_ICONS, type SecondaryIconId } from '../lib/icons';

export function Emblem({ code, motif, handle, size = 200, colors, className = '' }: { code: string; motif: string; handle?: string; size?: number; colors?: Partial<EmblemColors>; className?: string }) {
  const [failedCode, setFailedCode] = useState<string | null>(null);
  const fallback = failedCode === code;
  const svgHtml = useMemo(() => {
    if (!fallback) return '';
    const id = 'cg' + Math.random().toString(36).slice(2, 8);
    return emblemSVG(code, motif, colors, undefined, handle).replace(/id="cg"/g, `id="${id}"`).replace(/url\(#cg\)/g, `url(#${id})`)
      .replace(/id="ring"/g, `id="r${id}"`).replace(/href="#ring"/g, `href="#r${id}"`);
  }, [fallback, code, motif, handle, colors]);

  if (fallback) {
    return <span className={'emblem ' + className} style={{ width: size, height: size }} aria-hidden dangerouslySetInnerHTML={{ __html: svgHtml }} />;
  }
  return (
    <span className={'emblem ' + className} style={{ width: size, height: size }} aria-hidden>
      <img src={stickerURL(code)} alt="" width={size} height={size} draggable={false} decoding="async" onError={() => setFailedCode(code)} />
    </span>
  );
}
export function BadgeIcon({ motif, size = 56 }: { motif: string; size?: number }) {
  const [failedMotif, setFailedMotif] = useState<string | null>(null);
  const fallback = failedMotif === motif;
  const html = useMemo(() => (fallback ? badgeSVG(motif) : ''), [fallback, motif]);
  if (fallback) {
    return <span className="badge-icon" style={{ width: size, height: size }} aria-hidden dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return (
    <span className="badge-icon" style={{ width: size, height: size }} aria-hidden>
      <img src={badgeURL(motif)} alt="" width={size} height={size} draggable={false} decoding="async" onError={() => setFailedMotif(motif)} />
    </span>
  );
}

/** Decorative shared 20x20 line icon for meme cards and playstyles (paired with adjacent text). */
export function SecondaryIcon({ id, size = 16, className }: { id: SecondaryIconId; size?: number; className?: string }) {
  const shapes = SECONDARY_ICONS[id] ?? SECONDARY_ICONS.nerf;
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} className={className} aria-hidden focusable="false">
      {shapes.map((s, idx) => {
        if (s.tag === 'path') {
          return (
            <path
              key={idx}
              d={s.d}
              fill={s.fill ? 'currentColor' : 'none'}
              stroke={s.fill ? undefined : 'currentColor'}
              strokeWidth={s.fill ? undefined : (s.sw ?? 1.6)}
              strokeLinecap={s.cap}
              strokeLinejoin={s.join}
            />
          );
        }
        if (s.tag === 'rect') {
          return (
            <rect
              key={idx}
              x={s.x}
              y={s.y}
              width={s.width}
              height={s.height}
              rx={s.rx}
              fill={s.fill ? 'currentColor' : 'none'}
              stroke={s.fill ? undefined : 'currentColor'}
              strokeWidth={s.fill ? undefined : (s.sw ?? 1.6)}
            />
          );
        }
        return (
          <circle
            key={idx}
            cx={s.cx}
            cy={s.cy}
            r={s.r}
            fill={s.fill ? 'currentColor' : 'none'}
            stroke={s.fill ? undefined : 'currentColor'}
            strokeWidth={s.fill ? undefined : (s.sw ?? 1.6)}
          />
        );
      })}
    </svg>
  );
}
