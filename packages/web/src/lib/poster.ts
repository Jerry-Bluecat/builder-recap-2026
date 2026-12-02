import { badgeSVG, badgeURL, emblemSVG, stickerURL, svgURL } from './emblem';
import { catalog, isLowSample, personaOf } from './data';
import { resolvePrefs, visiblePlaystyle } from './draft';
import { certNo, cnText, int, pct, usd } from './format';
import { detectNaEasterEgg, heatColor } from './heat';
import { secondaryIconSVG, type SecondaryIconId } from './icons';
import { DAYS, hh, INTENT, MODEL_ARCHETYPE, modelDisplayName, PLAYSTYLE, slotLabel, STACK_PATTERN } from './labels';
import { orderBadgesForDisplay, selectMemeAlerts, visibleShownFacts, type MemeAlertCard } from './memes';
import type { Draft, PersonaDetail, PrivacyPrefs } from './types';

const C = {
  ink: '#0d0c0a', ink2: '#151310', ink3: '#1f1c17', ink4: '#2a261f', paper: '#f3ede2', paper2: '#cfc6b6', mute: '#8d8576',
  line: 'rgba(243,237,226,.14)', red: '#ff4b2b', lime: '#d4ff3f', wx: '#95ec69', amber: '#ffb830', blue: '#8fd3ff',
};
const SERIF = '"Noto Serif SC", "Songti SC", "STSong", serif';
const SANS = '"PingFang SC", "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const W = 1080, PAD = 64, INNER = W - PAD * 2;
const sharePct = (x: number) => (x > 0 && x < 0.005 ? '<1%' : pct(x));

type Ctx = CanvasRenderingContext2D;
const f = (w: number, s: number, fam: string) => `${w} ${s}px ${fam}`;

function img(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
const secondaryIconCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadSecondaryIcon(id: SecondaryIconId, color: string, size = 24): Promise<HTMLImageElement | null> {
  const key = `${id}:${color}:${size}`;
  const hit = secondaryIconCache.get(key);
  if (hit) return hit;
  const p = img(svgURL(secondaryIconSVG(id, color, size))).catch(() => null);
  secondaryIconCache.set(key, p);
  return p;
}
async function ensureFonts(texts: string[]) {
  const all = texts.join('');
  await Promise.all([
    document.fonts.load(f(900, 40, SERIF), all), document.fonts.load(f(700, 40, SERIF), all),
    document.fonts.load(f(700, 40, MONO), all), document.fonts.load(f(500, 40, MONO), all),
  ]).catch(() => {});
}

function wrap(ctx: Ctx, text: string, max: number): string[] {
  const tokens = text.match(/[A-Za-z0-9_.\-%$@/:<>]+|\s+|./gu) ?? [];
  const lines: string[] = []; let cur = '';
  const pushOversize = (tok: string) => {
    for (const ch of [...tok]) {
      if (ctx.measureText(cur + ch).width > max && cur) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
  };
  for (const t of tokens) {
    const next = cur + t;
    if (ctx.measureText(next).width > max) {
      if (cur.trim()) {
        if (/^[，。！？、；：」』）》,.!?]$/.test(t)) { lines.push(next); cur = ''; continue; }
        lines.push(cur); cur = '';
      }
      const trimmed = t.trimStart();
      if (ctx.measureText(trimmed).width > max) pushOversize(trimmed);
      else cur = trimmed;
    } else cur = next;
  }
  if (cur.trim()) lines.push(cur);
  return lines;
}
function text(ctx: Ctx, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
}
function para(ctx: Ctx, s: string, x: number, y: number, max: number, font: string, color: string, lh: number, maxLines = 99) {
  ctx.font = font;
  let lines = wrap(ctx, s, max);
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/u, '…'); }
  lines.forEach((l, i) => text(ctx, l, x, y + i * lh, font, color));
  return lines.length * lh;
}
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
}
function grain(ctx: Ctx, w: number, h: number) {
  const n = document.createElement('canvas'); n.width = n.height = 160;
  const g = n.getContext('2d')!; const d = g.createImageData(160, 160);
  let s = 7;
  for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; const v = s % 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 14; }
  g.putImageData(d, 0, 0);
  ctx.fillStyle = ctx.createPattern(n, 'repeat')!; ctx.fillRect(0, 0, w, h);
}
function bg(ctx: Ctx, h: number) {
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, h);
  const g = ctx.createRadialGradient(W * 0.82, 160, 0, W * 0.82, 160, 820);
  g.addColorStop(0, 'rgba(255,75,43,.22)'); g.addColorStop(1, 'rgba(255,75,43,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  grain(ctx, W, h);
}
function fitText(ctx: Ctx, s: string, maxW: number, font: string): string {
  ctx.font = font;
  if (ctx.measureText(s).width <= maxW) return s;
  const chars = [...s];
  let out = '';
  for (const ch of chars) {
    if (ctx.measureText(out + ch + '…').width > maxW) break;
    out += ch;
  }
  return out + '…';
}
function clampLines(ctx: Ctx, s: string, maxW: number, font: string, maxLines: number): string[] {
  ctx.font = font;
  const lines = wrap(ctx, s, maxW);
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), fitText(ctx, lines.slice(maxLines - 1).join(''), maxW, font)];
}
/** Distribute a total pixel width across positive weights with a floor per item, summing cleanly to totalW. */
function allocateWidths(weights: number[], totalW: number, gap: number, minW = 14): number[] {
  const n = weights.length;
  if (!n) return [];
  const usable = Math.max(n * minW, totalW - gap * (n - 1));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map(w => Math.max(minW, (w / sum) * usable));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const scale = usable / rawSum;
  return raw.map(w => w * scale);
}
function header(ctx: Ctx, d: Draft, right: string) {
  const r = d.report;
  const insufficient = isLowSample(r);
  const codeTag = insufficient ? 'LOW' : r.builder_persona.primary_code;
  const titleText = insufficient ? `${r.year} AI BUILDER 年度简报` : `${r.year} AI BUILDER 病历确诊单`;
  const noText = `No. BR-${r.year}-${codeTag}-${certNo(r.generated_at + r.total_tokens)}`;
  ctx.strokeStyle = C.red; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(PAD + 26, 86, 26, 0, Math.PI * 2); ctx.stroke();
  text(ctx, '诊', PAD + 26, 97, f(900, 28, SERIF), C.red, 'center');
  text(ctx, titleText, PAD + 66, 80, f(700, 20, SANS), C.paper);
  text(ctx, noText, PAD + 66, 108, f(500, 15, MONO), C.mute);
  ctx.font = f(700, 20, SANS); const w1 = ctx.measureText(titleText).width;
  ctx.font = f(500, 15, MONO); const w2 = ctx.measureText(noText).width;
  const maxRightW = Math.max(180, INNER - 66 - Math.max(w1, w2) - 24);
  const rightFont = f(700, 22, SANS);
  text(ctx, fitText(ctx, right, maxRightW, rightFont), W - PAD, 96, rightFont, C.paper2, 'right');
}
function footer(ctx: Ctx, y: number, insufficient = false) {
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
  text(ctx, 'github.com/Simonlau4/builder-recap-2026', PAD, y + 46, f(700, 20, MONO), C.paper);
  text(ctx, insufficient ? 'AI Builder 年度使用简报 · 仅含脱敏聚合指标' : 'AI Builder 病历确诊单 · 仅含脱敏聚合指标', W - PAD, y + 46, f(500, 17, SANS), C.mute, 'right');
}
function bubbleRight(ctx: Ctx, s: string, rightX: number, y: number, max: number, size = 26) {
  ctx.font = f(600, size, SANS);
  const lines = wrap(ctx, s, max);
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 40, lh = size * 1.42, h = lines.length * lh + 26;
  const x = rightX - 66 - w;
  rr(ctx, x, y, w, h, 14); ctx.fillStyle = C.wx; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + w, y + 20); ctx.lineTo(x + w + 10, y + 27); ctx.lineTo(x + w, y + 34); ctx.fill();
  lines.forEach((l, i) => text(ctx, l, x + 20, y + 13 + size + i * lh - size * 0.16, f(600, size, SANS), '#111'));
  rr(ctx, rightX - 50, y, 50, 50, 10); ctx.fillStyle = C.paper; ctx.fill();
  text(ctx, '你', rightX - 25, y + 34, f(700, 22, SANS), C.ink, 'center');
  return h;
}
function bubbleLeft(ctx: Ctx, s: string, x: number, y: number, max: number, label = 'AI') {
  rr(ctx, x, y, 50, 50, 10); ctx.fillStyle = C.red; ctx.fill();
  text(ctx, label, x + 25, y + 33, f(700, 19, MONO), '#fff', 'center');
  ctx.font = f(500, 25, SANS);
  const lines = wrap(ctx, s, max - 108);
  const lh = 37, h = lines.length * lh + 30;
  const bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 40;
  rr(ctx, x + 66, y, bw, h, 14); ctx.fillStyle = C.paper; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 66, y + 20); ctx.lineTo(x + 56, y + 27); ctx.lineTo(x + 66, y + 34); ctx.fill();
  lines.forEach((l, i) => text(ctx, l, x + 86, y + 41 + i * lh, f(500, 25, SANS), C.ink));
  return h;
}
function stamp(ctx: Ctx, x: number, y: number, label = '已确诊') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.2);
  ctx.strokeStyle = C.red; ctx.lineWidth = 4.5; rr(ctx, -82, -36, 164, 72, 10); ctx.stroke();
  ctx.lineWidth = 1.8; rr(ctx, -73, -28, 146, 56, 7); ctx.stroke();
  text(ctx, label, 0, 14, f(900, 38, SERIF), C.red, 'center');
  ctx.restore();
}
async function drawEmblem(ctx: Ctx, code: string, motif: string, x: number, y: number, size: number, colors?: object, handle?: string) {
  let im: HTMLImageElement;
  try { im = await img(stickerURL(code)); }
  catch { im = await img(svgURL(emblemSVG(code, motif, colors as never, 'monospace', handle))); }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.48)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
  ctx.drawImage(im, x, y, size, size);
  ctx.restore();
}

