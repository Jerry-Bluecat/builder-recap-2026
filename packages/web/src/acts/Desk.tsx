import { useEffect, useMemo, useRef, useState } from 'react';
import { Act, I } from '../components/Act';
import { REPO_URL, StarIcon } from '../components/Repo';
import { Modal, useToast } from '../components/ui';
import { deleteReport, patchReport, tokens } from '../lib/api';
import { isLowSample, validateReport } from '../lib/data';
import { buildTextSummary, copyText, DEFAULT_PREFS, resolvePrefs } from '../lib/draft';
import { pct, usd } from '../lib/format';
import { detectNaEasterEgg } from '../lib/heat';
import { DAYS, hh, slotLabel, VISIBILITY } from '../lib/labels';
import { selectMemeAlerts } from '../lib/memes';
import { renderLong, toBlob } from '../lib/poster';
import { siteBase } from '../lib/router';
import type { Draft, PersonaDetail, PrivacyPrefs, Report, SharedView, Visibility } from '../lib/types';

const len = (s: string) => [...s].length;
const DEFAULT_SLOT_CAPTIONS: Record<string, string> = {
  peak: '到了这个点，你的发送键就没歇过',
  deep_night: '床头灯还亮着，终端又陪你熬过一轮',
  weekend_burst: '日历说该放假，你跟终端商量再来一轮',
  workday_sprint: '这时候的发送键，比工位闹钟还准时',
};
type Mode = { kind: 'local' } | { kind: 'manage'; id: string; token: string; onSaved: (v: SharedView, sent: Draft) => void; onDeleted: () => void };

