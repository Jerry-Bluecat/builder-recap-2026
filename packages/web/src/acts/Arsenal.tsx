import { useState } from 'react';
import { Act, I } from '../components/Act';
import { cnText, int, pct } from '../lib/format';
import { useInView } from '../lib/hooks';
import { campOfFamily, MODEL_ARCHETYPE, modelColor, modelDisplayName, STACK_PATTERN, TOOL_BUCKETS } from '../lib/labels';
import { selectMemeAlerts, type MemeAlertIcon } from '../lib/memes';
import type { ModelCampId, ModelCampInsight, Report } from '../lib/types';

const TOOL_COLORS = ['#ff7b3a', '#d4ff3f', '#ff4b2b', '#8fd3ff', '#a497ff', '#8d8576'];
const CRAFT_TAG = { A: '主打画架构', F: '主打赶上线', X: '主打填大坑' } as const;

function CampIcon({ camp }: { camp: ModelCampId }) {
  switch (camp) {
    case 'claude':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M3 4.5C3 3.7 3.7 3 4.5 3h11C16.3 3 17 3.7 17 4.5v7c0 .8-.7 1.5-1.5 1.5H9l-3.5 3v-3H4.5C3.7 13 3 12.3 3 11.5v-7Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="M7 8h6M7 10.5h3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;
    case 'codex':
      return <svg viewBox="0 0 20 20" aria-hidden><rect x="2.5" y="3.5" width="15" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M6 8.5l2.5 2-2.5 2M10.5 12.5H14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case 'gemini':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M10 2.2L12.1 7.9 17.8 10 12.1 12.1 10 17.8 7.9 12.1 2.2 10 7.9 7.9Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
    case 'deepseek':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M3 12.5c1.5-4.5 5.5-7 9.5-5.5 2 .8 3.2 2.4 4.5 2.5-.8 2.2-2.2 3.8-4.5 4.3-2.5.6-6.2.4-9.5-1.3Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="11.5" cy="9.5" r="1" fill="currentColor" /></svg>;
    case 'kimi':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M14.8 12.7A6.5 6.5 0 0 1 7.3 5.2a6.5 6.5 0 1 0 7.5 7.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>;
    case 'qwen':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M11 2.5L4.5 11H10l-1 6.5L15.5 9H10l1-6.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
    case 'glm':
      return <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M10 6.5V10l2.8 1.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case 'minimax':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M10 2.5L17 10l-7 7.5L3 10l7-7.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><circle cx="10" cy="10" r="2" fill="currentColor" /></svg>;
    case 'grok':
      return <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M4.5 15.5L15.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
    default:
      return <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M10 7v6M7 10h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
  }
}