function heatmapBlock(ctx: Ctx, d: Draft, prefs: PrivacyPrefs, y: number) {
  const r = d.report, grid = r.heatmap_7x24, max = Math.max(1, ...grid.flat());
  const lab = 58, gw = INNER - lab, cw = gw / 24, ch = 26;
  text(ctx, '7×24 赛博生物钟', PAD, y + 26, f(900, 30, SERIF), C.paper);
  text(ctx, `凌晨 02:00–05:30 占 ${pct(r.night_owl_share, 1)}`, W - PAD, y + 26, f(500, 18, MONO), C.mute, 'right');
  y += 50;
  for (let h = 0; h < 24; h += 3) text(ctx, String(h).padStart(2, '0'), PAD + lab + h * cw + cw / 2, y + 12, f(500, 14, MONO), C.mute, 'center');
  y += 22;
  const s0 = r.heatmap_stories[0];
  grid.forEach((row, di) => {
    text(ctx, DAYS[di], PAD, y + di * (ch + 4) + 19, f(600, 16, SANS), di >= 5 ? C.paper : C.paper2);
    row.forEach((v, hi) => {
      rr(ctx, PAD + lab + hi * cw + 2, y + di * (ch + 4), cw - 4, ch, 5);
      ctx.fillStyle = v ? heatColor(v / max) : C.ink3; ctx.fill();
    });
  });
  if (s0) {
    const cx = PAD + lab + s0.hour * cw, cy = y + s0.day * (ch + 4);
    ctx.strokeStyle = C.lime; ctx.lineWidth = 3.5; rr(ctx, cx - 2, cy - 4, cw + 1, ch + 8, 7); ctx.stroke();
  }
  y += 7 * (ch + 4) + 14;
  if (s0) {
    const l = slotLabel(s0.slot_type, s0.day);
    text(ctx, `${l.emoji} ${l.label} · ${DAYS[s0.day]} ${hh(s0.hour)} · ${int(s0.count)} 条` + (s0.top_intent ? ` · 主攻${INTENT[s0.top_intent]}` : ''), PAD, y + 26, f(700, 21, SANS), C.lime);
    y += 42;
    if (s0.quote) y += bubbleRight(ctx, s0.quote, W - PAD, y, 600, 24) + 16;
    text(ctx, '批注', PAD, y + 22, f(700, 17, SANS), C.red);
    y += para(ctx, s0.caption, PAD + 50, y + 24, INNER - 50, f(700, 24, SERIF), C.red, 34, 2) + 6;
  }
  const egg = prefs.hideEasterEgg ? null : detectNaEasterEgg(r);
  const auto = prefs.hideAutomation ? undefined : r.automation;
  const flipped = !!auto && auto.clock_flipped && r.chat_style.message_count >= 30 && auto.night_messages >= 5;
  if (flipped && auto) {
    y += 10;
    rr(ctx, PAD, y, INNER, 58, 12);
    ctx.fillStyle = 'rgba(255,75,43,.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,75,43,.55)'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '替身熬夜', PAD + 20, y + 36, f(800, 18, SANS), C.red);
    const flFont = f(700, 21, SERIF);
    text(ctx, fitText(ctx, `凌晨亮灯 ${pct(auto.night_share)} 为后台自动化值班，摘掉后你其实是阳间作息`, INNER - 134, flFont), PAD + 116, y + 37, flFont, C.lime);
    y += 58;
  }
  if (egg) {
    y += 10;
    rr(ctx, PAD, y, INNER, 58, 12);
    ctx.fillStyle = 'rgba(255,75,43,.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,75,43,.55)'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '抓包彩蛋', PAD + 20, y + 36, f(800, 18, SANS), C.red);
    const egFont = f(700, 23, SERIF);
    text(ctx, fitText(ctx, egg.message, INNER - 134, egFont), PAD + 116, y + 37, egFont, C.lime);
    y += 58;
  }
  return y;
}

