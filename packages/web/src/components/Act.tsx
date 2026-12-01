import type { CSSProperties, ReactNode } from 'react';
import { useInView } from '../lib/hooks';

export const ACTS = [
  { n: 1, cn: '赛博开工日', en: 'DAY ONE' },
  { n: 2, cn: '显卡燃烧报告', en: 'THE BURN' },
  { n: 3, cn: '生物钟剧场', en: '7 × 24' },
  { n: 4, cn: '嘴硬心软鉴定', en: 'HUMAN × AI' },
  { n: 5, cn: '原声弹幕', en: 'DANMAKU' },
  { n: 6, cn: '死磕现场', en: 'ARSENAL' },
  { n: 7, cn: '病历确诊', en: 'DIAGNOSIS' },
  { n: 8, cn: '隐私台 · 导出', en: 'TAKE AWAY' },
];
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const I = (i: number) => ({ '--i': i }) as CSSProperties;

export function Act({ n, title, kicker, children, className = '', threshold = 0.15 }: { n: number; title: ReactNode; kicker?: ReactNode; children: ReactNode; className?: string; threshold?: number }) {
  const [ref, inV] = useInView<HTMLElement>(threshold);
  const meta = ACTS[n - 1];
  return (
    <section id={'act-' + n} className={`act act-${n} ${className}`} ref={ref} data-in={inV || undefined} aria-labelledby={'act-h-' + n}>
      <span className="act-ghost mono" aria-hidden>{pad2(n)}</span>
      <header className="act-head">
        <span className="tag rv">ACT {pad2(n)} / 08 · {meta.en}</span>
        <h2 id={'act-h-' + n} className="serif rv" style={I(1)}>{title}</h2>
        {kicker && <p className="act-kicker rv" style={I(2)}>{kicker}</p>}
      </header>
      {children}
    </section>
  );
}
