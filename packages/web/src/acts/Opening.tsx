import { Act, I } from '../components/Act';
import { SecondaryIcon } from '../components/Svg';
import { isLowSample } from '../lib/data';
import { certNo, dateParts, int, pct } from '../lib/format';
import { useCount, useInView } from '../lib/hooks';
import { agentName } from '../lib/labels';
import type { Report } from '../lib/types';

const dayIndex = (iso: string) => {
  const { y, m, d } = dateParts(iso);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1;
};

export function Opening({ r, name, hideAutomation = false }: { r: Report; name: string; hideAutomation?: boolean }) {
  const [ref, run] = useInView<HTMLDivElement>(0.3);
  const auto = hideAutomation ? undefined : r.automation;
  const hasAuto = !!auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0;
  const showHumanDays = hasAuto && auto.human_active_days < r.active_days;
  const showHumanStreak = hasAuto && auto.human_longest_streak_days < r.longest_streak_days;
  const targetDays = showHumanDays ? auto.human_active_days : r.active_days;
  const targetStreak = showHumanStreak ? auto.human_longest_streak_days : r.longest_streak_days;
  const days = useCount(targetDays, run);
  const sessions = useCount(r.total_sessions, run);
  const streak = useCount(targetStreak, run);
  const first = r.first_session_date ? dateParts(r.first_session_date) : null;
  const span = dayIndex(r.coverage_end);
  const end = dateParts(r.coverage_end);
  const agents = [...r.agents].filter(a => a.sessions > 0).sort((a, b) => b.sessions - a.sessions);
  const maxS = Math.max(1, ...agents.map(a => a.sessions));
  const scanned = r.coverage.adapters.length;
  const found = r.coverage.adapters.filter(a => a.status !== 'not_found').length;
  const codeTag = isLowSample(r) ? 'LOW' : r.builder_persona.primary_code;
  const no = `BR-${r.year}-${codeTag}-${certNo(r.generated_at + r.total_tokens)}`;

  const autoHeadline = !auto ? ''
    : auto.auto_only_sessions * 2 > r.total_sessions ? '超过一半对话是后台自动化替你跑的'
      : auto.auto_only_sessions * 2 === r.total_sessions ? '正好一半对话交给了后台自动化'
        : auto.session_share >= 0.2 ? '你手下已经养出一支后台自动化班子'
          : auto.auto_only_sessions > 0 ? '偶尔放手让后台自动化替你跑腿'
            : '你在真人会话里顺手派出了几路后台自动化';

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
          <span className="stat-k">{showHumanDays ? '真人并肩作战' : '并肩作战'}</span>
          <b className="mono">{int(days)}<small>天</small></b>
          <span className="stat-d">
            {showHumanDays
              ? `本人亲自聊了 ${int(auto.human_active_days)} 天（含后台共 ${int(r.active_days)} 天，截至 ${end.m} 月 ${end.d} 日共 ${span} 天）`
              : `截至 ${end.m} 月 ${end.d} 日共 ${span} 天，有 ${Math.round((r.active_days / span) * 100)}% 的日子你在压榨 AI`}
          </span>
          <span className="meter"><i style={{ width: run ? (targetDays / span) * 100 + '%' : 0 }} /></span>
        </div>
        <div className="stat rv" style={I(2)}>
          <span className="stat-k">一共开了</span>
          <b className="mono">{int(sessions)}<small>场对话</small></b>
          <span className="stat-d">{r.active_days ? `平均每个上工日拉着它聊 ${(r.total_sessions / r.active_days).toFixed(1)} 场` : '今年还没开张'}</span>
        </div>
        <div className="stat rv" style={I(3)}>
          <span className="stat-k">{showHumanStreak ? '真人最长连续' : '最长连续上工'}</span>
          <b className="mono">{int(streak)}<small>天</small></b>
          <span className="stat-d">
            {showHumanStreak
              ? `含后台任务最长连续 ${int(r.longest_streak_days)} 天`
              : (r.streak_peak_month ? `就在 ${r.streak_peak_month} 月，你和 AI 一天假都没放` : '还没攒出连续记录')}
          </span>
        </div>
      </div>

      {hasAuto && auto && (
        <div className="auto-split rv" style={I(2)}>
          <div className="auto-split-head">
            <div>
              <span className="tag">
                真人 vs 后台 / 无头自动化分账
                {r.builder_persona.playstyle === 'auto_foreman' && <em className="ps-pill"><SecondaryIcon id="auto_foreman" size={12} />赛博包工头</em>}
              </span>
              <h3 className="serif">{autoHeadline}</h3>
            </div>
            <span className="mono auto-split-tok">后台占实测 Token <b>{pct(auto.token_share)}</b></span>
          </div>
          <div className="auto-split-bar" aria-hidden>
            {auto.human_only_sessions > 0 && <i className="as-h" style={{ flexGrow: run ? auto.human_only_sessions : 0.01 }} />}
            {auto.mixed_sessions > 0 && <i className="as-m" style={{ flexGrow: run ? auto.mixed_sessions : 0.01 }} />}
            {auto.auto_only_sessions > 0 && <i className="as-a" style={{ flexGrow: run ? auto.auto_only_sessions : 0.01 }} />}
          </div>
          <div className="auto-split-leg mono">
            <span><i className="as-h" />真人独聊 {int(auto.human_only_sessions)} 场</span>
            {auto.mixed_sessions > 0 && <span><i className="as-m" />人机混跑 {int(auto.mixed_sessions)} 场</span>}
            <span><i className="as-a" />纯后台自动化 {int(auto.auto_only_sessions)} 场（{pct(auto.session_share)}）</span>
          </div>
          <p className="auto-split-foot">
            后台共跑 <b className="mono">{int(auto.threads)}</b> 条物理线程、触发 <b className="mono">{int(auto.messages)}</b> 轮任务
            {r.recovered_tokens > 0 ? '；Token 占比按实测口径计算（不含历史缓存补差）。' : '。'}
            以下作息热力图、嘴硬鉴定与人格确诊均已摘除后台自动化，只算你本人的真实互动。
          </p>
        </div>
      )}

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