function compactAxes(ctx: Ctx, d: Draft, y: number) {
  const bp = d.report.builder_persona, a = bp.axis_scores, ax = catalog.axes;
  const rows: [string, string, number, any, number][] = [
    ['D', 'N', a.clock_night, ax.clock, 0], ['B', 'V', a.prompting_verbose, ax.prompting, 1], ['P', 'R', a.temperament_roast, ax.temperament, 2],
  ];
  for (const [l, r_, v, meta, idx] of rows) {
    const left = bp.primary_code[idx] === l;
    const pctNum = Math.round(Math.max(v, 1 - v) * 100);
    text(ctx, meta.poles[l].name + (left ? ` ${pctNum}%` : ''), PAD, y + 18, f(700, 19, SANS), left ? C.lime : C.mute);
    text(ctx, meta.label, W / 2, y + 18, f(500, 16, SANS), C.mute, 'center');
    text(ctx, (!left ? `${pctNum}% ` : '') + meta.poles[r_].name, W - PAD, y + 18, f(700, 19, SANS), !left ? C.lime : C.mute, 'right');
    y += 28;
    rr(ctx, PAD, y, INNER, 10, 5); ctx.fillStyle = C.ink4; ctx.fill();
    const x0 = PAD + INNER * Math.min(v, 0.5), x1 = PAD + INNER * Math.max(v, 0.5);
    rr(ctx, x0, y, Math.max(6, x1 - x0), 10, 5); ctx.fillStyle = C.lime; ctx.fill();
    ctx.beginPath(); ctx.arc(PAD + INNER * v, y + 5, 9, 0, Math.PI * 2); ctx.fillStyle = C.paper; ctx.fill();
    y += 30;
  }
  const sum = a.craft_a + a.craft_f + a.craft_x || 1;
  const parts: [string, number][] = ([['A', a.craft_a / sum], ['F', a.craft_f / sum], ['X', a.craft_x / sum]] as [string, number][]).filter(([, v]) => v > 0);
  const win = d.report.builder_persona.primary_code[3];
  const gap = 8;
  const widths = allocateWidths(parts.map(([, v]) => v), INNER, gap, 64);
  let x = PAD;
  parts.forEach(([k, v], i) => {
    const w = widths[i];
    rr(ctx, x, y, w, 44, 9); ctx.fillStyle = k === win ? C.red : C.ink3; ctx.fill();
    const label = w >= 145 ? `${ax.craft.poles[k].name} ${Math.round(v * 100)}%` : w >= 78 ? ax.craft.poles[k].name : `${Math.round(v * 100)}%`;
    text(ctx, fitText(ctx, label, w - 16, f(700, 18, SANS)), x + w / 2, y + 29, f(700, 18, SANS), k === win ? '#fff' : C.paper2, 'center');
    x += w + gap;
  });
  return y + 44;
}

function statsGrid(ctx: Ctx, d: Draft, prefs: PrivacyPrefs, y: number, suppress429Sub = false) {
  const r = d.report;
  const ratio = r.user_chars ? r.assistant_chars / r.user_chars : 0;
  const ratioTxt = !r.user_chars ? '—' : ratio < 2 ? `1:${ratio.toFixed(1)}` : `1:${int(Math.round(ratio))}`;
  const agentsOn = r.agents.filter(a => a.sessions > 0).length;
  const auto = prefs.hideAutomation ? undefined : r.automation;
  const hasAuto = !!auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0;
  const displayDays = hasAuto && auto.human_active_days < r.active_days ? auto.human_active_days : r.active_days;
  const daysSub = hasAuto && auto.human_active_days < r.active_days
    ? `含后台 ${int(r.active_days)} 天 · 纯后台 ${pct(auto.session_share)}`
    : hasAuto ? `共 ${int(r.total_sessions)} 场 · 纯后台 ${pct(auto.session_share)}` : `共 ${int(r.total_sessions)} 场对话`;
  const tokenSub = prefs.hideUsd
    ? `旗舰细糠占比 ${pct(r.flagship_token_share)} · ${int(r.active_model_count)} 款模型`
    : `估价 ${usd(r.estimated_usd)} · 细糠 ${pct(r.flagship_token_share)}`;
  const falseOps = r.vibe_notes?.operate_false_swears ?? 0;
  const swearSub = r.swear_count === 0
    ? (falseOps > 0 ? `零脏话 · 平反 ${int(falseOps)} 处「我操作」` : '全年零脏话')
    : r.swear_top_word ? `最爱「${r.swear_top_word}」` : '偶尔红温';
  const meritSub = !suppress429Sub && r.rate_limit_hits !== null
    ? `429 限流 ${int(r.rate_limit_hits)} 次`
    : `每百句 ${Math.round(r.chat_style.polite_share * 100)} 句客气`;

  const items = [
    { k: hasAuto && auto.human_active_days < r.active_days ? '真人作战' : '并肩作战', v: int(displayDays), u: '天', sub: daysSub },
    { k: '烧掉 Token', v: cnText(r.total_tokens), u: '', sub: tokenSub },
    { k: '最长连续', v: int(r.longest_streak_days), u: '天', sub: `${agentsOn} 款 Agent 轮班` },
    { k: '嘴硬字数比', v: ratioTxt, u: '', sub: `你 ${cnText(r.user_chars)} / AI ${cnText(r.assistant_chars)}` },
    { k: '国粹输出', v: int(r.swear_count), u: '处', sub: swearSub, hot: r.swear_count > 0 },
    { k: '赛博功德', v: '+' + int(r.polite_count), u: '', sub: meritSub, lime: true },
  ];
  const gap = 14, cw = (INNER - gap * 2) / 3, ch = 128;
  const subFont = f(500, 15, SANS);
  items.forEach((it, idx) => {
    const col = idx % 3, row = Math.floor(idx / 3);
    const x = PAD + col * (cw + gap), yy = y + row * (ch + gap);
    rr(ctx, x, yy, cw, ch, 16); ctx.fillStyle = C.ink2; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, it.k, x + 22, yy + 34, f(600, 17, SANS), C.mute);
    const vFont = f(700, it.v.length >= 6 ? 34 : 42, MONO);
    ctx.font = vFont; const vw = ctx.measureText(it.v).width;
    text(ctx, it.v, x + 22, yy + 84, vFont, it.hot ? C.red : it.lime ? C.lime : C.paper);
    if (it.u) text(ctx, it.u, x + 22 + vw + 6, yy + 84, f(700, 19, SANS), C.paper2);
    text(ctx, fitText(ctx, it.sub, cw - 44, subFont), x + 22, yy + 112, subFont, C.mute);
  });
  return y + ch * 2 + gap;
}

