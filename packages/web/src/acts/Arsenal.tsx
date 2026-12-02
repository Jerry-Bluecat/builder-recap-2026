import { useState } from 'react';
import { Act, I } from '../components/Act';
import { cnText, int, pct } from '../lib/format';
import { useInView } from '../lib/hooks';
import { modelColor, modelDisplayName, TOOL_BUCKETS } from '../lib/labels';
import type { Report } from '../lib/types';

const TOOL_COLORS = ['#ff7b3a', '#d4ff3f', '#ff4b2b', '#8fd3ff', '#a497ff', '#8d8576'];

export function Arsenal({ r }: { r: Report }) {
  const [ref, run] = useInView<HTMLDivElement>(0.25);
  const [showAll, setShowAll] = useState(false);
  const models = [...r.models].sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions);
  const top = models[0] ?? null;
  const rareModels = models.length > 1
    ? [...models.slice(1)].sort((a, b) => a.sessions - b.sessions || a.tokens - b.tokens)
    : [];
  const cold = rareModels[0] ?? null;
  const coldAlso = rareModels.slice(1, 3).filter(m => m.sessions <= Math.max(3, (cold?.sessions ?? 1) * 2));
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
              {otherTopShare > 0 && <span><i className="s2" />Top 2–{1 + otherProjs.length} {pct(otherTopShare)}</span>}
              {restCount > 0 && <span><i className="s3" />其余 {int(restCount)} 坑 {pct(restShare)}</span>}
            </div>
            <p className="proj-note">{projComment}</p>
          </div>

          {otherProjs.length > 0 && (
            <div className="proj-sub">
              <span className="tag">其余重点填坑榜 · Top 2–{1 + otherProjs.length}</span>
              <ol className="proj-list">
                {otherProjs.map((p, idx) => (
                  <li key={p.name + idx}>
                    <span className="pl-rank mono">#{idx + 2}</span>
                    <b className={hidden ? 'pl-redacted' : ''}>{hidden ? `项目 #${idx + 2}（已打码）` : p.name}</b>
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

          {top && (
            <div className="harem-duo">
              <div className="hm-card top">
                <span className="tag">👑 用量最多 · 正宫</span>
                <b className="serif">{modelDisplayName(top.family)}</b>
                <p>烧掉 <span className="mono">{cnText(top.tokens)}</span>（占 {pct(top.share)}），陪你干了 {top.days} 天 · {int(top.sessions)} 场</p>
              </div>
              {cold && (
                <div className="hm-card cold">
                  <span className="tag">🧊 只打开过几次 · 冷宫</span>
                  <b className="serif">{modelDisplayName(cold.family)}</b>
                  <p>
                    全年只点开过 <span className="mono">{int(cold.sessions)}</span> 次
                    {coldAlso.length > 0 && <>；同样只露过几面的还有 {coldAlso.map(m => `${modelDisplayName(m.family)}（${int(m.sessions)} 场）`).join('、')}</>}
                  </p>
                </div>
              )}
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
