import { useEffect, useMemo, useState } from 'react';
import { Desk } from './acts/Desk';
import { Act } from './components/Act';
import { Home } from './components/Home';
import { Story } from './components/Story';
import { Emblem } from './components/Svg';
import { ToastHost, useToast } from './components/ui';
import { ApiError, getReport, tokens } from './lib/api';
import { isLowSample, localPersonaDetail, sampleReport } from './lib/data';
import { copyText, decodeHash, DEFAULT_PREFS, newDraft, session } from './lib/draft';
import { navigate, usePath, withBase } from './lib/router';
import type { Draft, Report, SharedView } from './lib/types';
import { renderLong, toBlob } from './lib/poster';

export function App() {
  const path = usePath();
  const shared = /^\/r\/([0-9a-f-]{36})\/?$/.exec(path);
  return (
    <ToastHost>
      {path === '/' ? <Home /> : path.replace(/\/$/, '') === '/2026' ? <LocalReport /> : shared ? <SharedReport id={shared[1]} key={shared[1]} /> : <NotFound />}
    </ToastHost>
  );
}

/* ---------------- /2026 : local-only preview ---------------- */
function LocalReport() {
  const toast = useToast();
  const [boot] = useState(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('import') === '1' && location.hash.length > 1) {
      try {
        const report = decodeHash(location.hash.slice(1));
        history.replaceState(null, '', withBase('/2026'));   // scrub the payload from the address bar and history
        const d = newDraft(report);
        session.save(d);
        return { draft: d, original: report, error: '' };
      } catch (e) {
        history.replaceState(null, '', withBase('/2026'));
        return { draft: null, original: null, error: (e as Error).message };
      }
    }
    if (q.get('sample') === '1') history.replaceState(null, '', withBase('/2026'));
    const d = session.load();
    return { draft: d, original: d ? structuredClone(d.report) : null, error: '' };
  });
  const [draft, setDraftState] = useState<Draft | null>(boot.draft);
  const [original] = useState<Report | null>(() => boot.original);
  const setDraft = (d: Draft) => { setDraftState(d); session.save(d); };
  const detail = useMemo(() => (draft ? localPersonaDetail(draft.report) : null), [draft?.report.builder_persona]);
  useEffect(() => { if (boot.error) toast('报告读取失败：' + boot.error, true); }, [boot.error, toast]);

  if (!draft || !detail || !original) return <Empty error={boot.error} />;
  return (
    <Story
        draft={draft} detail={detail}
        banner={<span className="local-pill"><i /><span className="pl-long">纯本机浏览器渲染 · 零上传，打完码直接导出 PNG</span><span className="pl-short">纯本机 · 零上传</span></span>}
        act8={<Desk draft={draft} setDraft={setDraft} original={original} detail={detail} mode={{ kind: 'local' }} />}
    />
  );
}

function Empty({ error }: { error: string }) {
  return (
    <div className="empty">
      <Emblem code="NBRF" motif="neon_alarm_clock" size={180} />
      <h1 className="serif">{error ? '这份病历单没读出来' : '这里还没有你的病历单'}</h1>
      <p className="mute">{error ? `原因：${error}。让 Agent 重新跑一次 save，或者直接把 report.json 拖到首页。` : '本地预览只存在当前标签页里。回首页复制口令让 Agent 生成，或者先看看示例。'}</p>
      <div className="row">
        <button className="btn lime" onClick={() => navigate('/')}>回首页</button>
        <button className="btn ghost" onClick={() => { session.save(newDraft(sampleReport)); navigate('/2026?sample=1'); location.reload(); }}>看示例报告</button>
      </div>
    </div>
  );
}