/** Adaptive Model Camp Division block: 2 camps = 1x2, 3 camps = 1x3, 4 camps = 2x2 (zero orphan empty cell). */
function campDivisionBlock(ctx: Ctx, d: Draft, prefs: PrivacyPrefs, y: number): number {
  const insights = d.report.model_insights;
  if (!prefs.posterCamps || !insights || insights.camps.length < 2) return y;
  const camps = insights.camps.slice(0, 4);
  const stackTitle = insights.stack_pattern ? STACK_PATTERN[insights.stack_pattern]?.title : null;
  const totalMsgs = d.report.chat_style.message_count;

  text(ctx, '模型阵营分工', PAD, y + 26, f(900, 28, SERIF), C.paper);
  if (stackTitle) text(ctx, stackTitle, W - PAD, y + 26, f(700, 20, SERIF), C.lime, 'right');
  y += 42;

  // Full-width proportional stacked bar against true 100% denominator (uncovered remainder stays gray; zero-token camps omit segment)
  rr(ctx, PAD, y, INNER, 18, 6); ctx.fillStyle = C.ink4; ctx.fill();
  const posCamps = camps.filter(c => c.token_share > 0);
  if (posCamps.length) {
    const sumShare = posCamps.reduce((s, c) => s + c.token_share, 0);
    const denom = Math.max(1, sumShare);
    const coveredW = INNER * Math.min(1, sumShare / denom);
    const barGap = posCamps.length > 1 && coveredW >= posCamps.length * 4 ? 2 : 0;
    const usableW = Math.max(0, coveredW - barGap * (posCamps.length - 1));
    let bx = PAD;
    posCamps.forEach(c => {
      const w = (c.token_share / sumShare) * usableW;
      if (w > 0) {
        const meta = MODEL_ARCHETYPE[c.camp];
        rr(ctx, bx, y, w, 18, Math.min(6, w / 2));
        ctx.fillStyle = meta.color;
        ctx.fill();
        bx += w + barGap;
      }
    });
  }
  y += 30;

  // Adaptive grid: 2 -> 2 cols, 3 -> 3 cols, 4 -> 2 cols (always 100% filled rows!)
  const cols = camps.length === 3 ? 3 : 2;
  const gap = 12;
  const cw = (INNER - gap * (cols - 1)) / cols;
  const ch = 104;
  const rows = Math.ceil(camps.length / cols);
  const compactCol = cols === 3;

  camps.forEach((c, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const x = PAD + col * (cw + gap), yy = y + row * (ch + gap);
    const meta = MODEL_ARCHETYPE[c.camp];
    const mShare = totalMsgs > 0 && c.human_messages > 0 ? c.human_messages / totalMsgs : 0;

    rr(ctx, x, yy, cw, ch, 14);
    ctx.fillStyle = C.ink2; ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();

    // Brand dot + label + token share
    rr(ctx, x + 18, yy + 22, 10, 10, 3); ctx.fillStyle = meta.color; ctx.fill();
    const nameFont = f(700, compactCol ? 17 : 19, SANS);
    const shareText = `算力 ${sharePct(c.token_share)}`;
    const shareFont = f(700, compactCol ? 15 : 17, MONO);
    ctx.font = shareFont; const sw = ctx.measureText(shareText).width;
    text(ctx, fitText(ctx, meta.label, cw - 36 - sw - 20, nameFont), x + 36, yy + 33, nameFont, C.paper);
    text(ctx, shareText, x + cw - 18, yy + 33, shareFont, meta.color, 'right');

    // Dual micro bars (token share + human interaction share)
    const trackW = cw - 36;
    rr(ctx, x + 18, yy + 48, trackW, 7, 4); ctx.fillStyle = C.ink4; ctx.fill();
    if (c.token_share > 0) {
      rr(ctx, x + 18, yy + 48, Math.max(6, trackW * Math.min(1, c.token_share)), 7, 4); ctx.fillStyle = meta.color; ctx.fill();
    }
    if (mShare > 0) {
      rr(ctx, x + 18, yy + 60, trackW, 5, 3); ctx.fillStyle = C.ink4; ctx.fill();
      rr(ctx, x + 18, yy + 60, Math.max(8, trackW * Math.min(1, mShare)), 5, 3); ctx.fillStyle = C.lime; ctx.fill();
    }

    // Concise metadata footer
    const parts: string[] = [];
    if (c.human_messages > 0) parts.push(`互动 ${sharePct(mShare)} · ${int(c.human_messages)} 句`);
    else parts.push(`${int(c.sessions)} 场`);
    if (!prefs.hideAutomation && c.auto_token_share >= 0.2) parts.push(`后台 ${pct(c.auto_token_share)}`);
    else if (c.swear_count > 0) parts.push(`挨骂 ${int(c.swear_count)} 处`);
    const metaFont = f(500, compactCol ? 13 : 14, MONO);
    text(ctx, fitText(ctx, parts.join(' · '), trackW, metaFont), x + 18, yy + 88, metaFont, C.mute);
  });

  return y + rows * ch + (rows - 1) * gap + 32;
}

