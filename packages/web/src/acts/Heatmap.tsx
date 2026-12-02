import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Act, I } from '../components/Act';
import { dateParts, int, pct } from '../lib/format';
import { detectNaEasterEgg, heatColor } from '../lib/heat';
import { useInView } from '../lib/hooks';
import { DAYS, hh, INTENT, modelDisplayName, slotLabel } from '../lib/labels';
import type { HeatmapStory, Report } from '../lib/types';

type Cell = { d: number; h: number };
const HOURS = Array.from({ length: 24 }, (_, h) => h);

export function Heatmap({ r, hideEasterEgg = false, hideAutomation = false }: { r: Report; hideEasterEgg?: boolean; hideAutomation?: boolean }) {
  const grid = r.heatmap_7x24;
  const max = Math.max(1, ...grid.flat());
  const stories = r.heatmap_stories;
  const [ref, seen] = useInView<HTMLDivElement>(0.35);
  const [active, setActive] = useState<number | null>(null);
  const [cardOpen, setCardOpen] = useState(true);
  const [hover, setHover] = useState<Cell | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cells = useRef(new Map<string, HTMLElement>());
  const [pos, setPos] = useState<{ x: number; y: number; side: 'l' | 'r'; ay: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const [wide, setWide] = useState(() => matchMedia('(min-width: 900px)').matches);

  // Default focus: the first story (usually `peak`) once the act is on screen.
  useEffect(() => {
    if (!seen || active !== null || !stories.length) return;
    const t = setTimeout(() => setActive(0), 900);
    return () => clearTimeout(t);
  }, [seen, active, stories.length]);
  useEffect(() => { if (active !== null && active >= stories.length) setActive(stories.length ? 0 : null); }, [stories.length, active]);

  useEffect(() => {
    const mq = matchMedia('(min-width: 900px)');
    const f = () => setWide(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);

  const story = active !== null ? stories[active] : null;
  const rel = useCallback((d: number, h: number) => {
    const el = cells.current.get(d + '-' + h), st = stage.current;
    if (!el || !st) return null;
    const a = el.getBoundingClientRect(), b = st.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, top: a.top - b.top, bottom: a.bottom - b.top, w: b.width };
  }, []);

  const card = useRef<HTMLDivElement>(null);
  const place = useCallback(() => {
    if (!story) return setPos(null);
    const el = cells.current.get(story.day + '-' + story.hour), st = stage.current;
    if (!el || !st) return;
    const a = el.getBoundingClientRect(), b = st.getBoundingClientRect();
    const W = 360, H = card.current?.offsetHeight ?? 250, gap = 16;
    // Open beside the cell (never below), so the capsules and facts stay visible.
    const right = a.right - b.left + gap + W <= b.width;
    const x = right ? a.right - b.left + gap : a.left - b.left - gap - W;
    const cy = a.top - b.top + a.height / 2;
    const y = Math.max(0, Math.min(b.height - H, cy - H / 2));
    setPos({ x: Math.max(0, x), y, side: right ? 'r' : 'l', ay: cy - y });
  }, [story]);
  useLayoutEffect(() => { place(); }, [place, wide, cardOpen]);
  useEffect(() => {
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [place]);

  useLayoutEffect(() => {
    if (!hover) return setTip(null);
    const p = rel(hover.d, hover.h);
    if (p) setTip({ x: Math.max(70, Math.min(p.w - 70, p.x)), y: p.top - 8 });
  }, [hover, rel]);

  const select = (i: number) => { setActive(i); setCardOpen(true); setHover(null); };
  const storyAt = (d: number, h: number) => stories.findIndex(s => s.day === d && s.hour === h);
  const night = r.night_owl_share;
  const lb = r.latest_build;
  const hv = hover ? grid[hover.d][hover.h] : 0;
  const hvIntent = hover ? r.heatmap_cell_intents[hover.d + '-' + hover.h] : undefined;
  const egg = hideEasterEgg ? null : detectNaEasterEgg(r);
  const auto = hideAutomation ? undefined : r.automation;
  const hasAuto = !!auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0;
  const sufficient = r.chat_style.sample_sufficient ?? r.chat_style.message_count >= 15;
  const hasHumanLate = grid.some(row => row.slice(0, 6).some(v => v > 0));
  const sleepVerdict = !hasAuto || !auto ? null
    : (auto.clock_flipped && r.chat_style.message_count >= 30 && auto.night_messages >= 5)
      ? {
          stamp: '替身',
          tag: '熬夜真伪鉴定 · 冤案平反',
          title: '差点被后台自动化冤成修仙党',
          body: `凌晨 00:00–06:00 亮灯的消息里，有 ${pct(auto.night_share)} 是后台自动化在值夜班（共 ${int(auto.night_messages)} 轮）。摘掉机器夜班后，你本人的作息其实是阳间人（混算夜间指数 ${Math.round(auto.mixed_clock_night * 100)}% → 真人 ${Math.round(r.builder_persona.axis_scores.clock_night * 100)}%）。`,
          tone: 'flipped'
        }
      : (sufficient && r.builder_persona.axis_scores.clock_night >= 0.5)
        ? {
            stamp: '真熬',
            tag: '熬夜真伪鉴定 · 实锤本人',
            title: '甩锅失败，这回真不是自动化的锅',
            body: (hasHumanLate
              ? '剥掉后台夜班后，凌晨 00:00–06:00 敲键盘的还是你本人。'
              : '剥掉后台任务后，深夜 22:00–24:00 还在跟终端死磕的还是你本人。')
              + (auto.night_messages > 0 ? `凌晨 00:00–06:00 后台也跑了 ${int(auto.night_messages)} 轮（占该时段 ${pct(auto.night_share)}），但即便全部摘掉，你的真人作息依然落在修仙区。` : ''),
            tone: 'real'
          }
        : (sufficient && !auto.clock_flipped && auto.mixed_clock_night < 0.5 && r.builder_persona.axis_scores.clock_night < 0.5 && auto.night_messages >= 5)
          ? {
              stamp: '托管',
              tag: '熬夜真伪鉴定 · 昼夜接力',
              title: '白天你亲自上场，后半夜交给自动化值班',
              body: `凌晨 00:00–06:00 后台替你跑了 ${int(auto.night_messages)} 轮（占凌晨亮灯 ${pct(auto.night_share)}），你本人作息稳稳留在阳间。`,
              tone: 'relay'
            }
          : null;

  return (
    <Act n={3} title={<>你的<span className="mark">赛博生物钟</span></>} kicker="每个格子都是你在这个钟点发出的消息量。越亮的地方，头发掉得越凶。" threshold={0.1}>
      <div className={'heat' + (seen ? ' go' : '') + (story ? ' spot' : '')} ref={ref}>
        <div className="heat-stage" ref={stage} onMouseLeave={() => setHover(null)}>
          <div className="heat-grid" role="grid" aria-label="7×24 作息热力图">
            <span className="heat-corner" />
            {HOURS.map(h => <span key={h} className={'heat-hx mono' + (h % 3 ? ' minor' : '')}>{String(h).padStart(2, '0')}</span>)}
            {grid.map((row, d) => (
              <Row key={d} d={d} row={row} max={max} r={r} story={story} hover={hover}
                storyAt={storyAt} setHover={setHover} select={select} cells={cells.current} />
            ))}
          </div>
          <span className="heat-night mono" aria-hidden>修仙区<span className="hide-m"> 02:00–05:30</span></span>

          {tip && hover && hv > 0 && (
            <div className="heat-tip mono" style={{ left: tip.x, top: tip.y }} role="tooltip">
              {DAYS[hover.d]} {hh(hover.h)} · {int(hv)} 条消息{hvIntent && <> · 高频动作：<b>{INTENT[hvIntent]}</b></>}
            </div>
          )}

          {story && cardOpen && (
            <Theater s={story} key={active} onClose={() => setCardOpen(false)} cardRef={card}
              style={wide ? (pos ? { left: pos.x, top: pos.y, '--ay': pos.ay + 'px' } as React.CSSProperties : { visibility: 'hidden' }) : undefined}
              side={pos?.side ?? 'r'} floating={wide} />
          )}
        </div>

        {stories.length > 0 && (
          <div className="caps" role="tablist" aria-label="高光时刻">
            {stories.map((s, i) => {
              const l = slotLabel(s.slot_type, s.day);
              return (
                <button key={s.slot_type} role="tab" aria-selected={active === i} className={'cap' + (active === i ? ' on' : '')} onClick={() => select(i)}>
                  <span>{l.emoji}</span><b>{l.label}</b><span className="mono">{DAYS[s.day]} {hh(s.hour)}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="heat-facts">
          <div className="fact rv" style={I(1)}>
            <span className="tag">凌晨 02:00–05:30</span>
            <b className="mono">{pct(night, 1)}</b>
            <p>的消息发在这个时段。{night >= 0.12 ? '修仙界钉子户，月亮下班你都没下班。' : night >= 0.03 ? '偶尔半夜诈尸干活，第二天全靠冰美式吊命。' : '阳间作息楷模，凌晨基本放过了 AI。'}</p>
          </div>
          {lb && (
            <div className="fact rv" style={I(2)}>
              <span className="tag">全年最晚收工</span>
              <b className="mono">{dateParts(lb.date).m}.{String(dateParts(lb.date).d).padStart(2, '0')} {lb.time}</b>
              <p>{lb.model ? <>陪你熬到最后的是 <b>{modelDisplayName(lb.model)}</b>。</> : '那一刻终端还亮着。'}{Number(lb.time.slice(0, 2)) < 6 ? '外面天都快亮了，还在跟终端死磕。' : ''}</p>
            </div>
          )}
          {story === null && !stories.length && <p className="mute">这份报告没有高光时段数据。</p>}
        </div>

        {sleepVerdict && (
          <aside className={'heat-egg sleep-check ' + sleepVerdict.tone + ' rv'} style={I(3)} aria-label="熬夜真伪鉴定">
            <span className="egg-stamp serif" aria-hidden>{sleepVerdict.stamp}</span>
            <div className="egg-body">
              <span className="tag">{sleepVerdict.tag}</span>
              <h3 className="serif">{sleepVerdict.title}</h3>
              <p>{sleepVerdict.body}</p>
            </div>
          </aside>
        )}

        {egg && (
          <aside className="heat-egg rv" style={I(3)} aria-label="时区彩蛋">
            <span className="egg-stamp serif" aria-hidden>抓包</span>
            <div className="egg-body">
              <span className="tag">时区测谎仪 · 彩蛋触发</span>
              <h3 className="serif">{egg.message}</h3>
              <p>
                {egg.kind === 'inverted_clock' ? (
                  <>系统挂着 <code className="mono">{egg.reported_timezone}</code>，但热力图里当地正午几乎熄火、一到北京时间白天就全线亮灯——为了顺滑用 Claude 切了北美时区对吧？采集时加上 <code className="mono">--timezone Asia/Shanghai</code> 就能还原真实生物钟。</>
                ) : (
                  <>本机浏览器还挂着 <code className="mono">{egg.system_timezone}</code>，报告却老老实实切回了 <code className="mono">{egg.reported_timezone}</code>——为了顺滑用 Claude 切了北美时区对吧？这回已按北京时间给你还原真实生物钟。</>
                )}
              </p>
            </div>
          </aside>
        )}
      </div>
    </Act>
  );
}

function Row({ d, row, max, r, story, hover, storyAt, setHover, select, cells }: {
  d: number; row: number[]; max: number; r: Report; story: HeatmapStory | null; hover: Cell | null;
  storyAt: (d: number, h: number) => number; setHover: (c: Cell | null) => void; select: (i: number) => void; cells: Map<string, HTMLElement>;
}) {
  return (
    <>
      <span className={'heat-dy' + (d >= 5 ? ' wk' : '')}>{DAYS[d]}</span>
      {row.map((v, h) => {
        const si = storyAt(d, h);
        const isActive = !!story && story.day === d && story.hour === h;
        const isHover = hover?.d === d && hover?.h === h;
        const cls = 'cell' + (v ? ' on' : '') + (si >= 0 ? ' anchor' : '') + (isActive ? ' active' : '') + (isHover ? ' hov' : '');
        const style = { '--c': v ? heatColor(v / max) : undefined, '--w': (d + h * 0.6) * 22 + 'ms' } as React.CSSProperties;
        const label = `${DAYS[d]} ${hh(h)}，${v} 条消息` + (r.heatmap_cell_intents[d + '-' + h] ? '，高频动作 ' + INTENT[r.heatmap_cell_intents[d + '-' + h]] : '');
        const setRef = (el: HTMLElement | null) => { if (el) cells.set(d + '-' + h, el); };
        if (!v) return <span key={h} ref={setRef} className={cls} style={style} aria-hidden />;
        return (
          <button key={h} ref={setRef} className={cls} style={style} aria-label={label}
            onMouseEnter={() => setHover({ d, h })} onFocus={() => setHover({ d, h })} onBlur={() => setHover(null)}
            onClick={() => (si >= 0 ? select(si) : setHover({ d, h }))}>
            {si >= 0 && <i className="cell-emoji" aria-hidden>{slotLabel(r.heatmap_stories[si].slot_type, d).emoji}</i>}
          </button>
        );
      })}
    </>
  );
}

function Theater({ s, onClose, style, side, floating, cardRef }: { s: HeatmapStory; onClose: () => void; style?: React.CSSProperties; side: 'l' | 'r'; floating: boolean; cardRef: React.RefObject<HTMLDivElement | null> }) {
  const l = slotLabel(s.slot_type, s.day);
  return (
    <div ref={cardRef} className={'theater' + (floating ? ' float side-' + side : '')} style={style} role="region" aria-live="polite" aria-label="时段原声剧场">
      <div className="th-top">
        <span className="th-slot">{l.emoji} {l.label}</span>
        <button className="th-x" onClick={onClose} aria-label="收起">×</button>
      </div>
      <div className="th-time mono">{DAYS[s.day]} <b>{hh(s.hour)}</b></div>
      <div className="th-meta">
        <span><b className="mono">{int(s.count)}</b> 条消息</span>
        {s.top_intent && <span>主攻：<b>{INTENT[s.top_intent]}</b></span>}
      </div>
      {s.quote && (
        <div className="wx">
          <span className="wx-bubble">{s.quote}</span>
          <span className="wx-av">你</span>
        </div>
      )}
      <p className="th-cap"><span>批注</span>{s.caption}</p>
    </div>
  );
}