/* ---------------- /r/:id : read-only share page ---------------- */
function SharedReport({ id }: { id: string }) {
  const toast = useToast();
  const [token, setToken] = useState(() => tokens.get(id));
  const [view, setView] = useState<SharedView | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    getReport(id, token).then(v => { setView(v); setDraft(fromView(v)); }).catch(e => setErr(e));
  }, [id, token]);

  if (err) {
    const msg = err.status === 404 ? '这份病历单不存在，或者主人已经把它删了。' : err.status === 403 ? '这是一份「仅自己可见」的病历单，只有主人的浏览器能打开。' : err.message;
    return <div className="empty"><h1 className="serif">打不开</h1><p className="mute">{msg}</p><div className="row"><button className="btn lime" onClick={() => navigate('/')}>我也要测一份</button></div></div>;
  }
  if (!view || !draft) return <div className="loading"><span className="spin serif">诊</span><p className="mono mute">正在调取病历单…</p></div>;

  const owner = !!token;
  const name = (editing ? draft.display_name : view.display_name) ?? '';
  return (
    <Story
      draft={draft} detail={view.persona_detail}
      banner={<span className="local-pill online"><i />{name ? `${name} 的` : ''}{view.report.year} {isLowSample(view.report) ? '年度使用简报' : '病历确诊单'} · 在线分享页{owner ? ' · 你是主人' : ''}</span>}
      actions={owner && !editing ? <button className="btn ghost sm" onClick={() => { setEditing(true); setTimeout(() => location.hash = '#act-8', 30); }}>编辑脱敏信息</button> : null}
      act8={owner && editing ? (
        <Desk draft={draft} setDraft={setDraft} original={view.report} detail={view.persona_detail}
          mode={{ kind: 'manage', id, token: token!, onSaved: (v, sent) => {
              setView(v);
              setDraft(prev => {
                const keepPrefs = prev?.prefs ?? { ...DEFAULT_PREFS };
                if (prev && prev !== sent) return prev;
                return { ...fromView(v), prefs: keepPrefs };
              });
            },
            onDeleted: () => { setToken(null); toast('已彻底删除'); navigate('/'); } }} />
      ) : (
        <ShareAct draft={draft} view={view} owner={owner} onEdit={() => setEditing(true)} />
      )}
    />
  );
}
const fromView = (v: SharedView): Draft => ({ report: structuredClone(v.report), display_name: v.display_name ?? '', visibility: v.visibility, prefs: { ...DEFAULT_PREFS } });

function ShareAct({ draft, view, owner, onEdit }: { draft: Draft; view: SharedView; owner: boolean; onEdit: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function png() {
    setBusy(true);
    try {
      const c = await renderLong(draft, view.persona_detail);
      const u = URL.createObjectURL(await toBlob(c));
      const codeTag = isLowSample(view.report) ? 'summary' : view.persona_detail.primary.code;
      Object.assign(document.createElement('a'), { href: u, download: `builder-recap-${view.report.year}-${codeTag}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    } catch { toast('导出失败', true); } finally { setBusy(false); }
  }
  return (
    <Act n={8} title={owner ? '你的在线病历单' : <>你也来<span className="mark">挂个号</span>？</>} kicker={owner ? '想再打点码、换可见范围或者删掉，都在这儿。' : '复制口令发给你的 AI Agent，一分钟开出一份属于你的。'}>
      <div className="share-act rv">
        <button className="btn lime" onClick={async () => toast((await copyText(location.href)) ? '链接已复制，去发朋友圈吧' : '复制失败', false)}>复制这页链接</button>
        <button className="btn ghost" disabled={busy} onClick={png}>{busy ? '正在出图…' : '导出病历长图 PNG'}</button>
        {owner ? <button className="btn red" onClick={onEdit}>编辑脱敏信息 / 删除</button> : <button className="btn red" onClick={() => navigate('/')}>我也要出一份 →</button>}
      </div>
    </Act>
  );
}

function NotFound() {
  return <div className="empty"><h1 className="serif mono">404</h1><p className="mute">这一页不存在。</p><div className="row"><button className="btn lime" onClick={() => navigate('/')}>回首页</button></div></div>;
}