/** Adaptive Automation & Guardrail summary block: stretches active metrics evenly across 100% width. */
function automationBlock(ctx: Ctx, d: Draft, prefs: PrivacyPrefs, y: number): number {
  const r = d.report;
  const auto = prefs.hideAutomation ? undefined : r.automation;
  if (!prefs.posterAuto || !auto || (auto.auto_only_sessions + auto.mixed_sessions) === 0) return y;

  const metrics: { k: string; v: string; accent: string }[] = [
    { k: '后台线程', v: int(auto.threads) + ' 条', accent: C.paper },
    { k: '触发任务', v: int(auto.messages) + ' 轮', accent: C.paper },
  ];
  if ((auto.guard_rules ?? 0) > 0) metrics.push({ k: '门禁防线', v: int(auto.guard_rules!) + ' 轮', accent: C.amber });
  if ((r.vibe_notes?.ask_back_count ?? 0) >= 5) metrics.push({ k: 'AI 敲门', v: int(r.vibe_notes!.ask_back_count!) + ' 次', accent: C.lime });
  else if ((auto.aborted_runs ?? 0) > 0) metrics.push({ k: '中断停跑', v: int(auto.aborted_runs!) + ' 次', accent: C.red });

  const cardH = 176;
  rr(ctx, PAD, y, INNER, cardH, 18);
  ctx.fillStyle = C.ink2; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,48,.32)'; ctx.lineWidth = 1.4; ctx.stroke();

  text(ctx, '后台自动化与门禁分账', PAD + 24, y + 36, f(900, 22, SERIF), C.paper);
  const headRight = `纯后台占会话 ${pct(auto.session_share)} · 占实测算力 ${pct(auto.token_share)}`;
  text(ctx, fitText(ctx, headRight, INNER - 280, f(700, 16, MONO)), W - PAD - 24, y + 36, f(700, 16, MONO), C.amber, 'right');

  // Split bar
  const segs: { val: number; color: string; label: string }[] = [];
  if (auto.human_only_sessions > 0) segs.push({ val: auto.human_only_sessions, color: C.lime, label: `真人独聊 ${int(auto.human_only_sessions)} 场` });
  if (auto.mixed_sessions > 0) segs.push({ val: auto.mixed_sessions, color: C.amber, label: `人机混跑 ${int(auto.mixed_sessions)} 场` });
  if (auto.auto_only_sessions > 0) segs.push({ val: auto.auto_only_sessions, color: C.red, label: `纯后台 ${int(auto.auto_only_sessions)} 场` });
  const barX = PAD + 24, barW = INNER - 48, barGap = 4;
  const segWs = allocateWidths(segs.map(s => s.val), barW, barGap, 16);
  let sx = barX;
  segs.forEach((s, i) => {
    rr(ctx, sx, y + 52, segWs[i], 12, 6);
    ctx.fillStyle = s.color; ctx.fill();
    sx += segWs[i] + barGap;
  });
  text(ctx, fitText(ctx, segs.map(s => s.label).join('  ·  '), barW, f(500, 14, MONO)), barX, y + 84, f(500, 14, MONO), C.paper2);

  // Evenly stretched metric cells across barW (zero trailing empty space!)
  const mGap = 10;
  const mw = (barW - mGap * (metrics.length - 1)) / metrics.length;
  metrics.forEach((m, i) => {
    const mx = barX + i * (mw + mGap), my = y + 98;
    rr(ctx, mx, my, mw, 58, 10);
    ctx.fillStyle = C.ink3; ctx.fill();
    text(ctx, m.k, mx + 14, my + 22, f(600, 13, SANS), C.mute);
    text(ctx, fitText(ctx, m.v, mw - 28, f(700, 20, MONO)), mx + 14, my + 48, f(700, 20, MONO), m.accent);
  });

  return y + cardH + 32;
}

/** Adaptive Meme Alerts block: 2 equal-height side-by-side cards in full mode when >=2 memes, else crisp single banner. */
async function memeAlertsBlock(ctx: Ctx, memes: MemeAlertCard[], prefs: PrivacyPrefs, y: number): Promise<number> {
  if (!prefs.posterMemes || !memes.length) return y;
  const accentOf = (t: MemeAlertCard['tone']) => (t === 'red' ? C.red : t === 'lime' ? C.lime : t === 'blue' ? C.blue : C.amber);
  const tintOf = (t: MemeAlertCard['tone']) => (t === 'red' ? 'rgba(255,75,43,.14)' : t === 'lime' ? 'rgba(212,255,63,.13)' : t === 'blue' ? 'rgba(143,211,255,.14)' : 'rgba(255,184,48,.14)');
  const ringOf = (t: MemeAlertCard['tone']) => (t === 'red' ? 'rgba(255,75,43,.45)' : t === 'lime' ? 'rgba(212,255,63,.42)' : t === 'blue' ? 'rgba(143,211,255,.45)' : 'rgba(255,184,48,.45)');

  if (prefs.posterMode === 'full' && memes.length >= 2) {
    const pair = memes.slice(0, 2);
    const icons = await Promise.all(pair.map(m => loadSecondaryIcon(m.icon, accentOf(m.tone), 24)));
    const gap = 14;
    const cw = (INNER - gap) / 2;
    const bodyFont = f(500, 16, SANS);
    ctx.font = bodyFont;
    const wrapped = pair.map(m => {
      const lines = wrap(ctx, m.posterLine, cw - 36);
      if (lines.length <= 2) return lines;
      return [lines[0], fitText(ctx, lines.slice(1).join(''), cw - 36, bodyFont)];
    });
    const maxLines = Math.max(...wrapped.map(w => w.length), 1);
    const cardH = 88 + maxLines * 24 + 16;

    pair.forEach((m, i) => {
      const x = PAD + i * (cw + gap);
      const accent = accentOf(m.tone);
      const iconImg = icons[i];
      rr(ctx, x, y, cw, cardH, 16);
      ctx.fillStyle = C.ink2; ctx.fill();
      ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();

      let codeX = x + 18;
      if (iconImg) {
        rr(ctx, x + 18, y + 14, 28, 28, 8);
        ctx.fillStyle = tintOf(m.tone); ctx.fill();
        ctx.strokeStyle = ringOf(m.tone); ctx.lineWidth = 1.1; ctx.stroke();
        ctx.drawImage(iconImg, x + 23, y + 19, 18, 18);
        codeX = x + 54;
      }
      text(ctx, fitText(ctx, m.code, x + cw - 18 - codeX, f(700, 13, MONO)), codeX, y + 33, f(700, 13, MONO), accent);
      text(ctx, fitText(ctx, m.title, cw - 36, f(900, 21, SERIF)), x + 18, y + 66, f(900, 21, SERIF), C.paper);
      wrapped[i].forEach((l, li) => text(ctx, l, x + 18, y + 94 + li * 24, bodyFont, C.paper2));
    });
    return y + cardH + 32;
  }

  const topMeme = memes[0];
  const accent = accentOf(topMeme.tone);
  const iconImg = await loadSecondaryIcon(topMeme.icon, accent, 22);
  rr(ctx, PAD, y, INNER, 58, 12);
  ctx.fillStyle = C.ink2; ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 1.6; ctx.stroke();
  let labelX = PAD + 20;
  if (iconImg) {
    rr(ctx, PAD + 16, y + 16, 26, 26, 7);
    ctx.fillStyle = tintOf(topMeme.tone); ctx.fill();
    ctx.strokeStyle = ringOf(topMeme.tone); ctx.lineWidth = 1.1; ctx.stroke();
    ctx.drawImage(iconImg, PAD + 21, y + 21, 16, 16);
    labelX = PAD + 52;
  }
  text(ctx, '名场面警报', labelX, y + 36, f(800, 17, SANS), accent);
  const lineX = labelX + 102;
  const lineFont = f(700, 20, SERIF);
  text(ctx, fitText(ctx, topMeme.posterLine, W - PAD - 20 - lineX, lineFont), lineX, y + 37, lineFont, C.paper);
  return y + 58 + 32;
}

