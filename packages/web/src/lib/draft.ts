import { isLowSample, sanitizeReportProjects, validateReport } from './data';
import { cnText, int, pct, usd } from './format';
import { MODEL_ARCHETYPE, modelDisplayName, PLAYSTYLE, STACK_PATTERN } from './labels';
import type { Draft, PersonaDetail, PlaystyleId, PrivacyPrefs, Report } from './types';

export const DEFAULT_PREFS: PrivacyPrefs = {
  hideUsd: false,
  hideEasterEgg: false,
  hideAutomation: false,
  posterMode: 'full',
  posterCamps: true,
  posterAuto: true,
  posterMemes: true,
};

export function resolvePrefs(p?: Partial<PrivacyPrefs>): PrivacyPrefs {
  return { ...DEFAULT_PREFS, ...(p ?? {}) };
}

export function isAutomationPlaystyle(ps: PlaystyleId | null | undefined): boolean {
  return ps === 'auto_foreman' || ps === 'gate_warden';
}

export function visiblePlaystyle(r: Report, hideAutomation = false): PlaystyleId | null {
  const ps = r.builder_persona.playstyle ?? null;
  if (!ps) return null;
  if (hideAutomation && isAutomationPlaystyle(ps)) return null;
  return ps;
}

/** Base64URL → UTF-8 → JSON. Accepts both `{ report }` and a bare report (what `collector save` writes). */
export function decodeHash(hash: string): Report {
  const b64 = hash.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  const obj = JSON.parse(text);
  return sanitizeReportProjects(validateReport(obj && typeof obj === 'object' && 'report' in obj ? obj.report : obj));
}

export function parseFile(text: string): Report {
  const obj = JSON.parse(text);
  return sanitizeReportProjects(validateReport(obj && typeof obj === 'object' && 'report' in obj && !('schema_version' in obj) ? obj.report : obj));
}

export const newDraft = (report: Report): Draft => ({ report: sanitizeReportProjects(report), display_name: '', visibility: 'unlisted', prefs: { ...DEFAULT_PREFS } });

/* The local draft stays in this tab only (sessionStorage), so a refresh does not lose edits. */
const KEY = 'recap:draft';
export const session = {
  load(): Draft | null {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return null;
      const d = JSON.parse(raw) as Draft;
      d.report = sanitizeReportProjects(validateReport(d.report));
      return d;
    } catch { return null; }
  },
  save(d: Draft) { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* quota */ } },
  clear() { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
};

export const PROMPT = (origin: string) => `请帮我生成我的 2026 AI Builder 年度报告：
1. 读取并严格遵循 ${origin}/collector/start.md 执行本机统计（只读，不修改任何会话记录）。
2. 在本机根据 style-sample.json 帮我脱敏提炼代表性短语、热力图时段弹幕与中文风格评语，并展示摘要。
3. 确认后用官方采集器在默认浏览器打开我的 2026 年报预览页（纯本地加载，我在网页里打完码直接导出长图 PNG）。`;

export function buildTextSummary(draft: Draft, detail: PersonaDetail): string {
  const r = draft.report;
  const prefs = resolvePrefs(draft.prefs);
  const who = draft.display_name.trim() || '匿名 Builder';
  const low = isLowSample(r);
  const auto = !prefs.hideAutomation ? r.automation : undefined;
  const hasAuto = !!auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0;
  const lines: string[] = [];

  lines.push(`【${r.year} AI Builder 年度报告 · ${who}】`);
  if (!low) {
    const psId = visiblePlaystyle(r, prefs.hideAutomation);
    const ps = psId ? PLAYSTYLE[psId]?.name : null;
    lines.push(`人格确诊：${detail.primary.handle} ${detail.primary.title}（确诊度 ${Math.round(r.builder_persona.confidence * 100)}%${ps ? ` · 流派：${ps}` : ''}）`);
  } else {
    lines.push(`年度使用简报（真人有效发言 ${int(r.chat_style.message_count)} 条，省略人格确诊）`);
  }

  const usdPart = prefs.hideUsd ? '' : ` · 估价 ${usd(r.estimated_usd)}`;
  const tokLabel = r.recovered_tokens > 0
    ? `总计 ${cnText(r.total_tokens)} Token（实测 ${cnText(r.observed_tokens)}）`
    : `实测 ${cnText(r.total_tokens)} Token`;
  lines.push(`算力账单：${tokLabel}${usdPart} · 旗舰细糠率 ${pct(r.flagship_token_share)}`);
  const dayPart = hasAuto && auto.human_active_days < r.active_days
    ? `真人活跃 ${int(auto.human_active_days)} 天（含后台 ${int(r.active_days)} 天）`
    : `活跃 ${int(r.active_days)} 天`;
  const autoPart = hasAuto ? `（其中纯后台 ${int(auto.auto_only_sessions)} 场 / ${pct(auto.session_share)}）` : '';
  lines.push(`上工记录：${dayPart} · 最长连续 ${int(r.longest_streak_days)} 天 · 共 ${int(r.total_sessions)} 场对话${autoPart}`);

  const projText = r.top_project_name ? `「${r.top_project_name}」（吞掉 ${pct(r.top_project_share)} Token）` : '已打码';
  const modelPart = r.top_model ? ` · 正宫模型 ${modelDisplayName(r.top_model)}` : '';
  lines.push(`死磕战场：${projText}${modelPart}`);

  if (r.model_insights?.camps.length) {
    const pat = r.model_insights.stack_pattern ? STACK_PATTERN[r.model_insights.stack_pattern]?.title : null;
    const campLine = r.model_insights.camps
      .map(c => `${MODEL_ARCHETYPE[c.camp].label} ${c.token_share > 0 && c.token_share < 0.005 ? '<1%' : pct(c.token_share)}`)
      .join(' / ');
    lines.push(`模型分工${pat ? `（${pat}）` : ''}：${campLine}`);
  }

  if (r.chat_style.bubbles?.length) {
    lines.push(`年度口头禅：${r.chat_style.bubbles.slice(0, 3).map(b => `「${b}」`).join(' ')}`);
  }
  if (r.chat_style.summary) {
    lines.push(`老搭子评语：${r.chat_style.summary}`);
  }
  return lines.join('\n');
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}
