import { useEffect, useRef, useState } from 'react';
import { catalog, sampleReport } from '../lib/data';
import { copyText, newDraft, parseFile, PROMPT, session } from '../lib/draft';
import { useInView } from '../lib/hooks';
import { agentName } from '../lib/labels';
import { navigate, siteBase, withBase } from '../lib/router';
import { heatColor } from '../lib/heat';
import { Emblem } from './Svg';
import { GitHubIcon, REPO_URL, RepoStarButton, RepoStarCard, StarIcon } from './Repo';
import { useToast } from './ui';

const CLIENTS = ['claude-code', 'codex', 'gemini-cli', 'antigravity', 'kimi', 'opencode', 'qoder', 'codebuddy', 'workbuddy', 'goose', 'pi', 'dsh'];

export function Home() {
  const toast = useToast();
  const prompt = PROMPT(siteBase());
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);

  async function copy() {
    const ok = await copyText(prompt);
    setCopied(ok); setShowPrompt(true);
    toast(ok ? '口令已复制，粘贴给 Claude Code / Codex / Gemini CLI 都行' : '复制失败，手动选中下面的口令吧', !ok);
    if (ok) setTimeout(() => setCopied(false), 4000);
  }
  function openSample() {
    session.save(newDraft(sampleReport));
    navigate('/2026?sample=1');
  }

  return (
    <div className="home">
      <header className="home-top">
        <a className="logo" href={withBase('/')} onClick={e => { e.preventDefault(); navigate('/'); }}>
          <span className="logo-seal serif">鉴</span><span className="mono">BUILDER RECAP · 2026</span>
        </a>
        <div className="home-top-act">
          <RepoStarButton />
          <button className="btn ghost sm" onClick={openSample}>看示例报告</button>
        </div>
      </header>

      <section className="hero">
        <HeroHeat />
        <div className="hero-copy">
          <p className="tag hero-eyebrow"><span className="dot" />赛博急诊室 · 2026 年度体检</p>
          <h1 className="serif hero-h1">今年，你跟 AI<br />处得<span className="hero-q">怎么样？</span></h1>
          <p className="hero-sub">
            让你的 AI Agent 自己翻一遍 2026 年的聊天记录，给你开一张<b>《AI Builder 病历确诊单》</b>：
            几点还在熬、烧废多少显卡、骂没骂过 AI，以及你确诊了 24 型里的哪一症。
          </p>
          <div className="hero-cta">
            <button className={'btn lime xl' + (copied ? ' done' : '')} onClick={copy}>
              {copied ? '已复制，去粘贴给 Agent ✓' : '一键复制口令，发给你的 AI Agent'}
            </button>
            <button className="btn ghost xl" onClick={openSample}>先看示例报告 →</button>
          </div>
          <div className={'prompt-card' + (showPrompt ? ' open' : '')}>
            <button className="prompt-head" onClick={() => setShowPrompt(v => !v)} aria-expanded={showPrompt}>
              <span className="tl"><i /><i /><i /></span><span className="mono">口令全文</span><span className="mono mute">{showPrompt ? '收起' : '展开'}</span>
            </button>
            {showPrompt && <pre className="mono">{prompt}</pre>}
          </div>
          <p className="hero-repo">
            <GitHubIcon size={15} />
            <span className="hero-repo-k">原仓库</span>
            <a className="mono hero-repo-url" href={REPO_URL} target="_blank" rel="noopener noreferrer">{REPO_URL}</a>
            <a className="hero-repo-star" href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <StarIcon size={12} /> 觉得好玩欢迎点颗星
            </a>
          </p>
        </div>
        <PersonaSlot />
      </section>

      <Marquee />

      <Steps />
      <DropZone />
      <Promise />
      <PersonaWall />
      <RepoStarCard />

      <footer className="home-foot">
        <p className="tag">支持本机 12 款 Agent</p>
        <p className="clients">{CLIENTS.map(c => <span key={c}>{agentName(c)}</span>)}</p>
        <p className="mute small">本站不做「Agent 迁徙时间线」，不收集原始对话。鉴定结论由本机采集器按公开算法确定性计算，娱乐为主。</p>
      </footer>
    </div>
  );
}

/** Faint animated 7×24 field behind the hero, drawn from the sample's real shape. */
function HeroHeat() {
  const grid = sampleReport.heatmap_7x24;
  const max = Math.max(...grid.flat());
  return (
    <div className="hero-heat" aria-hidden>
      {grid.map((row, d) => row.map((v, h) => (
        <i key={d + '-' + h} style={{ background: v ? heatColor(v / max) : undefined, animationDelay: ((d * 24 + h) % 17) * 0.23 + 's' }} className={v ? 'on' : ''} />
      )))}
    </div>
  );
}