function measureBubbleRight(ctx: Ctx, s: string, max: number, size = 22) {
  ctx.font = f(600, size, SANS);
  const lines = wrap(ctx, s, max);
  const lh = size * 1.42;
  return lines.length * lh + 24;
}

/** Adaptive catchphrase + buddy-summary block: balances left & right columns so short bubbles never leave an empty left void. */
function voiceBlock(ctx: Ctx, d: Draft, y: number): number {
  const r = d.report;
  const bubbles = (r.chat_style.bubbles ?? []).filter(b => b !== r.heatmap_stories[0]?.quote).slice(0, 3);
  const summary = r.chat_style.summary?.trim() || '';
  if (!bubbles.length && !summary) return y;

  const topIntents = r.top_phrases.slice(0, 3).map(p => INTENT[p.id]).filter(Boolean);
  const metaParts: string[] = [];
  if (r.chat_style.median_chars) metaParts.push(`中位 ${int(r.chat_style.median_chars)} 字`);
  else if (r.chat_style.avg_chars) metaParts.push(`均长 ${int(r.chat_style.avg_chars)} 字`);
  if (topIntents.length) metaParts.push(`高频：${topIntents.join(' / ')}`);
  const metaLine = metaParts.join(' · ');

  // Case 1: Both summary and bubbles -> balanced 2-column card (zero empty left void!)
  if (summary && bubbles.length) {
    const padX = 26, padY = 24, colGap = 24;
    const leftW = Math.round((INNER - padX * 2 - colGap) * 0.48);
    const rightW = INNER - padX * 2 - colGap - leftW;
    const sumFont = f(500, 18, SANS);
    const sumLines = clampLines(ctx, summary, leftW, sumFont, 5);
    const leftH = 34 + sumLines.length * 28 + (metaLine ? 28 : 0);
    const bubMax = rightW - 96;
    const rightH = 34 + bubbles.reduce((acc, b, i) => acc + measureBubbleRight(ctx, b, bubMax, 20) + (i ? 12 : 0), 0);
    const cardH = Math.max(leftH, rightH) + padY * 2;

    rr(ctx, PAD, y, INNER, cardH, 18);
    ctx.fillStyle = C.ink2; ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();

    // Left: buddy summary + median/intent meta
    const lx = PAD + padX;
    text(ctx, '老搭子评语', lx, y + padY + 18, f(800, 17, SANS), C.amber);
    sumLines.forEach((l, i) => text(ctx, l, lx, y + padY + 50 + i * 28, sumFont, C.paper2));
    if (metaLine) {
      text(ctx, fitText(ctx, metaLine, leftW, f(500, 14, MONO)), lx, y + cardH - padY + 2, f(500, 14, MONO), C.mute);
    }

    // Subtle vertical divider
    const divX = lx + leftW + Math.round(colGap / 2);
    ctx.save();
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(divX, y + padY); ctx.lineTo(divX, y + cardH - padY); ctx.stroke();
    ctx.restore();

    // Right: top 3 catchphrase bubbles
    const rx = PAD + INNER - padX;
    text(ctx, '年度口头禅', divX + Math.round(colGap / 2), y + padY + 18, f(800, 17, SANS), C.lime);
    let by = y + padY + 34;
    for (const b of bubbles) by += bubbleRight(ctx, b, rx, by, bubMax, 20) + 12;

    return y + cardH + 28;
  }

  // Case 2: Only bubbles (summary cleared) -> wrap compact green pills across full card width
  if (bubbles.length) {
    const padX = 24, padY = 22, gapX = 12, gapY = 12;
    const pillFont = f(600, 20, SANS);
    ctx.font = pillFont;
    const availW = INNER - padX * 2;
    const rows: { text: string; w: number }[][] = [[]];
    let curW = 0;
    for (const b of bubbles) {
      const label = fitText(ctx, `「${b}」`, availW - 36, pillFont);
      ctx.font = pillFont;
      const pw = Math.min(availW, ctx.measureText(label).width + 36);
      if (rows[rows.length - 1].length && curW + gapX + pw > availW) {
        rows.push([{ text: label, w: pw }]);
        curW = pw;
      } else {
        rows[rows.length - 1].push({ text: label, w: pw });
        curW += (rows[rows.length - 1].length > 1 ? gapX : 0) + pw;
      }
    }
    const cardH = padY + 34 + rows.length * 46 + (rows.length - 1) * gapY + padY;
    rr(ctx, PAD, y, INNER, cardH, 18);
    ctx.fillStyle = C.ink2; ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, '年度口头禅', PAD + padX, y + padY + 18, f(900, 22, SERIF), C.paper);
    if (metaLine) text(ctx, fitText(ctx, metaLine, INNER - 220, f(500, 14, MONO)), W - PAD - padX, y + padY + 18, f(500, 14, MONO), C.mute, 'right');

    let py = y + padY + 36;
    for (const row of rows) {
      let px = PAD + padX;
      for (const item of row) {
        rr(ctx, px, py, item.w, 46, 12);
        ctx.fillStyle = C.wx; ctx.fill();
        text(ctx, item.text, px + 18, py + 30, pillFont, '#111');
        px += item.w + gapX;
      }
      py += 46 + gapY;
    }
    return y + cardH + 28;
  }

  // Case 3: Only summary (bubbles cleared) -> crisp full-width summary card
  const padX = 26, padY = 22;
  const sumFont = f(500, 19, SANS);
  const sumLines = clampLines(ctx, summary, INNER - padX * 2, sumFont, 4);
  const cardH = padY + 34 + sumLines.length * 29 + padY;
  rr(ctx, PAD, y, INNER, cardH, 18);
  ctx.fillStyle = C.ink2; ctx.fill();
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
  text(ctx, '老搭子评语', PAD + padX, y + padY + 18, f(800, 17, SANS), C.amber);
  if (metaLine) text(ctx, fitText(ctx, metaLine, INNER - 220, f(500, 14, MONO)), W - PAD - padX, y + padY + 18, f(500, 14, MONO), C.mute, 'right');
  sumLines.forEach((l, i) => text(ctx, l, PAD + padX, y + padY + 50 + i * 29, sumFont, C.paper2));
  return y + cardH + 28;
}

