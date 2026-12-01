import { sanitizeReportProjects, validateReport } from './data';
import type { Draft, Report } from './types';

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

export const newDraft = (report: Report): Draft => ({ report: sanitizeReportProjects(report), display_name: '', visibility: 'unlisted' });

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

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}