export function Desk({ draft, setDraft, original, detail, mode }: {
  draft: Draft; setDraft: (d: Draft) => void; original: Report; detail: PersonaDetail; mode: Mode;
}) {
  const r = draft.report;
  const prefs = resolvePrefs(draft.prefs);
  const errors = useMemo(() => check(draft), [draft]);
  const ok = Object.keys(errors).length === 0;

  const upd = (fn: (r: Report) => void) => {
    const next = structuredClone(draft);
    fn(next.report);
    setDraft(next);
  };
  const updPrefs = (patch: Partial<PrivacyPrefs>) => {
    setDraft({ ...draft, prefs: { ...resolvePrefs(draft.prefs), ...patch } });
  };

  const hasEgg = !!detectNaEasterEgg(original);
  const hasAuto = !!original.automation && (original.automation.auto_only_sessions + original.automation.mixed_sessions) > 0;
  const visibleProjects = r.top_project_name === null ? 0 : Math.max(1, r.top_projects?.length ?? 1);
  const visibleBubbles = r.chat_style.bubbles?.length ?? 0;
  const visibleQuotes = r.heatmap_stories.filter(s => !!s.quote).length;

  const [summaryOpen, setSummaryOpen] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  useEffect(() => { if (errors.summary) setSummaryOpen(true); }, [errors.summary]);
  useEffect(() => { if (errors.stories) setStoriesOpen(true); }, [errors.stories]);

  const strictMask = () => {
    const next = structuredClone(draft);
    next.display_name = '';
    next.report.top_project_name = null;
    delete next.report.top_projects;
    delete next.report.chat_style.bubbles;
    delete next.report.chat_style.summary;
    next.report.heatmap_stories.forEach(s => {
      delete s.quote;
      if (DEFAULT_SLOT_CAPTIONS[s.slot_type]) s.caption = DEFAULT_SLOT_CAPTIONS[s.slot_type];
    });
    next.prefs = { ...resolvePrefs(next.prefs), hideUsd: true, hideEasterEgg: hasEgg, hideAutomation: true };
    setDraft(next);
  };

  const safeShareMask = () => {
    const next = structuredClone(draft);
    next.report.top_project_name = null;
    delete next.report.top_projects;
    next.prefs = { ...resolvePrefs(next.prefs), hideUsd: true, hideEasterEgg: hasEgg };
    setDraft(next);
  };

  const resetAll = () => {
    setDraft({ ...draft, report: structuredClone(original), prefs: { ...DEFAULT_PREFS } });
  };

  return (
    <Act
      n={8}
      title={<>隐私台 · <span className="mark">打完码直接出图</span></>}
      kicker={mode.kind === 'local'
        ? '全程本机浏览器运行，零上传。打好码、选好出图项，直接带走长图 PNG。'
        : '你是这份报告的主人。改完点保存，在线分享页会同步更新。'}
      className="desk-act"
    >
      <div className="desk">
        <div className="desk-form rv" style={I(1)}>
          {/* Live privacy audit strip */}
          <div className="desk-audit" role="status" aria-label="当前隐私状态">
            <span className="da-title mono">隐私体检</span>
            <div className="da-pills mono">
              <span className={'da-pill' + (visibleProjects === 0 ? ' safe' : ' warn')}>
                项目 {visibleProjects === 0 ? '已全隐藏' : `露出 ${visibleProjects} 个`}
              </span>
              <span className={'da-pill' + (visibleBubbles === 0 ? ' safe' : '')}>
                口头禅 {visibleBubbles === 0 ? '已清空' : `${visibleBubbles} 句`}
              </span>
              {r.heatmap_stories.length > 0 && (
                <span className={'da-pill' + (visibleQuotes === 0 ? ' safe' : '')}>
                  原声 {visibleQuotes === 0 ? '已隐藏' : `${visibleQuotes} 条`}
                </span>
              )}
              <span className={'da-pill' + (prefs.hideUsd ? ' safe' : ' warn')}>
                账单 {prefs.hideUsd ? '已打码' : usd(r.estimated_usd)}
              </span>
              {hasEgg && (
                <span className={'da-pill' + (prefs.hideEasterEgg ? ' safe' : ' warn')}>
                  时区彩蛋 {prefs.hideEasterEgg ? '已隐藏' : '已显示'}
                </span>
              )}
              {hasAuto && (
                <span className={'da-pill' + (prefs.hideAutomation ? ' safe' : '')}>
                  后台细节 {prefs.hideAutomation ? '已隐藏' : '已显示'}
                </span>
              )}
            </div>
          </div>

          <div className="desk-quick">
            <button className="btn ghost sm" onClick={safeShareMask}>🛡️ 仅藏敏感（留语录）</button>
            <button className="btn ghost sm" onClick={strictMask}>🙈 最严全打码</button>
            <button className="btn ghost sm" onClick={resetAll}>↺ 恢复原样</button>
          </div>

          <Field label="展示昵称" hint="只印在病历单抬头，最多 64 字。不填就是「匿名 Builder」" err={errors.name}>
            <input aria-label="展示昵称" value={draft.display_name} maxLength={64} placeholder="匿名 Builder" onChange={e => setDraft({ ...draft, display_name: e.target.value })} />
          </Field>

          <Project draft={draft} original={original} upd={upd} err={errors.project} isManage={mode.kind === 'manage'} />

          {/* Privacy & display switches for new v1.1.0 content */}
          <Field
            label="敏感项开关"
            hint={mode.kind === 'manage'
              ? '以下开关仅作用于本机页面预览、导出长图与文字战报，不会改动在线分享页数据'
              : '实时同步影响整页预览、导出长图和文字战报'}
          >
            <div className="priv-grid">
              <ToggleCard
                checked={prefs.hideUsd}
                onChange={v => updPrefs({ hideUsd: v })}
                title="隐藏等值账单（$）"
                desc={prefs.hideUsd ? '已隐藏等值标价，仅保留 Token 与旗舰占比' : `遮住 ${usd(r.estimated_usd)} 标价，保留 Token 与旗舰占比`}
              />
              {hasEgg && (
                <ToggleCard
                  checked={prefs.hideEasterEgg}
                  onChange={v => updPrefs({ hideEasterEgg: v })}
                  title="隐藏时区抓包彩蛋"
                  desc="不暴露本机系统时区与报告时区差异"
                />
              )}
              {hasAuto && (
                <ToggleCard
                  checked={prefs.hideAutomation}
                  onChange={v => updPrefs({ hideAutomation: v })}
                  title="隐藏后台自动化与门禁"
                  desc="收起后台场次分账、替身鉴定与门禁统计"
                />
              )}
            </div>
          </Field>

          <Field label={`年度口头禅 · ${visibleBubbles}/5`} hint="会出现在弹幕和长图里。建议 4–22 字，删掉任何能认出你或公司的内容" err={errors.bubbles}>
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
              {visibleBubbles < 5 && (
                <button className="add" onClick={() => upd(x => { x.chat_style.bubbles = [...(x.chat_style.bubbles ?? []), '']; })}>+ 加一句</button>
              )}
            </div>
          </Field>

          {/* Collapsible summary editor */}
          <div className={'field field-fold' + (errors.summary ? ' bad' : '')}>
            <button type="button" className="fold-head" aria-expanded={summaryOpen} onClick={() => setSummaryOpen(v => !v)}>
              <span className="field-l">老搭子评语</span>
              <span className="fold-meta mono">
                {r.chat_style.summary ? `${len(r.chat_style.summary)} 字` : '已清空'} · {summaryOpen ? '收起 ▴' : '展开编辑 ▾'}
              </span>
            </button>
            {!summaryOpen && r.chat_style.summary && (
              <p className="fold-preview">{r.chat_style.summary}</p>
            )}
            {summaryOpen && (
              <>
                <div className="ta">
                  <textarea aria-label="老搭子评语" rows={3} maxLength={220} value={r.chat_style.summary ?? ''} placeholder="（已清空，不展示）"
                    onChange={e => upd(x => { if (e.target.value) x.chat_style.summary = e.target.value; else delete x.chat_style.summary; })} />
                  <span className="cnt mono">{len(r.chat_style.summary ?? '')}/220</span>
                </div>
                <span className="field-h" role={errors.summary ? 'alert' : undefined}>{errors.summary ?? '10–220 字，清空就不展示'}</span>
              </>
            )}
          </div>

          {/* Collapsible heatmap stories editor */}
          {r.heatmap_stories.length > 0 && (
            <div className={'field field-fold' + (errors.stories ? ' bad' : '')}>
              <div className="fold-bar">
                <button type="button" className="fold-head" aria-expanded={storiesOpen} onClick={() => setStoriesOpen(v => !v)}>
                  <span className="field-l">热力图原声与批注</span>
                  <span className="fold-meta mono">
                    {visibleQuotes > 0 ? `露出 ${visibleQuotes} 条原声` : '原声已全隐藏'} · {storiesOpen ? '收起 ▴' : '展开编辑 ▾'}
                  </span>
                </button>
                {visibleQuotes > 0 && (
                  <button
                    type="button"
                    className="fold-act mono"
                    onClick={() => upd(x => { x.heatmap_stories.forEach(s => delete s.quote); })}
                  >
                    清空原声
                  </button>
                )}
              </div>
              {storiesOpen && (
                <>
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
                  <span className="field-h" role={errors.stories ? 'alert' : undefined}>{errors.stories ?? '原声 2–64 字，可以删；批注 4–120 字，必须留'}</span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="desk-side rv" style={I(2)}>
          <Exporter draft={draft} detail={detail} ok={ok} prefs={prefs} updPrefs={updPrefs} />
          {mode.kind === 'manage' && <ManagePanel draft={draft} setDraft={setDraft} ok={ok} mode={mode} />}
        </div>
      </div>
    </Act>
  );
}

function ToggleCard({ checked, onChange, title, desc }: { checked: boolean; onChange: (v: boolean) => void; title: string; desc: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={'priv-tog' + (checked ? ' on' : '')}
      onClick={() => onChange(!checked)}
    >
      <span className="pt-head">
        <b>{title}</b>
        <i className="pt-sw" aria-hidden />
      </span>
      <span className="pt-desc">{desc}</span>
    </button>
  );
}

function check(d: Draft) {
  const e: Record<string, string> = {};
  const r = d.report;
  if (len(d.display_name) > 64) e.name = '昵称最长 64 字';
  if (r.top_project_name !== null && (len(r.top_project_name) > 40 || !r.top_project_name.trim())) e.project = '项目名 1–40 字，或者直接隐藏';
  if (!e.project && r.top_projects?.some(p => len(p.name) > 40 || !p.name.trim())) e.project = '副项目名需为 1–40 字，不想显示直接点 × 隐藏';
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

function Project({ draft, original, upd, err, isManage }: { draft: Draft; original: Report; upd: (fn: (r: Report) => void) => void; err?: string; isManage: boolean }) {
  const cur = draft.report.top_project_name, orig = original.top_project_name;
  const mode = cur === null ? 'hide' : cur === orig ? 'orig' : 'custom';
  const [custom, setCustom] = useState(mode === 'custom' ? cur! : '某个不能说的项目');
  const origSubs = (original.top_projects ?? []).slice(1, 5);
  const curSubs = cur === null ? [] : (draft.report.top_projects ?? []).slice(1, 5);

  const applyPrimary = (x: Report, name: string, collapseSubs: boolean) => {
    x.top_project_name = name;
    if (isManage && orig !== null && name === orig) {
      if (original.top_projects) x.top_projects = structuredClone(original.top_projects);
      else delete x.top_projects;
      return;
    }
    if (original.top_projects?.length) {
      const existingSubs = collapseSubs ? [] : (x.top_projects ?? []).slice(1);
      x.top_projects = [{ ...original.top_projects[0], name }, ...existingSubs];
    } else {
      delete x.top_projects;
    }
  };

  return (
    <Field
      label="项目名打码"
      hint={isManage
        ? '在线保存时，主项目换代号会自动收起副项目榜、隐藏会清空榜单；副项目逐项编辑仅用于本机导出'
        : '主战项目与 Top 2–5 副项目都可能暴露公司或客户，可分别改代号或隐藏'}
      err={err}
    >
      <div className="seg">
        {orig !== null && <button className={mode === 'orig' ? 'on' : ''} onClick={() => upd(x => {
          if (isManage) {
            x.top_project_name = orig;
            if (original.top_projects) x.top_projects = structuredClone(original.top_projects);
            else delete x.top_projects;
          } else {
            applyPrimary(x, orig, false);
          }
        })}>用原名</button>}
        <button className={mode === 'custom' ? 'on' : ''} onClick={() => upd(x => applyPrimary(x, custom || '某个不能说的项目', isManage || mode === 'orig'))}>换代号</button>
        <button className={mode === 'hide' ? 'on' : ''} onClick={() => upd(x => { x.top_project_name = null; delete x.top_projects; })}>隐藏全部</button>
      </div>
      {mode === 'custom' && <input aria-label="主战项目代号" value={cur!} maxLength={40} onChange={e => { setCustom(e.target.value); upd(x => applyPrimary(x, e.target.value, isManage)); }} />}
      {mode === 'orig' && <span className="field-v serif">{orig}</span>}
      {mode === 'hide' && <span className="field-v"><span className="redact-bar">██████</span> 已全部打码</span>}

      {!isManage && mode !== 'hide' && origSubs.length > 0 && (
        <div className="subproj-box">
          <div className="subproj-head">
            <span className="mono">其余重点副项目（{curSubs.length ? `可见 ${curSubs.length} 个` : '已全部隐藏'}）</span>
            {curSubs.length > 0 ? (
              <button type="button" className="fold-act mono" onClick={() => upd(x => {
                if (x.top_projects?.length) x.top_projects = [x.top_projects[0]];
              })}>隐藏全部副项目</button>
            ) : (
              <button type="button" className="fold-act mono" onClick={() => upd(x => {
                if (original.top_projects?.length) {
                  x.top_projects = [{ ...original.top_projects[0], name: x.top_project_name ?? original.top_projects[0].name }, ...structuredClone(origSubs)];
                }
              })}>恢复副项目</button>
            )}
          </div>
          {curSubs.length > 0 && (
            <div className="subproj-list">
              {curSubs.map((p, idx) => (
                <div key={idx} className="be-row">
                  <span className="sp-rank mono">副{idx + 1}</span>
                  <input
                    aria-label={`可见副项目 ${idx + 1}`}
                    value={p.name}
                    maxLength={40}
                    onChange={e => upd(x => { if (x.top_projects?.[idx + 1]) x.top_projects[idx + 1].name = e.target.value; })}
                  />
                  <span className="sp-share mono">{pct(p.share)}</span>
                  <button className="x" aria-label={`隐藏副项目 ${idx + 1}`} onClick={() => upd(x => {
                    if (x.top_projects) x.top_projects.splice(idx + 1, 1);
                  })}>×</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}

/* ---------- poster preview + PNG + text/JSON takeaway ---------- */
function Exporter({ draft, detail, ok, prefs, updPrefs }: {
  draft: Draft; detail: PersonaDetail; ok: boolean; prefs: PrivacyPrefs; updPrefs: (p: Partial<PrivacyPrefs>) => void;
}) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);
  const r = draft.report;

  const canCamps = (r.model_insights?.camps.length ?? 0) >= 2;
  const canAuto = !prefs.hideAutomation && !!r.automation && (r.automation.auto_only_sessions + r.automation.mixed_sessions) > 0;
  const canMemes = selectMemeAlerts(r, { hideAutomation: prefs.hideAutomation }).length > 0;

  const setPosterMode = (posterMode: 'compact' | 'full') => {
    updPrefs(posterMode === 'full'
      ? { posterMode: 'full', posterCamps: true, posterAuto: true, posterMemes: true }
      : { posterMode: 'compact', posterCamps: false, posterAuto: false, posterMemes: true });
  };

  useEffect(() => {
    if (!ok) {
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
      setUrl(null);
      return;
    }
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const c = await renderLong(draft, detail);
        const u = URL.createObjectURL(await toBlob(c));
        if (dead) return URL.revokeObjectURL(u);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = u; setUrl(u);
      } catch {
        if (!dead) {
          if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
          setUrl(null);
        }
      }
    }, 320);
    return () => { dead = true; clearTimeout(t); };
  }, [draft, detail, ok]);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  async function savePng() {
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

  async function copySummary() {
    const text = buildTextSummary(draft, detail);
    toast((await copyText(text)) ? '脱敏文字战报已复制' : '复制失败，请检查剪贴板权限', false);
  }

  function downloadBackupJson() {
    try {
      const clean = validateReport(structuredClone(draft.report));
      const blob = new Blob([JSON.stringify(clean, null, 2) + '\n'], { type: 'application/json' });
      const u = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: u, download: `builder-recap-${clean.year}-backup.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 3000);
      toast('报告备份 JSON 已下载，下次可直接拖回首页');
    } catch {
      toast('请先修好左侧标红字段', true);
    }
  }

  const backupRetained: string[] = [];
  if (prefs.hideUsd) backupRetained.push('等值估价');
  if (prefs.hideEasterEgg) backupRetained.push('时区彩蛋判定所需的时区与热力图数据');
  if (prefs.hideAutomation && r.automation) backupRetained.push('后台统计');

  return (
    <div className="exporter">
      <div className="exp-head">
        <b className="serif">年度病历长图</b>
        <div className="seg seg-sm" role="group" aria-label="长图版式">
          <button type="button" className={prefs.posterMode === 'full' ? 'on' : ''} onClick={() => setPosterMode('full')}>完整版</button>
          <button type="button" className={prefs.posterMode === 'compact' ? 'on' : ''} onClick={() => setPosterMode('compact')}>精简版</button>
        </div>
      </div>

      {(canCamps || canAuto || canMemes) && (
        <div className="exp-chips" role="group" aria-label="长图模块开关">
          {canCamps && (
            <button type="button" aria-pressed={prefs.posterCamps} className={'exp-chip mono' + (prefs.posterCamps ? ' on' : '')}
              onClick={() => updPrefs({ posterCamps: !prefs.posterCamps })}>
              {prefs.posterCamps ? '✓ ' : '+ '}模型分工
            </button>
          )}
          {canAuto && (
            <button type="button" aria-pressed={prefs.posterAuto} className={'exp-chip mono' + (prefs.posterAuto ? ' on' : '')}
              onClick={() => updPrefs({ posterAuto: !prefs.posterAuto })}>
              {prefs.posterAuto ? '✓ ' : '+ '}后台门禁
            </button>
          )}
          {canMemes && (
            <button type="button" aria-pressed={prefs.posterMemes} className={'exp-chip mono' + (prefs.posterMemes ? ' on' : '')}
              onClick={() => updPrefs({ posterMemes: !prefs.posterMemes })}>
              {prefs.posterMemes ? '✓ ' : '+ '}名场面
            </button>
          )}
        </div>
      )}

      <div className="poster-frame">
        {url ? <img src={url} alt="病历长图预览" /> : <span className="mute">正在排版…</span>}
        {!ok && <div className="poster-block">先把左边标红的地方改好</div>}
      </div>

      <button className="btn lime" disabled={!ok || busy} onClick={savePng}>{busy ? '正在出图…' : '导出病历长图 PNG（零上传）'}</button>

      <div className="exp-sub-acts">
        <button type="button" className="btn ghost sm" disabled={!ok} onClick={copySummary}>复制文字战报</button>
        <button type="button" className="btn ghost sm" disabled={!ok} onClick={downloadBackupJson}>下载报告备份</button>
      </div>
      <p className="exp-backup-note">
        备份 JSON 保存当前编辑后的项目名、口头禅、评语、热力图原声与批注，同时保留原始估价、时区、热力图及原有后台统计以便再次导入
        {backupRetained.length > 0 ? `（当前已勾选隐藏的${backupRetained.join('、')}仍会随备份保存；对外分享请发 PNG 或文字战报）` : '；对外打码分享请发 PNG 或文字战报'}。
      </p>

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
    const sent = draft;
    try {
      const r = sent.report;
      const v = await patchReport(mode.id, mode.token, {
        display_name: sent.display_name.trim() || null, visibility: sent.visibility, top_project_name: r.top_project_name,
        chat_style: { bubbles: r.chat_style.bubbles ?? null, summary: r.chat_style.summary ?? null }, heatmap_stories: r.heatmap_stories,
      });
      mode.onSaved(v, sent); toast('已保存昵称、主项目与语录设置，分享页同步更新');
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
