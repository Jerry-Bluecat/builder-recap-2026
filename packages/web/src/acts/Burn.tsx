import { useState } from 'react';
import { Act, I } from '../components/Act';
import { certNo, cn, cnText, int, pct, usd } from '../lib/format';
import { useCount, useInView } from '../lib/hooks';
import { CAMP, modelColor, modelDisplayName, modelShort } from '../lib/labels';
import type { Camp, Report } from '../lib/types';

export const CAMP_COLOR: Record<Camp, string> = {
  claude: '#ff7b3a', codex: '#8fd3ff', antigravity: '#a497ff', 'gemini-cli': '#5eead4',
  dsh: '#d4ff3f', pi: '#38bdf8', kimi: '#f472b6', opencode: '#fbbf24', goose: '#fb7185',
  codebuddy: '#34d399', workbuddy: '#c084fc', qoder: '#facc15', other: '#8d8576',
};

export function Burn({ r, hideUsd = false }: { r: Report; hideUsd?: boolean }) {
  const [ref, run] = useInView<HTMLDivElement>(0.3);
  const total = useCount(r.total_tokens, run, 1800);
  const big = cn(total);
  const flag = r.flagship_token_share;

  return (
    <Act n={2} title="显卡燃烧报告" kicker="这一年给云厂和显卡贡献了多少电费，账单都在这儿。">
      <div className="burn" ref={ref}>
        <div className="burn-main">
          <span className="tag rv">全年烧掉的 Token</span>
          <div className="burn-num rv" style={I(1)}>
            <b className="mono">{big.value}</b>
            {big.unit && <span className="serif">{big.unit}</span>}
          </div>
          <p className="burn-exact mono rv" style={I(2)}>= {int(r.total_tokens)} tokens</p>
          <div className="flag rv" style={I(3)}>
            <Gauge v={run ? flag : 0} />
            <div>
              <span className="tag">只吃细糠率</span>
              <b className="serif">{pct(flag)}</b>
              <p>{flag >= 0.7 ? '旗舰模型包圆了大半，便宜模型看都不看一眼' : flag >= 0.4 ? `旗舰模型吃掉 ${pct(flag)}，细糠粗粮混着造` : '大部分活交给了省钱模型，赛博持家第一名'}</p>
            </div>
          </div>
        </div>
        <Receipt r={r} hideUsd={hideUsd} />
      </div>
      <Months r={r} run={run} />
    </Act>
  );
}

function Gauge({ v }: { v: number }) {
  const R = 42, C = Math.PI * R;
  return (
    <svg className="gauge" viewBox="0 0 100 56" aria-hidden>
      <path d="M8 50 A42 42 0 0 1 92 50" fill="none" stroke="var(--ink4)" strokeWidth="9" strokeLinecap="round" />
      <path d="M8 50 A42 42 0 0 1 92 50" fill="none" stroke="var(--lime)" strokeWidth="9" strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - v)} style={{ transition: 'stroke-dashoffset 1.6s var(--ease) .3s' }} />
    </svg>
  );
}

function Receipt({ r, hideUsd }: { r: Report; hideUsd: boolean }) {
  const seed = certNo(r.generated_at);
  const bars = Array.from({ length: 46 }, (_, i) => ((parseInt(seed, 16) >> (i % 20)) ^ (i * 7)) % 4 + 1);
  return (
    <div className="receipt rv" style={I(2)}>
      <div className="receipt-paper">
        <p className="receipt-title serif">显卡燃烧小票</p>
        <p className="receipt-sub mono">BUILDER RECAP · {r.year} · No.{seed}</p>
        <hr />
        <Line k="实测 Token" v={int(r.observed_tokens)} />
        {r.recovered_tokens > 0 && <Line k="历史缓存补差" v={'+' + int(r.recovered_tokens)} />}
        <hr />
        <Line k="合计" v={int(r.total_tokens)} strong />
        <Line k="旗舰模型占比" v={pct(r.flagship_token_share, 1)} />
        <Line k="对话场次" v={int(r.total_sessions)} />
        <hr />
        <Line k="折合 API 标价" v={hideUsd ? '已打码' : usd(r.estimated_usd)} big />
        <Line k="计价口径" v={r.pricing_version} />
        <p className="receipt-note">{hideUsd ? '* 等值金额已在隐私台打码隐藏' : '* 按公开 API 标价估算，不等于你的真实账单'}</p>
        <div className="barcode" aria-hidden>{bars.map((w, i) => <i key={i} style={{ width: w }} />)}</div>
        <p className="receipt-foot mono">谢谢惠顾 · 明年接着烧</p>
      </div>
    </div>
  );
}
const Line = ({ k, v, strong, big }: { k: string; v: string; strong?: boolean; big?: boolean }) => (
  <div className={'rline' + (strong ? ' strong' : '') + (big ? ' big' : '')}><span>{k}</span><i /><b className="mono">{v}</b></div>
);