function PersonaSlot() {
  const list = catalog.personas;
  const [i, setI] = useState(16);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI(x => (x + 7) % list.length), 1900);
    return () => clearInterval(t);
  }, [list.length]);
  const p = list[i];
  return (
    <div className="slot" aria-label="24 型病历确诊轮播">
      <div className="slot-seal" key={p.code}><Emblem code={p.code} handle={p.handle} motif={p.visual_motif} size={280} /></div>
      <div className="slot-text" key={p.code + 't'}>
        <span className="mono slot-code">{p.handle}</span>
        <span className="serif slot-title">{p.title}</span>
        <span className="slot-sub">{p.subtitle}</span>
      </div>
      <span className="slot-q serif">你确诊哪一症？</span>
    </div>
  );
}

function Marquee() {
  const items = catalog.personas.map(p => p.title);
  return (
    <div className="marquee" aria-hidden>
      <div className="marquee-track">
        {[...items, ...items].map((t, k) => <span key={k}>{t}<b>✦</b></span>)}
      </div>
    </div>
  );
}

function Steps() {
  const [ref, inV] = useInView<HTMLElement>();
  const steps = [
    ['复制口令', '直接甩给你平时用的 Agent：Claude Code、Codex、Gemini CLI 都行。'],
    ['本机只读翻账', 'Agent 拉取校验过的只读脚本，在你电脑里扫一遍记录，顺手把你的口头禅脱敏挑出来。'],
    ['本地弹出预览', '数据只塞在网址 # 后面，全程不碰服务器。打完码、改顺眼了，直接导出高清长图发群。'],
  ];
  return (
    <section className="steps" ref={ref} data-in={inV || undefined}>
      <h2 className="serif sec-h rv">三步开出病历单，<span className="mark">一分钟</span>搞定</h2>
      <ol>
        {steps.map(([t, d], k) => (
          <li key={t} className="rv" style={{ '--i': k + 1 } as React.CSSProperties}>
            <span className="step-no mono">0{k + 1}</span>
            <b className="serif">{t}</b>
            <p>{d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DropZone() {
  const toast = useToast();
  const [over, setOver] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  function read(file?: File) {
    if (!file) return;
    if (file.size > 256 * 1024) { setErr('文件太大了，report.json 一般只有几 KB'); return; }
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const report = parseFile(String(fr.result));
        session.save(newDraft(report)); setErr('');
        toast('读取成功，全程没离开你的浏览器');
        navigate('/2026');
      } catch (e) { setErr('这份文件读不了：' + (e instanceof SyntaxError ? '不是合法的 JSON' : (e as Error).message)); }
    };
    fr.readAsText(file);
  }
  return (
    <section className="drop-wrap">
      <div
        className={'drop' + (over ? ' over' : '') + (err ? ' bad' : '')}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); }}
        onClick={() => input.current?.click()} role="button" tabIndex={0}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      >
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={e => read(e.target.files?.[0])} />
        <span className="drop-icon mono">{'{ }'}</span>
        <b className="serif">已有 report.json？拖进来直接看</b>
        <span className="mute">或点这里选文件 · 只在浏览器本地解析，零上传</span>
        {err && <span className="drop-err">{err}</span>}
      </div>
    </section>
  );
}

function Promise() {
  const [ref, inV] = useInView<HTMLElement>();
  const items = [
    ['原始聊天记录不出本机', '采集器只读扫描，不改任何会话文件，代码和对话原文不会被打包。'],
    ['report.json 只有几 KB', '里面是聚合数字，外加几句你的 Agent 在本机脱敏挑好的短句。'],
    ['纯本机出图，零上传', '全程纯浏览器本地渲染并导出 PNG，没有任何数据发往服务器。'],
    ['随时打码，随手存图', '项目名、口头禅、热力图原声都能一键隐藏或改字，满意后再导出长图。'],
  ];
  return (
    <section className="promise" ref={ref} data-in={inV || undefined}>
      <div className="promise-head rv">
        <h2 className="serif sec-h">隐私明牌</h2>
        <span className="stamp serif">本中心<br />承诺</span>
      </div>
      <ul>
        {items.map(([t, d], k) => (
          <li key={t} className="rv" style={{ '--i': k + 1 } as React.CSSProperties}>
            <span className="mono">§{k + 1}</span><div><b>{t}</b><p>{d}</p></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PersonaWall() {
  const [ref, inV] = useInView<HTMLElement>(0.1);
  const ax = catalog.axes;
  return (
    <section className="wall" ref={ref} data-in={inV || undefined}>
      <h2 className="serif sec-h rv">AI Builder 病历确诊单，<span className="mark">你是哪一症？</span></h2>
      <p className="wall-axes rv mono">
        {(['clock', 'prompting', 'temperament', 'craft'] as const).map(k => (
          <span key={k}>{ax[k].label}：{Object.values(ax[k].poles).map((p: any) => p.name).join(' / ')}</span>
        ))}
      </p>
      <div className="wall-grid">
        {catalog.personas.map((p, k) => (
          <div key={p.code} className="wall-cell rv" style={{ '--i': k % 6 } as React.CSSProperties}>
            <Emblem code={p.code} handle={p.handle} motif={p.visual_motif} size={84} />
            <span className="mono">{p.handle}</span>
            <b>{p.title}</b>
            <i>{p.mbti_vibe}</i>
          </div>
        ))}
      </div>
    </section>
  );
}
