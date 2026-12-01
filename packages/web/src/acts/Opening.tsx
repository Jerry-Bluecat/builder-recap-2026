import { Act, I } from '../components/Act';
import { certNo, dateParts, int } from '../lib/format';
import { useCount, useInView } from '../lib/hooks';
import { agentName } from '../lib/labels';
import type { Report } from '../lib/types';

const dayIndex = (iso: string) => {
  const { y, m, d } = dateParts(iso);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1;
};

export function Opening({ r, name }: { r: Report; name: string }) {
  const [ref, run] = useInView<HTMLDivElement>(0.3);
  const days = useCount(r.active_days, run);
  const sessions = useCount(r.total_sessions, run);
  const streak = useCount(r.longest_streak_days, run);
  const first = r.first_session_date ? dateParts(r.first_session_date) : null;
  const span = dayIndex(r.coverage_end);
  const end = dateParts(r.coverage_end);
  const agents = [...r.agents].filter(a => a.sessions > 0).sort((a, b) => b.sessions - a.sessions);
  const maxS = Math.max(1, ...agents.map(a => a.sessions));
  const scanned = r.coverage.adapters.length;
  const found = r.coverage.adapters.filter(a => a.status !== 'not_found').length;
  const no = `BR-${r.year}-${r.builder_persona.primary_code}-${certNo(r.generated_at + r.total_tokens)}`;

  return (
    <Act n={1} title={<>{r.year} 赛博开工日</>}>
      <div className="cert rv" style={I(2)}>
        <div><span>病历编号</span><b className="mono">{no}</b></div>
        <div><span>就诊人</span><b>{name || '匿名 Builder'}</b></div>
        <div><span>统计周期</span><b className="mono">{r.year}.01.01 — {r.coverage_end.replace(/-/g, '.')}</b></div>
        <div><span>本机时区</span><b className="mono">{r.timezone}</b></div>
      </div>

      <div className="day1">
        <p className="day1-pre rv" style={I(3)}>{first ? `${first.y} 年 ${first.m} 月 ${first.d} 日` : `${r.year} 年`}</p>
        <div className="day1-date serif rv" style={I(4)} aria-hidden>
          {first ? <>{String(first.m).padStart(2, '0')}<em>.</em>{String(first.d).padStart(2, '0')}</> : <>--<em>.</em>--</>}
        </div>
        <p className="day1-line serif rv" style={I(5)}>{first ? <>你今年第一次把活<span className="mark">甩给了 AI</span>。</> : '这一年你居然一次都没使唤过 AI。'}</p>
      </div>

      <div className="day1-stats" ref={ref}>
        <div className="stat rv" style={I(1)}>
          <span className="stat-k">并肩作战</span>
          <b className="mono">{int(days)}<small>天</small></b>
          <span className="stat-d">截至 {end.m} 月 {end.d} 日共 {span} 天，有 {Math.round((r.active_days / span) * 100)}% 的日子你在压榨 AI</span>
          <span className="meter"><i style={{ width: run ? (r.active_days / span) * 100 + '%' : 0 }} /></span>
        </div>
        <div className="stat rv" style={I(2)}>
          <span className="stat-k">一共开了</span>
          <b className="mono">{int(sessions)}<small>场对话</small></b>
          <span className="stat-d">{r.active_days ? `平均每个上工日拉着它聊 ${(r.total_sessions / r.active_days).toFixed(1)} 场` : '今年还没开张'}</span>
        </div>
        <div className="stat rv" style={I(3)}>
          <span className="stat-k">最长连续上工</span>
          <b className="mono">{int(streak)}<small>天</small></b>
          <span className="stat-d">{r.streak_peak_month ? `就在 ${r.streak_peak_month} 月，你和 AI 一天假都没放` : '还没攒出连续记录'}</span>
        </div>
      </div>

      {agents.length > 0 && (
        <div className="roster rv" style={I(2)}>
          <div className="roster-head">
            <b className="serif">今年轮班挨活的 Agent</b>
            <span className="mono mute">本机扫了 {scanned} 款客户端 · {found} 款有记录</span>
          </div>
          <ol>
            {agents.map((a, k) => (
              <li key={a.agent} style={I(k)}>
                <span className="mono roster-rank">{k === 0 ? '主力' : 'No.' + (k + 1)}</span>
                <b>{agentName(a.agent)}</b>
                <span className="roster-bar"><i style={{ width: run ? (a.sessions / maxS) * 100 + '%' : 0 }} /></span>
                <span className="mono">{int(a.sessions)} 场</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Act>
  );
}
