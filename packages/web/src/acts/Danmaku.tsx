import { useMemo } from 'react';
import { Act, I } from '../components/Act';
import { int, pct } from '../lib/format';
import type { Report } from '../lib/types';

const LANES = 6;
const TONES = ['', 'lime', '', 'red', '', 'wx', 'big', ''];

export function Danmaku({ r }: { r: Report }) {
  const cs = r.chat_style;
  const lines = useMemo(() => {
    const all = [...(cs.bubbles ?? []), ...r.heatmap_stories.map(s => s.quote).filter((q): q is string => !!q)];
    return [...new Set(all.map(s => s.trim()).filter(Boolean))];
  }, [cs.bubbles, r.heatmap_stories]);

  // Each lane runs at its own constant speed with evenly spaced items, so lines never pile onto each other.
  const flights = useMemo(() => {
    if (!lines.length) return [];
    const out: { text: string; lane: number; delay: number; dur: number; tone: string }[] = [];
    const perLane = 3;
    for (let lane = 0; lane < LANES; lane++) {
      const dur = 15 + ((lane * 7) % 6) * 1.6;
      for (let k = 0; k < perLane; k++) {
        const i = lane * perLane + k;
        out.push({ text: lines[(lane * 2 + k * 3) % lines.length], lane, dur, delay: -((k / perLane) * dur + lane * 1.9), tone: TONES[i % TONES.length] });
      }
    }
    return out;
  }, [lines]);

  return (
    <Act n={5} title={<>{r.year} 年度<span className="mark">口头禅</span></>} kicker="飘过去的都是你今年亲口甩给 AI 的原话（已在本机脱敏，放心看）。">
      <div className="dm rv" style={I(2)}>
        <div className="dm-stage" aria-hidden={!lines.length}>
          {flights.map((f, i) => (
            <span key={i} className={'dm-item ' + f.tone} style={{ top: `calc(${f.lane} * (100% / ${LANES}) + 8px)`, animationDelay: f.delay + 's', animationDuration: f.dur + 's' }}>
              {f.text}
            </span>
          ))}
          {!lines.length && <p className="dm-empty">原声还没提炼。让 Agent 按 start.md 第 4 步补上 bubbles，这里就会飘满你的口头禅。</p>}
          <span className="dm-live mono"><i />弹幕 {lines.length ? 'ON' : 'OFF'}</span>
        </div>
        {cs.summary && (
          <figure className="dm-letter">
            <figcaption className="tag">AI 趁你不在偷偷写的评语</figcaption>
            <blockquote className="serif">{cs.summary}</blockquote>
          </figure>
        )}
      </div>
      {lines.length > 0 && (
        <ul className="dm-list rv" style={I(3)} aria-label="你的原声">
          {lines.map(l => <li key={l}>{l}</li>)}
        </ul>
      )}
      <div className="dm-stats">
        <Stat k="条消息" v={int(cs.message_count)} d="今年全塞给了 AI" i={1} />
        <Stat k="字 / 句" v={int(cs.avg_chars)} d={cs.median_chars !== undefined && cs.median_chars > 0 && cs.avg_chars >= cs.median_chars * 2 ? `平时中位 ${int(cs.median_chars)} 字，偶尔整篇投喂` : cs.avg_chars <= 15 ? '打字像发电报，惜字如金' : cs.avg_chars <= 40 ? '字数拿捏得刚好' : '张嘴就是小作文'} i={2} />
        <Stat k="是短句" v={pct(cs.short_share)} d="能省一字绝不多敲" i={3} />
        <Stat k="是问句" v={pct(cs.question_share)} d={cs.question_share >= 0.25 ? '赛博十万个为什么' : '少问为什么，直接下命令'} i={4} />
        <Stat k="夹着英文" v={pct(cs.english_share)} d={cs.english_share >= 0.2 ? '外企风中英无缝切' : '纯血中文输出'} i={5} />
      </div>
    </Act>
  );
}
const Stat = ({ k, v, d, i }: { k: string; v: string; d: string; i: number }) => (
  <div className="dstat rv" style={I(i)}><b className="mono">{v}</b><span>{k}</span><i>{d}</i></div>
);
