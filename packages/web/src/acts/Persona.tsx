import { useState } from 'react';
import { Act, I } from '../components/Act';
import { BadgeIcon, Emblem, SecondaryIcon } from '../components/Svg';
import { catalog, isLowSample, personaOf } from '../lib/data';
import { visiblePlaystyle } from '../lib/draft';
import { useInView } from '../lib/hooks';
import { PLAYSTYLE } from '../lib/labels';
import { orderBadgesForDisplay } from '../lib/memes';
import type { Persona as P, PersonaDetail, Report } from '../lib/types';

const POLES = catalog.axes;
const AXES = [
  { key: 'clock_night', axis: 'clock', l: 'D', r: 'N', idx: 0 },
  { key: 'prompting_verbose', axis: 'prompting', l: 'B', r: 'V', idx: 1 },
  { key: 'temperament_roast', axis: 'temperament', l: 'P', r: 'R', idx: 2 },
] as const;
const pole = (axis: string, l: string) => POLES[axis].poles[l] as { name: string; short: string; en: string };

export function Persona({ r, detail, hideAutomation = false }: { r: Report; detail: PersonaDetail; hideAutomation?: boolean }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  const [flip, setFlip] = useState(false);
  const bp = r.builder_persona;
  const p = detail.primary, s = detail.secondary;
  const partner = personaOf(p.best_partner), nemesis = personaOf(p.nemesis);
  const conf = Math.round(bp.confidence * 100);
  const insufficient = isLowSample(r);
  const psId = visiblePlaystyle(r, hideAutomation);
  const playstyle = psId ? PLAYSTYLE[psId] : null;
  const displayBadges = orderBadgesForDisplay(detail.badges);
  const weak = new Set(bp.weak_axes ?? []);

  if (insufficient) {
    const auto = hideAutomation ? undefined : r.automation;
    return (
      <Act n={7} title={<>确诊暂缓：<span className="mark">真人样本不足</span></>} kicker="24 型人格只依据你的真人互动计算。当前真人发言太少，暂不硬贴确诊单。" className="persona-act">
        <div className="persona-insufficient rv" style={I(1)} ref={ref}>
          <span className="tag">样本门槛 · 至少需要 15 条真人有效发言</span>
          <h3 className="serif">这份报告以账单与后台统计为主</h3>
          <p>
            本年度共识别到 <b className="mono">{r.chat_style.message_count}</b> 条真人有效发言
            {auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0
              ? `，另有 ${auto.auto_only_sessions} 场纯后台自动化会话（${auto.messages} 轮任务）已单独拆账，不冒充你的个人性格。`
              : '，不足以稳定判断作息、话量、脾气与战法四条轴。'}
            多亲自聊上几轮再回来，就能解锁完整 24 型人格病历。
          </p>
        </div>

        <div className="badges rv" style={I(2)}>
          <b className="serif badges-h">解锁徽章 <span className="mono mute">{detail.badges.length} / {catalog.badges.length}</span></b>
          {displayBadges.length ? (
            <ul>
              {displayBadges.map((b, k) => (
                <li key={b.id} style={I(k)} className="badge">
                  <BadgeIcon motif={b.visual_motif} size={62} />
                  <div><b>{b.name}</b><p>{b.desc}</p></div>
                </li>
              ))}
            </ul>
          ) : <p className="mute">今年一枚稀有徽章都没解锁。明年整点狠活。</p>}
        </div>
      </Act>
    );
  }

  return (
    <Act n={7} title={<>确诊结果：<span className="mark red">{p.title}</span></>} kicker="按作息、话量、脾气、活法四条确诊轴，给你开出了 2026 年度 AI Builder 病历确诊单。" className="persona-act">
      <div className="verdict" ref={ref}>
        <div className="pcard-wrap rv" style={I(1)}>
          <div className={'pcard' + (flip ? ' flipped' : '')}>
            <div className="pface front" aria-hidden={flip}>
              <div className="pc-top mono"><span>AI BUILDER 病历确诊单 · 24 型</span><span>确诊度 <b>{conf}%</b></span></div>
              <Emblem code={p.code} handle={p.handle} motif={p.visual_motif} size={200} className="pc-emblem" />
              <div className="pc-handle mono" data-long={p.handle.length >= 5 ? '1' : undefined}>{p.handle}</div>
              <h3 className="serif pc-title">{p.title}</h3>
              <p className="pc-sub">{p.subtitle}</p>
              <div className="pc-chips">{p.keywords.map(k => <span key={k} className="chip">#{k}</span>)}</div>
              <p className="pc-rare">✦ {p.rarity_flavor}</p>
              <span className={'seal serif' + (seen ? ' slam' : '')} aria-hidden>已确诊</span>
            </div>
            <div className="pface back" aria-hidden={!flip}>
              <div className="pc-top mono"><span>隐藏症状 · 副型</span><span>{s.handle}</span></div>
              <Emblem code={s.code} handle={s.handle} motif={s.visual_motif} size={150} className="pc-emblem" />
              <p className="tag">熬过头或状态不对的时候，你会切成</p>
              <div className="pc-handle sm mono" data-long={s.handle.length >= 5 ? '1' : undefined}>{s.handle}</div>
              <h3 className="serif pc-title">{s.title}</h3>
              <p className="pc-sub">{s.subtitle}</p>
              <div className="pc-chips">{s.keywords.map(k => <span key={k} className="chip">#{k}</span>)}</div>
              <div className="ai-say small"><span className="ai-av mono">AI</span><p>{s.ai_pov}</p></div>
            </div>
          </div>
          <button className="btn ghost sm flip-btn" onClick={() => setFlip(v => !v)}>{flip ? '↺ 翻回主确诊' : '↻ 翻面看隐藏症状'} <span className="k">{flip ? p.handle : s.handle}</span></button>
        </div>

        <div className="verdict-side">
          <div className="axes rv" style={I(2)}>
            {AXES.map(a => {
              const v = bp.axis_scores[a.key];
              const left = bp.primary_code[a.idx] === a.l;
              const win = left ? a.l : a.r;
              return (
                <div key={a.key} className="axis">
                  <div className="axis-lab">
                    <span className={left ? 'win' : ''}>{pole(a.axis, a.l).name}</span>
                    <em>{POLES[a.axis].label}</em>
                    <span className={!left ? 'win' : ''}>{pole(a.axis, a.r).name}</span>
                  </div>
                  <div className={'axis-track ' + (left ? 'l' : 'r')}>
                    <i className="axis-fill" style={{ left: seen ? (left ? v * 100 : 50) + '%' : '50%', width: seen ? Math.abs(v - 0.5) * 100 + '%' : 0 }} />
                    <b className="axis-dot" style={{ left: (seen ? v : 0.5) * 100 + '%' }} />
                  </div>
                  <div className="axis-pct mono">
                    {Math.round(Math.max(v, 1 - v) * 100)}% {pole(a.axis, win).short}
                    {a.axis === 'temperament' && weak.has('temperament') && <span className="axis-weak"> · 情绪克制，偏中性</span>}
                  </div>
                </div>
              );
            })}
            <Craft r={r} seen={seen} weak={weak.has('craft')} />
          </div>

          {playstyle && psId && (
            <div className="playstyle-card rv" style={I(2)}>
              <div className="ps-head">
                <span className="tag">实操流派 · {playstyle.tag}</span>
                <b className="serif ps-name"><span className="ps-ico-box" aria-hidden><SecondaryIcon id={psId} size={17} /></span>{playstyle.name}</b>
              </div>
              <p>{playstyle.roast}</p>
            </div>
          )}

          <div className="roast rv" style={I(3)}>
            <span className="tag">临床画像</span>
            <p>{p.roast_bio}</p>
          </div>
          <div className="ai-say rv" style={I(4)}>
            <span className="ai-av mono">AI</span>
            <div><span className="tag">AI 背后的吐槽</span><p>{p.ai_pov}</p></div>
          </div>

          <div className="duo rv" style={I(5)}>
            <Mate kind="最佳发版搭子" p={partner} />
            <span className="duo-vs serif">VS</span>
            <Mate kind="工位天敌" p={nemesis} enemy />
          </div>
        </div>
      </div>

      <div className="badges rv" style={I(2)}>
        <b className="serif badges-h">解锁徽章 <span className="mono mute">{displayBadges.length} / {catalog.badges.length}</span></b>
        {displayBadges.length ? (
          <ul>
            {displayBadges.map((b, k) => (
              <li key={b.id} style={I(k)} className="badge">
                <BadgeIcon motif={b.visual_motif} size={62} />
                <div><b>{b.name}</b><p>{b.desc}</p></div>
              </li>
            ))}
          </ul>
        ) : <p className="mute">今年一枚稀有徽章都没解锁。明年整点狠活。</p>}
      </div>
    </Act>
  );
}

function Craft({ r, seen, weak }: { r: Report; seen: boolean; weak?: boolean }) {
  const a = r.builder_persona.axis_scores;
  const sum = a.craft_a + a.craft_f + a.craft_x || 1;
  const parts = [
    { k: 'A', v: a.craft_a / sum }, { k: 'F', v: a.craft_f / sum }, { k: 'X', v: a.craft_x / sum },
  ];
  const win = r.builder_persona.primary_code[3];
  return (
    <div className="axis craft">
      <div className="axis-lab"><span>{POLES.craft.label}</span><em>{weak ? '战法证据偏少' : '三选一'}</em><span /></div>
      <div className="craft-track">
        {parts.map(p => (
          <i key={p.k} className={p.k === win ? 'win' : ''} style={{ flexGrow: seen ? p.v : 1 }}>
            <span>{pole('craft', p.k).name}</span><em className="mono">{Math.round(p.v * 100)}%</em>
          </i>
        ))}
      </div>
    </div>
  );
}

const ENEMY = { accent: '#ff4b2b', glow: '#ff9a7a' };
function Mate({ kind, p, enemy }: { kind: string; p: P; enemy?: boolean }) {
  return (
    <div className={'mate' + (enemy ? ' enemy' : '')}>
      <span className="tag">{kind}</span>
      <Emblem code={p.code} handle={p.handle} motif={p.visual_motif} size={64} colors={enemy ? ENEMY : undefined} />
      <b className="mono">{p.handle}</b>
      <span className="mate-t">{p.title}</span>
    </div>
  );
}