function MemeCardIcon({ icon }: { icon: MemeAlertIcon }) {
  switch (icon) {
    case 'meter':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M3.5 14a6.5 6.5 0 1 1 13 0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><path d="M10 14l3.8-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><circle cx="10" cy="14" r="1.4" fill="currentColor" /></svg>;
    case 'daemon':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M15.8 10a5.8 5.8 0 1 1-1.7-4.1" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><path d="M14.2 3.5v3h-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="10" cy="10" r="1.6" fill="currentColor" /></svg>;
    case 'copy':
      return <svg viewBox="0 0 20 20" aria-hidden><rect x="2.5" y="4.5" width="7.5" height="9" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="10" y="6.5" width="7.5" height="9" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
    case 'scalpel':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M15.5 3.5L7 12l-3 4.5L8.5 15l8-8.5-1-3Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
    case 'crown':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M3 14.5L4.5 6.5 8 10l2-4.5L12 10l3.5-3.5 1.5 8H3Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
    case 'knock':
      return <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8.3 8.2a1.8 1.8 0 1 1 2.7 1.5c-.7.4-1 .8-1 1.6M10 13.8h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;
    case 'regex':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M10 3L17.5 16H2.5L10 3Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="M10 8v3.6M10 13.8h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
    case 'shield':
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M10 2.5l6 2.4v4.7c0 3.7-2.5 6.4-6 7.9-3.5-1.5-6-4.2-6-7.9V4.9l6-2.4Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M7.3 10.2l1.9 1.9 3.7-3.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    default:
      return <svg viewBox="0 0 20 20" aria-hidden><path d="M3 14.5l4-4 3 2.5 6.5-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /><path d="M13.5 6h3v3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
}

function ModelMemeAlert({ camp, text, compact }: { camp: ModelCampId; text?: string; compact?: boolean }) {
  const meta = MODEL_ARCHETYPE[camp];
  return (
    <span className={'meme-alert' + (compact ? ' compact' : '') + ' camp-' + camp} style={{ '--mc': meta.color } as React.CSSProperties}>
      <CampIcon camp={camp} />
      <span className="mono">{text ?? meta.alert}</span>
    </span>
  );
}

function campDynamicAlert(c: ModelCampInsight, msgShare: number, hideAutomation = false): string {
  const meta = MODEL_ARCHETYPE[c.camp];
  if (c.camp === 'claude') {
    if (c.swear_count >= 1) return `frustration_regex 命中 · 挨骂 ${int(c.swear_count)} 处`;
    if (c.human_messages >= 10 && c.polite_count / c.human_messages >= 0.15) return `“You're right to be angry.” · 礼貌率 ${pct(c.polite_count / c.human_messages)}`;
    if (msgShare - c.token_share >= 0.08 && c.human_messages >= 15) return `贵脑子主控 · ${pct(c.token_share)} 算力接 ${pct(msgShare)} 真人对话`;
  }
  if (!hideAutomation && c.camp === 'codex' && c.auto_token_share >= 0.4) return `后台算力引擎 · ${pct(c.auto_token_share)} 算力在后台跑`;
  if (c.camp === 'gemini' && c.swear_count >= 1) return `把「哈基米」逼急 · 挨骂 ${int(c.swear_count)} 处`;
  if (!hideAutomation && c.camp === 'deepseek' && c.auto_token_share >= 0.2) return `廉价子代理引擎 · 后台占 ${pct(c.auto_token_share)}`;
  if (msgShare >= 0.45 && c.human_messages >= 15) return `高频主驾 · 承接全年 ${pct(msgShare)} 真人互动`;
  return meta.alert;
}

export function Arsenal({ r, hideAutomation = false }: { r: Report; hideAutomation?: boolean }) {
  const [ref, run] = useInView<HTMLDivElement>(0.25);
  const [showAll, setShowAll] = useState(false);
  const models = [...r.models].sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions);
  const top = models[0] ?? null;
  const rareModels = models.length > 1
    ? [...models.slice(1)].sort((a, b) => a.sessions - b.sessions || a.tokens - b.tokens)
    : [];
  const cold = rareModels[0] ?? null;
  const coldAlso = rareModels.slice(1, 3).filter(m => m.sessions <= Math.max(3, (cold?.sessions ?? 1) * 2));
  const insights = r.model_insights;
  const memeAlerts = selectMemeAlerts(r, { hideAutomation });
  const campMsgShare = (c?: ModelCampInsight) => (c && r.chat_style.message_count > 0 ? c.human_messages / r.chat_style.message_count : 0);
  const topCamp: ModelCampId | null = top ? (top.family === '其他模型' ? (insights?.camps[0]?.camp ?? 'other') : campOfFamily(top.family)) : null;
  const coldCamp: ModelCampId | null = cold ? campOfFamily(cold.family) : null;
  const topInfo = topCamp ? MODEL_ARCHETYPE[topCamp] : null;
  const coldInfo = coldCamp ? MODEL_ARCHETYPE[coldCamp] : null;
  const stackMeta = insights?.stack_pattern ? STACK_PATTERN[insights.stack_pattern] : null;
  const politeEligible = (insights?.camps ?? []).filter(c => c.human_messages >= 10)
    .map(c => ({ c, rate: c.polite_count / c.human_messages }))
    .sort((a, b) => b.rate - a.rate);
  const topPolite = politeEligible.length && politeEligible[0].c.polite_count > 0 && politeEligible[0].rate >= 0.01 && (politeEligible.length === 1 || politeEligible[0].rate > politeEligible[1].rate) ? politeEligible[0] : null;
  const sharePct = (x: number) => (x > 0 && x < 0.005 ? '<1%' : pct(x));
  const visible = showAll ? models : models.slice(0, 8);
  const maxShare = Math.max(0.01, top?.share ?? 1);
  const tu = r.tool_usage;
  const hidden = r.top_project_name === null;
  const aliased = !hidden && !!r.top_projects?.length && r.top_projects[0].name !== r.top_project_name;
  const otherProjs = hidden || aliased ? [] : (r.top_projects ?? []).slice(1, 5);
  const top1Share = r.top_project_share;
  const otherTopShare = otherProjs.reduce((s, p) => s + p.share, 0);
  const restShare = Math.max(0, 1 - top1Share - otherTopShare);
  const restCount = Math.max(0, r.total_projects - 1 - otherProjs.length);
  const projComment = top1Share >= 0.55
    ? '妥妥的专一死磕型，半条命都押在这一个坑里。'
    : r.total_projects >= 80
      ? `一边死磕主战场，一边顺手挖了 ${int(r.total_projects)} 个坑，赛博基建狂魔。`
      : r.total_projects >= 15
        ? '主线稳扎稳打，副线随时开新坑。'
        : '坑不多，但每个都是认认真真在填。';

  return (
    <Act n={6} title="死磕现场" kicker="一整年你死磕了哪个坑、最宠哪个模型、把 Agent 使唤成什么样。">
      <div className="arsenal" ref={ref}>
        <div className="proj rv" style={I(1)}>
          <span className="tag">全年死磕的项目</span>
          <div className={'proj-name serif' + (hidden ? ' redacted' : '')}>
            {hidden ? <><span className="redact-bar" aria-hidden>██████</span><span className="sr">项目名已隐藏</span><em className="stamp-sm">已打码</em></> : r.top_project_name}
          </div>
          <p className="proj-line">
            光这一个坑就吞掉全年 <b className="mono hl">{pct(top1Share)}</b> 的 Token，拉着 AI 干了 <b className="mono">{int(r.top_project_sessions)}</b> 场硬仗。
          </p>

          <div className="proj-split">
            <div className="proj-split-bar" aria-hidden>
              <i className="s1" style={{ flexGrow: run ? Math.max(0.02, top1Share) : 0.01 }} />
              {otherTopShare > 0 && <i className="s2" style={{ flexGrow: run ? otherTopShare : 0.01 }} />}
              {restShare > 0.005 && <i className="s3" style={{ flexGrow: run ? restShare : 0.01 }} />}
            </div>
            <div className="proj-split-leg mono">
              <span><i className="s1" />主战坑 {pct(top1Share)}</span>
              {otherTopShare > 0 && <span><i className="s2" />可见副项目 {pct(otherTopShare)}</span>}
              {restCount > 0 && <span><i className="s3" />其余 {int(restCount)} 坑 {pct(restShare)}</span>}
            </div>
            <p className="proj-note">{projComment}</p>
          </div>

          {otherProjs.length > 0 && (
            <div className="proj-sub">
              <span className="tag">其余重点填坑 · 可见 {otherProjs.length} 个</span>
              <ol className="proj-list">
                {otherProjs.map((p, idx) => (
                  <li key={p.name + idx}>
                    <span className="pl-rank mono">副{idx + 1}</span>
                    <b className={hidden ? 'pl-redacted' : ''}>{hidden ? `副项目 ${idx + 1}（已打码）` : p.name}</b>
                    <span className="mono pl-pct">{pct(p.share)}</span>
                    <span className="pl-bar"><i style={{ width: run ? Math.max(4, (p.share / Math.max(0.01, top1Share)) * 100) + '%' : 0, transitionDelay: idx * 70 + 'ms' }} /></span>
                    <span className="mono pl-meta">{cnText(p.tokens)} · {int(p.sessions)} 场 · {p.days} 天</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="proj-pits">
            <div><b className="mono">{int(r.total_projects)}</b><span>碰过的坑</span></div>
            <div><b className="mono">{int(r.first_seen_projects)}</b><span>今年新挖的坑</span></div>
            <div><b className="mono">{int(r.active_model_count)}</b><span>宠幸过的模型</span></div>
          </div>
        </div>

        <div className="harem rv" style={I(2)}>
          <div className="harem-head">
            <b className="serif">模型宠幸榜</b>
            <span className="mute">共翻过 {int(r.active_model_count)} 款模型牌子</span>
          </div>

          {top && topCamp && topInfo && (
            <div className="harem-duo">
              <div className="hm-card top">
                <span className="tag">👑 用量最多 · 正宫</span>
                <b className="serif">{modelDisplayName(top.family)}</b>
                <ModelMemeAlert camp={topCamp} />
                <p>烧掉 <span className="mono">{cnText(top.tokens)}</span>（占 {pct(top.share)}），陪你干了 {top.days} 天 · {int(top.sessions)} 场</p>
                <div className="camp-voc">
                  <span><b>优</b>{topInfo.pros}</span>
                  <span><b>槽</b>{topInfo.cons}</span>
                </div>
              </div>
              {cold && coldCamp && coldInfo && (
                <div className="hm-card cold">
                  <span className="tag">🧊 只打开过几次 · 冷宫</span>
                  <b className="serif">{modelDisplayName(cold.family)}</b>
                  <ModelMemeAlert camp={coldCamp} text={coldCamp === topCamp && coldInfo.alertAlt ? coldInfo.alertAlt : undefined} compact />
                  <p>
                    全年只点开过 <span className="mono">{int(cold.sessions)}</span> 次
                    {coldAlso.length > 0 && <>；同样只露过几面的还有 {coldAlso.map(m => `${modelDisplayName(m.family)}（${int(m.sessions)} 场）`).join('、')}</>}
                  </p>
                  <p className="camp-cold-voc">{coldInfo.coldLine}</p>
                </div>
              )}
            </div>
          )}

          {memeAlerts.length > 0 && (
            <div className={'meme-strip' + (memeAlerts.length === 1 ? ' single' : '')} aria-label="2026 年度名场面警报">
              {memeAlerts.map(a => (
                <div key={a.id} className={'meme-card tone-' + a.tone}>
                  <div className="mc-top mono">
                    <MemeCardIcon icon={a.icon} />
                    <span>{a.code}</span>
                  </div>
                  <b className="serif mc-card-title">{a.title}</b>
                  {a.meter && (
                    <div className="mc-meter">
                      <span className="mc-meter-bar" aria-hidden><i style={{ width: run ? Math.max(6, Math.min(100, a.meter.pct)) + '%' : 0 }} /></span>
                      <span className="mc-meter-lbl mono">{a.meter.label}</span>
                    </div>
                  )}
                  <p>{a.line}</p>
                  <span className="mc-src mono">{a.source}</span>
                </div>
              ))}
            </div>
          )}

          {insights && insights.camps.length > 0 && (stackMeta || insights.camps.length >= 2) && (
            <div className="model-div">
              <div className="md-head">
                <div>
                  <span className="tag">Token 分配 × 真人互动率 · 模型分工实录</span>
                  {stackMeta && <b className="serif">{stackMeta.title}</b>}
                </div>
                {stackMeta && <p>{stackMeta.roast}</p>}
              </div>
              <ul className="md-list">
                {insights.camps.map(c => {
                  const meta = MODEL_ARCHETYPE[c.camp];
                  const mShare = campMsgShare(c);
                  const roleHint = !hideAutomation && c.auto_token_share >= 0.5
                    ? '后台算力苦力'
                    : (mShare - c.token_share >= 0.2 ? '高频互动主驾' : (c.token_share - mShare >= 0.25 && c.human_messages > 0 ? '重活高耗能主力' : null));
                  return (
                    <li key={c.camp}>
                      <div className="md-row">
                        <span className="md-name">
                          <i style={{ background: meta.color }} />
                          <b>{meta.label}</b>
                          {roleHint && <em className="md-role">{roleHint}</em>}
                        </span>
                        <span className="mono md-share">算力 {sharePct(c.token_share)}{r.chat_style.message_count > 0 && c.human_messages > 0 ? ` · 占全年互动 ${sharePct(mShare)}` : ''}</span>
                      </div>
                      <ModelMemeAlert camp={c.camp} text={campDynamicAlert(c, mShare, hideAutomation)} compact />
                      <div className="md-bars" aria-hidden>
                        <span className="md-b"><i style={{ width: run ? Math.max(3, c.token_share * 100) + '%' : 0, background: meta.color }} /></span>
                        {r.chat_style.message_count > 0 && c.human_messages > 0 && <span className="md-b sub"><i style={{ width: run ? Math.max(3, mShare * 100) + '%' : 0 }} /></span>}
                      </div>
                      <div className="md-pills mono">
                        {c.top_craft && <span className="md-pill hi">{CRAFT_TAG[c.top_craft]}</span>}
                        {!hideAutomation && c.auto_token_share >= 0.2 && <span className="md-pill warn">后台占 {pct(c.auto_token_share)}</span>}
                        {c.human_messages > 0 && <span className="md-pill">真人 {int(c.human_messages)} 句</span>}
                        {c.swear_count > 0 && <span className="md-pill hot">挨骂 {int(c.swear_count)} 处</span>}
                        {topPolite && topPolite.c.camp === c.camp && insights.camps.length >= 2 && <span className="md-pill lime">展示阵营内礼貌率最高（{pct(topPolite.rate)}）</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <ol>
            {visible.map((m, k) => {
              const role = k === 0 ? '正宫' : (cold && m.family === cold.family) ? '冷宫' : String(k + 1);
              return (
                <li key={m.family} className={k === 0 ? 'top' : cold && m.family === cold.family ? 'cold' : ''}>
                  <span className="hm-role mono">{role}</span>
                  <b title={m.family === '其他模型' ? '暂未纳入价表的自定义或新发布模型' : undefined}>{modelDisplayName(m.family)}</b>
                  <span className="hm-bar"><i style={{ width: run ? Math.max(2, (m.share / maxShare) * 100) + '%' : 0, background: modelColor(m.family), transitionDelay: k * 55 + 'ms' }} /></span>
                  <span className="mono hm-n">{pct(m.share)}</span>
                  <span className="mono hm-d">{cnText(m.tokens)} · {int(m.sessions)} 场 · {m.days} 天</span>
                </li>
              );
            })}
          </ol>

          {models.length > 8 && (
            <button className="btn ghost sm hm-more" onClick={() => setShowAll(v => !v)}>
              {showAll ? '收起模型榜 ↑' : `展开全部 ${models.length} 款模型（含冷宫）↓`}
            </button>
          )}
        </div>

        {tu.supported ? (
          <div className="tools rv" style={I(3)}>
            <div className="harem-head">
              <b className="serif">被你使唤的工具箱</b>
              <span className="mute">替你跑腿调了 <b className="mono">{int(tu.total_calls)}</b> 次工具</span>
            </div>
            <div className="tools-bar" role="img" aria-label="工具调用占比">
              {TOOL_BUCKETS.map((b, i) => tu.buckets[b.key] > 0 && (
                <i key={b.key} style={{ flexGrow: run ? tu.buckets[b.key] : 0.0001, background: TOOL_COLORS[i] }} />
              ))}
            </div>
            <ul className="tools-legend">
              {TOOL_BUCKETS.map((b, i) => tu.buckets[b.key] > 0 && (
                <li key={b.key}><i style={{ background: TOOL_COLORS[i] }} /><b>{b.label}</b><span className="mute">{b.hint}</span><span className="mono">{pct(tu.buckets[b.key] / Math.max(1, tu.total_calls))}</span></li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="tools-na rv mute">所选客户端未记录工具调用，这块就不画了。</p>
        )}
      </div>
    </Act>
  );
}