function Months({ r, run }: { r: Report; run: boolean }) {
  const ms = [...r.months].sort((a, b) => a.month - b.month);
  const max = Math.max(1, ...ms.map(m => m.tokens));
  const peak = ms.reduce((a, b) => (b.tokens > a.tokens ? b : a), ms[0]);
  const [hover, setHover] = useState<number | null>(null);
  const hasModel = ms.some(m => m.tokens > 0 && m.top_model);
  const legendItems = hasModel
    ? [...new Set(ms.filter(m => m.tokens > 0 && m.top_model).map(m => m.top_model!))].map(m => ({ key: m, label: modelDisplayName(m), color: modelColor(m) }))
    : [...new Set(ms.filter(m => m.tokens > 0).map(m => m.top_camp))].map(c => ({ key: c, label: CAMP[c] + '主力', color: CAMP_COLOR[c] }));
  const h = hover != null ? ms[hover] : null;
  const barColor = (m: Report['months'][number]) => (hasModel && m.top_model ? modelColor(m.top_model) : CAMP_COLOR[m.top_camp]);
  const barLead = (m: Report['months'][number]) => (m.top_model ? `主力模型 ${modelDisplayName(m.top_model)}` : `${CAMP[m.top_camp]}主力`);

  return (
    <div className="months rv" style={I(3)}>
      <div className="months-head">
        <b className="serif">逐月烧了多少{hasModel && <small className="mute"> · 按当月主力模型上色</small>}</b>
        <span className="months-legend">{legendItems.map(it => <span key={it.key}><i style={{ background: it.color }} />{it.label}</span>)}</span>
      </div>
      <div className="months-chart" onMouseLeave={() => setHover(null)}>
        {ms.map((m, i) => (
          <button key={m.month} className={'mbar' + (m === peak && m.tokens ? ' peak' : '') + (hover === i ? ' on' : '')}
            onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)}
            aria-label={`${m.month} 月 ${cnText(m.tokens)} Token，${m.sessions} 场，${barLead(m)}`}>
            <span className="mbar-fill" style={{ height: run ? Math.max(m.tokens ? 2 : 0, (m.tokens / max) * 100) + '%' : 0, background: barColor(m), transitionDelay: i * 50 + 'ms' }}>
              {m === peak && m.tokens > 0 && <em className="mono">峰值 {cnText(m.tokens)}</em>}
            </span>
            <span className="mbar-foot">
              <span className="mbar-x mono">{m.month}月</span>
              {hasModel && m.tokens > 0 && m.top_model && <span className="mbar-m mono" title={modelDisplayName(m.top_model)}>{modelShort(m.top_model)}</span>}
            </span>
          </button>
        ))}
      </div>
      <p className="months-tip mono" aria-live="polite">
        {h
          ? `${h.month} 月 · ${int(h.tokens)} Token · ${h.sessions} 场对话 · ${barLead(h)}`
          : `火力最猛的是 ${peak.month} 月：干掉 ${cnText(peak.tokens)} Token、${peak.sessions} 场对话${peak.top_model ? `，当月扛把子是 ${modelDisplayName(peak.top_model)}` : ''}`}
      </p>
      {r.recovered_tokens > 0 && (
        <p className="months-note">柱图只算实测 {int(r.observed_tokens)}；另有 <b className="mono">{int(r.recovered_tokens)}</b> 为 Claude 历史缓存补差，不归入月度柱图，两者相加正好是合计 {int(r.total_tokens)}。</p>
      )}
    </div>
  );
}
