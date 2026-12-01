import { useEffect, useMemo, useRef, useState } from 'react';
import { Act, I } from '../components/Act';
import { REPO_URL, StarIcon } from '../components/Repo';
import { Modal, useToast } from '../components/ui';
import { deleteReport, patchReport, tokens } from '../lib/api';
import { isLowSample, validateReport } from '../lib/data';
import { copyText } from '../lib/draft';
import { DAYS, hh, slotLabel, VISIBILITY } from '../lib/labels';
import { renderLong, toBlob } from '../lib/poster';
import { siteBase } from '../lib/router';
import type { Draft, PersonaDetail, Report, SharedView, Visibility } from '../lib/types';

const len = (s: string) => [...s].length;
type Mode = { kind: 'local' } | { kind: 'manage'; id: string; token: string; onSaved: (v: SharedView) => void; onDeleted: () => void };

export function Desk({ draft, setDraft, original, detail, mode }: {
  draft: Draft; setDraft: (d: Draft) => void; original: Report; detail: PersonaDetail; mode: Mode;
}) {
  const r = draft.report;
  const errors = useMemo(() => check(draft), [draft]);
  const ok = Object.keys(errors).length === 0;
  const upd = (fn: (r: Report) => void) => { const next = structuredClone(draft); fn(next.report); setDraft(next); };

  return (
    <Act n={8} title={<>隐私台 · <span className="mark">打完码直接出图</span></>} kicker={mode.kind === 'local' ? '全程只在你的浏览器里运行，零上传。改好打完码，直接导出长图 PNG 带走。' : '你是这份报告的主人。改完点保存，在线分享页会同步更新。'} className="desk-act">
      <div className="desk">
        <div className="desk-form rv" style={I(1)}>
          <div className="desk-quick">
            <button className="btn ghost sm" onClick={() => upd(x => {
              x.top_project_name = null; delete x.top_projects; delete x.chat_style.bubbles;
              x.heatmap_stories.forEach(s => delete s.quote);
            })}>🙈 一键最严打码</button>
            <button className="btn ghost sm" onClick={() => setDraft({ ...draft, report: structuredClone(original) })}>↺ 恢复原样</button>
          </div>

          <Field label="展示昵称" hint="只印在病历单抬头，最多 64 字。不填就是「匿名 Builder」" err={errors.name}>
            <input aria-label="展示昵称" value={draft.display_name} maxLength={64} placeholder="匿名 Builder" onChange={e => setDraft({ ...draft, display_name: e.target.value })} />
          </Field>

          <Project draft={draft} original={original} upd={upd} err={errors.project} />

          <Field label={`年度口头禅 · ${r.chat_style.bubbles?.length ?? 0}/5`} hint="会出现在弹幕和长图里。建议 4–22 字，删掉任何能认出你或公司的内容" err={errors.bubbles}>
            <div className="bubbles-edit">
              {(r.chat_style.bubbles ?? []).map((b, i) => (
                <div key={i} className="be-row">
                  <input value={b} maxLength={48} onChange={e => upd(x => { x.chat_style.bubbles![i] = e.target.value; })} aria-label={`口头禅 ${i + 1}`} />
                  <span className={'cnt mono' + (len(b) > 22 ? ' warn' : '')}>{len(b)}</span>
                  <button className="x" aria-label="删除这句" onClick={() => upd(x => {
                    x.chat_style.bubbles!.splice(i, 1);
                    if (!x.chat_style.bubbles!.length) delete x.chat_style.bubbles;
                  })}>×</button>
                </div>
              ))}
              {(r.chat_style.bubbles?.length ?? 0) < 5 && (
                <button className="add" onClick={() => upd(x => { x.chat_style.bubbles = [...(x.chat_style.bubbles ?? []), '']; })}>+ 加一句</button>
              )}
            </div>
          </Field>

          <Field label="老搭子评语" hint="10–220 字，清空就不展示" err={errors.summary}>
            <div className="ta">
              <textarea aria-label="老搭子评语" rows={3} maxLength={220} value={r.chat_style.summary ?? ''} placeholder="（已清空，不展示）"
                onChange={e => upd(x => { if (e.target.value) x.chat_style.summary = e.target.value; else delete x.chat_style.summary; })} />
              <span className="cnt mono">{len(r.chat_style.summary ?? '')}/220</span>
            </div>
          </Field>

          {r.heatmap_stories.length > 0 && (
            <Field label="热力图原声" hint="原声 2–64 字，可以删；批注 4–120 字，必须留" err={errors.stories}>
              <div className="stories-edit">
                {r.heatmap_stories.map((s, i) => {
                  const l = slotLabel(s.slot_type, s.day);
                  return (
                    <div key={s.slot_type} className="se">
                      <span className="se-h">{l.emoji} {l.label} <span className="mono mute">{DAYS[s.day]} {hh(s.hour)}</span></span>
                      <div className="se-row">
                        <span className="se-k">原声</span>
                        <input value={s.quote ?? ''} maxLength={64} placeholder="（不展示原声）"
                          onChange={e => upd(x => { if (e.target.value) x.heatmap_stories[i].quote = e.target.value; else delete x.heatmap_stories[i].quote; })} />
                        {s.quote !== undefined && <button className="x" aria-label="删除原声" onClick={() => upd(x => { delete x.heatmap_stories[i].quote; })}>×</button>}
                      </div>
                      <div className="se-row">
                        <span className="se-k red">批注</span>
                        <input value={s.caption} maxLength={120} onChange={e => upd(x => { x.heatmap_stories[i].caption = e.target.value; })} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Field>
          )}
        </div>

        <div className="desk-side rv" style={I(2)}>
          <Exporter draft={draft} detail={detail} ok={ok} />
          {mode.kind === 'manage' && <ManagePanel draft={draft} setDraft={setDraft} ok={ok} mode={mode} />}
        </div>
      </div>
    </Act>
  );
}

function check(d: Draft) {
  const e: Record<string, string> = {};
  const r = d.report;
  if (len(d.display_name) > 64) e.name = '昵称最长 64 字';
  if (r.top_project_name !== null && (len(r.top_project_name) > 40 || !r.top_project_name.trim())) e.project = '项目名 1–40 字，或者直接隐藏';
  const b = r.chat_style.bubbles;
  if (b && b.some(x => len(x) < 2 || len(x) > 48)) e.bubbles = '每句 2–48 字，空的那句删掉就行';
  const s = r.chat_style.summary;
  if (s !== undefined && (len(s) < 10 || len(s) > 220)) e.summary = '评语 10–220 字，或者整段清空';
  if (r.heatmap_stories.some(x => (x.quote !== undefined && (len(x.quote) < 2 || len(x.quote) > 64)) || len(x.caption) < 4 || len(x.caption) > 120))
    e.stories = '原声 2–64 字（可删），批注 4–120 字（必填）';
  if (!Object.keys(e).length) { try { validateReport(r); } catch (err) { e.schema = (err as Error).message; } }
  return e;
}

function Field({ label, hint, err, children }: { label: string; hint?: string; err?: string; children: React.ReactNode }) {
  return (
    <div className={'field' + (err ? ' bad' : '')} role="group" aria-label={label}>
      <span className="field-l">{label}</span>
      {children}
      <span className="field-h" role={err ? 'alert' : undefined}>{err ?? hint}</span>
    </div>
  );
}

function Project({ draft, original, upd, err }: { draft: Draft; original: Report; upd: (fn: (r: Report) => void) => void; err?: string }) {
  const cur = draft.report.top_project_name, orig = original.top_project_name;
  const mode = cur === null ? 'hide' : cur === orig ? 'orig' : 'custom';
  const [custom, setCustom] = useState(mode === 'custom' ? cur! : '某个不能说的项目');
  const applyAlias = (x: Report, alias: string) => {
    x.top_project_name = alias;
    if (original.top_projects?.length && [...alias].length >= 1) x.top_projects = [{ ...original.top_projects[0], name: alias }];
    else delete x.top_projects;
  };
  return (
    <Field label="主战项目名" hint="真名可能暴露公司或客户。可以隐藏，或者换个代号" err={err}>
      <div className="seg">
        {orig !== null && <button className={mode === 'orig' ? 'on' : ''} onClick={() => upd(x => {
          x.top_project_name = orig;
          if (original.top_projects) x.top_projects = structuredClone(original.top_projects);
          else delete x.top_projects;
        })}>用原名</button>}
        <button className={mode === 'custom' ? 'on' : ''} onClick={() => upd(x => applyAlias(x, custom || '某个不能说的项目'))}>换个代号</button>
        <button className={mode === 'hide' ? 'on' : ''} onClick={() => upd(x => { x.top_project_name = null; delete x.top_projects; })}>隐藏</button>
      </div>
      {mode === 'custom' && <input value={cur!} maxLength={40} onChange={e => { setCustom(e.target.value); upd(x => applyAlias(x, e.target.value)); }} />}
      {mode === 'orig' && <span className="field-v serif">{orig}</span>}
      {mode === 'hide' && <span className="field-v"><span className="redact-bar">██████</span> 已打码</span>}
    </Field>
  );
}

/* ---------- poster preview + PNG ---------- */
function Exporter({ draft, detail, ok }: { draft: Draft; detail: PersonaDetail; ok: boolean }) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ok) return;
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const c = await renderLong(draft, detail);
        const u = URL.createObjectURL(await toBlob(c));
        if (dead) return URL.revokeObjectURL(u);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = u; setUrl(u);
      } catch { /* preview is best-effort */ }
    }, 350);
    return () => { dead = true; clearTimeout(t); };
  }, [draft, detail, ok]);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  async function save() {
    setBusy(true);
    try {
      const c = await renderLong(draft, detail);
      const u = URL.createObjectURL(await toBlob(c));
      const codeTag = isLowSample(draft.report) ? 'summary' : detail.primary.code;
      const a = Object.assign(document.createElement('a'), { href: u, download: `builder-recap-${draft.report.year}-${codeTag}.png` });
      a.click();
      setFull(u);
      toast('长图已生成，零上传');
    } catch { toast('导出失败，换个浏览器试试', true); }
    finally { setBusy(false); }
  }

  return (
    <div className="exporter">
      <div className="exp-head"><b className="serif">年度病历长图</b><span className="mono mute">一图含全套</span></div>
      <div className="poster-frame">
        {url ? <img src={url} alt="病历长图预览" /> : <span className="mute">正在排版…</span>}
        {!ok && <div className="poster-block">先把左边标红的地方改好</div>}
      </div>
      <button className="btn lime" disabled={!ok || busy} onClick={save}>{busy ? '正在出图…' : '导出病历长图 PNG（零上传）'}</button>
      <p className="exp-star">
        觉得好玩？欢迎去{' '}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          <StarIcon size={12} /> GitHub 原仓库点颗星
        </a>
      </p>
      {full && (
        <Modal onClose={() => { URL.revokeObjectURL(full); setFull(null); }}>
          <h3 className="serif">长图好了</h3>
          <p>电脑上已经自动下载；手机上长按图片保存到相册。</p>
          <img className="full-img" src={full} alt="导出的病历长图" />
          <div className="row">
            <a className="btn ghost" href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <StarIcon size={14} /> 去 GitHub 点颗星
            </a>
            <button className="btn" onClick={() => { URL.revokeObjectURL(full); setFull(null); }}>好的</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Visibility({ v, set }: { v: Visibility; set: (v: Visibility) => void }) {
  return (
    <div className="vis" role="radiogroup" aria-label="可见范围">
      {(Object.keys(VISIBILITY) as Visibility[]).map(k => (
        <button key={k} role="radio" aria-checked={v === k} className={v === k ? 'on' : ''} onClick={() => set(k)}>
          <b>{VISIBILITY[k].label}</b><span>{VISIBILITY[k].hint}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- PATCH / DELETE ---------- */
function ManagePanel({ draft, setDraft, ok, mode }: { draft: Draft; setDraft: (d: Draft) => void; ok: boolean; mode: Extract<Mode, { kind: 'manage' }> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const r = draft.report;
      const v = await patchReport(mode.id, mode.token, {
        display_name: draft.display_name.trim() || null, visibility: draft.visibility, top_project_name: r.top_project_name,
        chat_style: { bubbles: r.chat_style.bubbles ?? null, summary: r.chat_style.summary ?? null }, heatmap_stories: r.heatmap_stories,
      });
      mode.onSaved(v); toast('已保存，分享页同步更新');
    } catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await deleteReport(mode.id, mode.token); tokens.drop(mode.id); mode.onDeleted(); }
    catch (e) { toast((e as Error).message, true); setBusy(false); }
  }
  return (
    <div className="share">
      <b className="serif">管理这份在线报告</b>
      <Visibility v={draft.visibility} set={v => setDraft({ ...draft, visibility: v })} />
      <button className="btn red" disabled={!ok || busy} onClick={save}>{busy ? '保存中…' : '保存修改'}</button>
      <button className="btn danger" disabled={busy} onClick={() => setDel(true)}>彻底删除报告</button>
      {del && (
        <Modal onClose={() => !busy && setDel(false)}>
          <h3 className="serif">彻底删除？</h3>
          <p>服务器上的这份报告会被立即抹掉，分享链接随之失效，<b>无法恢复</b>。你本机的 report.json 不受影响。</p>
          <div className="row">
            <button className="btn ghost" disabled={busy} onClick={() => setDel(false)}>算了</button>
            <button className="btn red" disabled={busy} onClick={remove}>{busy ? '删除中…' : '确认删除'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function TokenModal({ id, token, onClose }: { id: string; token: string; onClose: () => void }) {
  const toast = useToast();
  const link = siteBase() + '/r/' + id;
  return (
    <Modal>
      <span className="stamp serif modal-stamp">已发布</span>
      <h3 className="serif">链接生成好了，先存好删除凭证</h3>
      <p>下面这串是这份报告<b>唯一的管理凭证</b>，只显示这一次。凭它才能修改打码或彻底删除。这个浏览器已经帮你记住，换设备就得靠它。</p>
      <div className="token-box">{token}</div>
      <div className="row" style={{ justifyContent: 'flex-start' }}>
        <button className="btn ghost sm" onClick={async () => toast((await copyText(token)) ? '凭证已复制，找个地方存起来' : '复制失败，手动选中吧', false)}>复制凭证</button>
        <button className="btn ghost sm" onClick={async () => toast((await copyText(link)) ? '分享链接已复制' : '复制失败', false)}>复制分享链接</button>
      </div>
      <div className="row"><button className="btn lime" onClick={onClose}>我存好了</button></div>
    </Modal>
  );
}
