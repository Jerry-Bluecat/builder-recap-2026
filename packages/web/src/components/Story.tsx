import { useEffect, useState, type ReactNode } from 'react';
import { Arsenal } from '../acts/Arsenal';
import { Burn } from '../acts/Burn';
import { Danmaku } from '../acts/Danmaku';
import { Heatmap } from '../acts/Heatmap';
import { Opening } from '../acts/Opening';
import { Persona } from '../acts/Persona';
import { Vibes } from '../acts/Vibes';
import { isLowSample } from '../lib/data';
import { resolvePrefs } from '../lib/draft';
import { useInView } from '../lib/hooks';
import { agentName } from '../lib/labels';
import { navigate, withBase } from '../lib/router';
import type { Draft, PersonaDetail, Report } from '../lib/types';
import { ACTS, pad2 } from './Act';
import { RepoFootNote, RepoStarButton } from './Repo';
import { Emblem } from './Svg';

export function Story({ draft, detail, banner, act8, actions }: {
  draft: Draft; detail: PersonaDetail; banner: ReactNode; act8: ReactNode; actions?: ReactNode;
}) {
  const r = draft.report;
  const prefs = resolvePrefs(draft.prefs);
  return (
    <div className="report">
      <TopBar banner={banner} actions={actions} />
      <SideNav />
      <main className="story">
        <Cover r={r} name={draft.display_name} detail={detail} />
        <Opening r={r} name={draft.display_name} hideAutomation={prefs.hideAutomation} />
        <Burn r={r} hideUsd={prefs.hideUsd} />
        <Heatmap r={r} hideEasterEgg={prefs.hideEasterEgg} hideAutomation={prefs.hideAutomation} />
        <Vibes r={r} hideAutomation={prefs.hideAutomation} />
        <Danmaku r={r} />
        <Arsenal r={r} hideAutomation={prefs.hideAutomation} />
        <Persona r={r} detail={detail} hideAutomation={prefs.hideAutomation} />
        {act8}
      </main>
      <CoverageFoot r={r} />
    </div>
  );
}

function TopBar({ banner, actions }: { banner: ReactNode; actions?: ReactNode }) {
  return (
    <header className="topbar">
      <a className="logo" href={withBase('/')} onClick={e => { e.preventDefault(); navigate('/'); }}>
        <span className="logo-seal serif">鉴</span><span className="mono logo-t">BUILDER RECAP</span>
      </a>
      <div className="topbar-banner">{banner}</div>
      <div className="topbar-act">
        {actions}
        <RepoStarButton compact />
        <a className="btn sm lime" href="#act-8">打码 / 导出<span className="hide-m"> ↓</span></a>
      </div>
    </header>
  );
}

function SideNav() {
  const [cur, setCur] = useState(0);
  useEffect(() => {
    const els = ACTS.map(a => document.getElementById('act-' + a.n)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) setCur(Number(e.target.id.slice(4)));
    }, { rootMargin: '-45% 0px -50% 0px' });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <>
      <nav className="sidenav" aria-label="章节">
        {ACTS.map(a => (
          <a key={a.n} href={'#act-' + a.n} className={cur === a.n ? 'on' : ''} aria-current={cur === a.n ? 'true' : undefined}>
            <span className="mono">{pad2(a.n)}</span><b>{a.cn}</b>
          </a>
        ))}
      </nav>
      <div className="progress" aria-hidden><i style={{ width: (cur / 8) * 100 + '%' }} /></div>
    </>
  );
}

function Cover({ r, name, detail }: { r: Report; name: string; detail: PersonaDetail }) {
  const [ref, inV] = useInView<HTMLElement>(0.2);
  const insufficient = isLowSample(r);
  return (
    <section className="cover" ref={ref} data-in={inV || undefined}>
      {insufficient ? (
        <div className="cover-seal neutral rv" aria-hidden><span className="neutral-seal serif">诊</span></div>
      ) : (
        <div className="cover-seal rv"><Emblem code={detail.primary.code} handle={detail.primary.handle} motif={detail.primary.visual_motif} size={340} /></div>
      )}
      <p className="tag rv" style={{ '--i': 1 } as React.CSSProperties}>{insufficient ? '赛博急诊室 · 年度使用账单与后台统计' : '赛博急诊室 · 年度会诊出具'}</p>
      <h1 className="serif cover-h rv" style={{ '--i': 2 } as React.CSSProperties}>
        <span className="cover-year mono">{r.year}</span>
        {insufficient ? <>AI Builder<br />年度使用简报</> : <>AI Builder<br />病历确诊单</>}
      </h1>
      <p className="cover-who rv" style={{ '--i': 3 } as React.CSSProperties}>就诊人 · <b>{name || '匿名 Builder'}</b></p>
      <a className="cover-down rv" style={{ '--i': 4 } as React.CSSProperties} href="#act-1"><span>往下翻，看体检报告</span><i>↓</i></a>
    </section>
  );
}

function CoverageFoot({ r }: { r: Report }) {
  const bad = r.coverage.adapters.filter(a => a.status === 'partial_error');
  const ok = r.coverage.adapters.filter(a => a.status === 'ok' || a.status === 'partial_error');
  return (
    <footer className="report-foot">
      {bad.length > 0 && (
        <p className="foot-warn">⚠︎ 部分本地日志文件解析异常，已跳过损坏文件（{bad.map(a => `${agentName(a.agent)} 跳过 ${a.files_failed} 个`).join('，')}）。其余数据不受影响。</p>
      )}
      <p className="mono mute">
        数据来源：{ok.map(a => agentName(a.agent)).join(' · ') || '无'} · 采集器 v{r.collector_version} · 统计截至 {r.coverage_end} · {r.timezone}
      </p>
      <p className="mute">以上症状由本机采集器按公开规则照真实日志算出，图一乐别走心。Token 估价按公开 API 牌价折算，不是真扣款账单。</p>
      <RepoFootNote />
    </footer>
  );
}