function measureHeight(fn: (ctx: Ctx) => Promise<number>) {
  const c = document.createElement('canvas'); c.width = W; c.height = 6800;
  return fn(c.getContext('2d')!);
}

/* ---------------- unified adaptive long share image ---------------- */
export async function renderLong(d: Draft, detail: PersonaDetail): Promise<HTMLCanvasElement> {
  const r = d.report, p = detail.primary;
  const prefs = resolvePrefs(d.prefs);
  const partner = personaOf(p.best_partner), nemesis = personaOf(p.nemesis);
  const playstyleId = visiblePlaystyle(r, prefs.hideAutomation);
  const playstyle = playstyleId ? PLAYSTYLE[playstyleId] : null;
  const showCamps = prefs.posterCamps && (r.model_insights?.camps.length ?? 0) >= 2;
  const showAuto = prefs.posterAuto && !prefs.hideAutomation && !!r.automation && (r.automation.auto_only_sessions + r.automation.mixed_sessions) > 0;
  const orderedBadges = orderBadgesForDisplay(detail.badges);
  const shownFacts = visibleShownFacts(r, {
    hideAutomation: prefs.hideAutomation,
    showCamps,
    showAuto,
    showAutoAskBack: showAuto,
    showBadges: orderedBadges.length > 0,
  });
  const memes = selectMemeAlerts(r, {
    hideAutomation: prefs.hideAutomation,
    maxCount: prefs.posterMode === 'full' ? 2 : 1,
    shownFacts,
  });
  const suppress429Sub = r.builder_persona.badges.includes('rate_limit_regular') || (prefs.posterMemes && memes.some(m => m.id === 'the_meter'));
  const stackTitle = r.model_insights?.stack_pattern ? STACK_PATTERN[r.model_insights.stack_pattern]?.title ?? '' : '';
  await ensureFonts([
    p.title, p.subtitle, p.ai_pov, ...p.keywords, partner.title, nemesis.title, playstyle?.name ?? '', stackTitle,
    ...memes.flatMap(m => [m.title, m.posterLine]),
    ...(r.chat_style.bubbles ?? []), r.chat_style.summary ?? '', ...r.heatmap_stories.flatMap(s => [s.caption, s.quote ?? '']),
    r.top_project_name ?? '', ...(r.top_projects ?? []).map(x => x.name), r.swear_top_word ?? '', d.display_name,
    ...orderedBadges.map(b => b.name),
    '诊病历确诊单赛博生物钟批注解锁徽章年度口头禅死磕项目已确诊打码匿名并肩作战天烧掉最长连续场对话确诊度背后的吐槽抓包彩蛋这家伙是假装到北美的老中对吧最佳发版搭子工位天敌嘴硬字数比国粹输出赛博功德限流估价细糠正宫模型阳间作息阴间修仙甩手掌柜小作文狂赛博菩萨红温暴走画架构赶上线填大坑让你的也挂个号仅含脱敏聚合指标流派替身熬夜平反我操作纯后台样本不足暂不硬贴仅展示账单与统计处名场面警报模型阵营分工后台自动化与门禁分账可见副项目算力互动线程触发任务防线敲门中断停跑每百句客气',
  ]);

  const paint = async (ctx: Ctx) => {
    header(ctx, d, d.display_name || '匿名 Builder');
    let y = 148;

    // 1. Hero diagnosis card (handle + title + sticker + stamp), or sample-insufficient card
    const insufficient = isLowSample(r);
    if (insufficient) {
      const heroH = 216;
      rr(ctx, PAD, y, INNER, heroH, 24);
      ctx.fillStyle = C.ink2; ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
      const cx = PAD + 36;
      text(ctx, '样本不足 · 暂不硬贴 24 型确诊单', cx, y + 52, f(700, 18, MONO), C.amber);
      text(ctx, '仅展示账单与后台统计', cx, y + 114, f(900, 42, SERIF), C.paper);
      para(ctx, `真人有效发言仅 ${int(r.chat_style.message_count)} 条（不足 15 条门槛），为避免把后台自动化或极少样本误诊为性格标签，本图省略人格确诊。`, cx, y + 158, INNER - 72, f(500, 21, SANS), C.paper2, 30, 2);
      y += heroH + 30;
      y = statsGrid(ctx, d, prefs, y, suppress429Sub) + 34;
    } else {
      const metaFont = f(700, 18, MONO);
      const pillFont = f(700, 15, SANS);
      const metaBase = `确诊度 ${Math.round(r.builder_persona.confidence * 100)}%  ·  24 型病历`;
      ctx.font = metaFont;
      const baseW = ctx.measureText(metaBase).width;
      const psLabel = playstyle ? `流派：${playstyle.name}` : '';
      const psIconImg = playstyleId ? await loadSecondaryIcon(playstyleId, C.lime, 20) : null;
      ctx.font = pillFont;
      const psPillW = playstyle ? (psIconImg ? 24 : 0) + ctx.measureText(psLabel).width + 24 : 0;
      const psOnSecondRow = !!playstyle && (baseW + 16 + psPillW > 580);
      const extraMetaH = psOnSecondRow ? 34 : 0;

      ctx.font = f(500, 24, SANS);
      const subLines = wrap(ctx, p.subtitle, 540).slice(0, 2);
      const heroH = Math.max(316, 256 + extraMetaH + subLines.length * 34 + 44);
      rr(ctx, PAD, y, INNER, heroH, 24);
      ctx.fillStyle = C.ink2; ctx.fill();
      ctx.strokeStyle = 'rgba(255,75,43,.45)'; ctx.lineWidth = 2; ctx.stroke();

      const cx = PAD + 36;
      text(ctx, metaBase, cx, y + 46, metaFont, C.lime);
      if (playstyle) {
        const px = psOnSecondRow ? cx : cx + baseW + 14;
        const py = psOnSecondRow ? y + 58 : y + 25;
        rr(ctx, px, py, psPillW, 28, 999);
        ctx.fillStyle = 'rgba(212,255,63,.12)'; ctx.fill();
        ctx.strokeStyle = 'rgba(212,255,63,.42)'; ctx.lineWidth = 1.2; ctx.stroke();
        let tx = px + 12;
        if (psIconImg) {
          ctx.drawImage(psIconImg, tx, py + 6, 16, 16);
          tx += 22;
        }
        text(ctx, psLabel, tx, py + 19, pillFont, C.lime);
      }
      text(ctx, p.handle, cx - 4, y + 150 + extraMetaH, f(700, p.handle.length >= 5 ? 104 : 132, MONO), C.paper);
      text(ctx, p.title, cx, y + 212 + extraMetaH, f(900, 48, SERIF), C.paper);
      subLines.forEach((l, i) => text(ctx, l, cx, y + 256 + extraMetaH + i * 34, f(500, 24, SANS), C.paper2));
      text(ctx, p.keywords.map(k => '#' + k).join('   '), cx, y + heroH - 26, f(600, 18, SANS), C.amber);

      await drawEmblem(ctx, p.code, p.visual_motif, PAD + INNER - 304, y + Math.round((heroH - 276) / 2), 276, undefined, p.handle);
      stamp(ctx, PAD + INNER - 98, y + heroH - 52);
      y += heroH + 22;

      // AI behind-the-back roast bubble right under hero
      y += bubbleLeft(ctx, p.ai_pov, PAD, y, INNER) + 32;

      // 2. 2x3 core vital stats
      y = statsGrid(ctx, d, prefs, y, suppress429Sub) + 34;

      // 3. Compact 4 diagnosis axes + partner/nemesis duo
      y = compactAxes(ctx, d, y) + 22;
      const half = (INNER - 18) / 2;
      for (const [i, m, label, col] of [[0, partner, '最佳发版搭子', C.lime], [1, nemesis, '工位天敌', C.red]] as const) {
        const x = PAD + i * (half + 18);
        rr(ctx, x, y, half, 118, 16); ctx.fillStyle = C.ink2; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
        await drawEmblem(ctx, m.code, m.visual_motif, x + 14, y + 13, 92, i ? { accent: C.red, glow: '#ff9a7a' } : undefined, m.handle);
        text(ctx, label, x + 120, y + 36, f(600, 16, SANS), col);
        text(ctx, m.handle, x + 120, y + 68, f(700, 26, MONO), C.paper);
        ctx.font = f(600, 19, SANS);
        text(ctx, wrap(ctx, m.title, half - 134)[0], x + 120, y + 98, f(600, 19, SANS), C.paper2);
      }
      y += 118 + 34;
    }

    // 4. 7x24 heatmap + top story + optional sleep check / easter egg
    y = heatmapBlock(ctx, d, prefs, y) + 32;

    // 5. Adaptive voice block: buddy summary + catchphrases (collapses cleanly when both cleared)
    y = voiceBlock(ctx, d, y);

    // 6. Top project (+ optional visible Top 2–5 strip) & main/cold model bar
    const hasCold = r.min_model && r.min_model !== r.top_model;
    const subProjs = r.top_project_name !== null ? (r.top_projects ?? []).slice(1, 5) : [];
    const baseProjH = hasCold ? 136 : 118;
    const projH = baseProjH + (subProjs.length ? 42 : 0);
    rr(ctx, PAD, y, INNER, projH, 18); ctx.fillStyle = C.ink2; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, '全年死磕', PAD + 28, y + 38, f(600, 18, SANS), C.mute);
    if (r.top_project_name) {
      const pFont = f(900, 34, SERIF);
      text(ctx, fitText(ctx, r.top_project_name, r.top_model ? 480 : INNER - 56, pFont), PAD + 28, y + 84, pFont, C.paper);
    } else {
      ctx.fillStyle = C.paper; ctx.fillRect(PAD + 28, y + 54, 196, 34);
      text(ctx, '已打码', PAD + 240, y + 82, f(900, 24, SERIF), C.red);
    }
    text(ctx, `吞掉 ${pct(r.top_project_share)} Token · ${int(r.top_project_sessions)} 场`, PAD + 28, y + 114, f(500, 16, SANS), C.mute);
    if (r.top_model) {
      text(ctx, '正宫模型', W - PAD - 28, y + 38, f(600, 18, SANS), C.mute, 'right');
      text(ctx, modelDisplayName(r.top_model), W - PAD - 28, y + 82, f(700, 28, SANS), C.lime, 'right');
    }
    if (hasCold) text(ctx, `冷宫 ${modelDisplayName(r.min_model!)}（仅 ${int(r.min_model_sessions)} 场）`, W - PAD - 28, y + 114, f(500, 16, SANS), C.blue, 'right');
    if (subProjs.length) {
      const divY = y + baseProjH;
      ctx.save();
      ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(PAD + 28, divY); ctx.lineTo(W - PAD - 28, divY); ctx.stroke();
      ctx.restore();
      const subLine = '可见副项目：' + subProjs.map(sp => `${sp.name} (${sharePct(sp.share)})`).join('  ·  ');
      const subFont = f(500, 14, MONO);
      text(ctx, fitText(ctx, subLine, INNER - 56, subFont), PAD + 28, divY + 28, subFont, C.paper2);
    }
    y += projH + 28;

    // 7. Adaptive Model Camp Division block (optional)
    y = campDivisionBlock(ctx, d, prefs, y);

    // 8. Adaptive Automation & Guardrail block (optional)
    y = automationBlock(ctx, d, prefs, y);

    // 9. Adaptive Meme Alerts (1 banner or 2 balanced cards with shared icons)
    y = await memeAlertsBlock(ctx, memes, prefs, y);

    // 10. Balanced multi-row badges grid (distinctive badges highlighted first; full count preserved)
    if (orderedBadges.length) {
      text(ctx, `解锁徽章 · ${orderedBadges.length} / ${catalog.badges.length}`, PAD, y + 24, f(900, 26, SERIF), C.paper);
      y += 42;
      const rows = Math.ceil(orderedBadges.length / 5);
      const perRow = Math.ceil(orderedBadges.length / rows);
      for (let row = 0; row < rows; row++) {
        const slice = orderedBadges.slice(row * perRow, (row + 1) * perRow);
        const bw = INNER / slice.length;
        for (let i = 0; i < slice.length; i++) {
          const b = slice[i], cx2 = PAD + i * bw + bw / 2;
          let bim: HTMLImageElement;
          try { bim = await img(badgeURL(b.visual_motif)); }
          catch { bim = await img(svgURL(badgeSVG(b.visual_motif))); }
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.42)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
          ctx.drawImage(bim, cx2 - 32, y, 64, 64);
          ctx.restore();
          text(ctx, b.name, cx2, y + 90, f(600, 17, SANS), C.paper2, 'center');
        }
        y += 110;
      }
    }

    y += 14;
    footer(ctx, y, insufficient);
    return y + 84;
  };

  const h = await measureHeight(paint);
  const c = document.createElement('canvas'); c.width = W; c.height = Math.ceil(h);
  const ctx = c.getContext('2d')!;
  bg(ctx, c.height);
  await paint(ctx);
  return c;
}

export function toBlob(c: HTMLCanvasElement) {
  return new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('导出失败'))), 'image/png'));
}
