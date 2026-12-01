import { badgeSVG, badgeURL, emblemSVG, stickerURL, svgURL } from './emblem';
import { catalog, isLowSample, personaOf } from './data';
import { certNo, cnText, int, pct, usd } from './format';
import { detectNaEasterEgg, heatColor } from './heat';
import { DAYS, hh, INTENT, modelDisplayName, PLAYSTYLE, slotLabel } from './labels';
import { selectMemeAlerts } from './memes';
import type { Draft, PersonaDetail } from './types';

const C = {
  ink: '#0d0c0a', ink2: '#151310', ink3: '#1f1c17', ink4: '#2a261f', paper: '#f3ede2', paper2: '#cfc6b6', mute: '#8d8576',
  line: 'rgba(243,237,226,.14)', red: '#ff4b2b', lime: '#d4ff3f', wx: '#95ec69', amber: '#ffb830',
};
const SERIF = '"Noto Serif SC", "Songti SC", "STSong", serif';
const SANS = '"PingFang SC", "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const W = 1080, PAD = 64, INNER = W - PAD * 2;

type Ctx = CanvasRenderingContext2D;
const f = (w: number, s: number, fam: string) => `${w} ${s}px ${fam}`;

function img(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
async function ensureFonts(texts: string[]) {
  const all = texts.join('');
  await Promise.all([
    document.fonts.load(f(900, 40, SERIF), all), document.fonts.load(f(700, 40, SERIF), all),
    document.fonts.load(f(700, 40, MONO), all), document.fonts.load(f(500, 40, MONO), all),
  ]).catch(() => {});
}

function wrap(ctx: Ctx, text: string, max: number): string[] {
  const tokens = text.match(/[A-Za-z0-9_.\-%$@/:]+|\s+|./gu) ?? [];
  const lines: string[] = []; let cur = '';
  for (const t of tokens) {
    const next = cur + t;
    if (ctx.measureText(next).width > max && cur.trim()) {
      if (/^[，。！？、；：」』）》,.!?]$/.test(t)) { lines.push(next); cur = ''; continue; }
      lines.push(cur); cur = t.trimStart();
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

function heatmapBlock(ctx: Ctx, d: Draft, y: number) {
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
    y += 44;
    if (s0.quote) y += bubbleRight(ctx, s0.quote, W - PAD, y, 600, 24) + 16;
    text(ctx, '批注', PAD, y + 22, f(700, 17, SANS), C.red);
    y += para(ctx, s0.caption, PAD + 50, y + 24, INNER - 50, f(700, 24, SERIF), C.red, 34, 2) + 6;
  }
  const egg = detectNaEasterEgg(r);
  const auto = r.automation;
  const flipped = !!auto && auto.clock_flipped && r.chat_style.message_count >= 30 && auto.night_messages >= 5;
  if (flipped && auto) {
    y += 10;
    rr(ctx, PAD, y, INNER, 60, 12);
    ctx.fillStyle = 'rgba(255,75,43,.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,75,43,.55)'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '替身熬夜', PAD + 20, y + 37, f(800, 18, SANS), C.red);
    text(ctx, `凌晨亮灯 ${pct(auto.night_share)} 为后台自动化值班，摘掉后你其实是阳间作息`, PAD + 116, y + 38, f(700, 21, SERIF), C.lime);
    y += 60;
  }
  if (egg) {
    y += 10;
    rr(ctx, PAD, y, INNER, 60, 12);
    ctx.fillStyle = 'rgba(255,75,43,.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,75,43,.55)'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '抓包彩蛋', PAD + 20, y + 37, f(800, 18, SANS), C.red);
    text(ctx, egg.message, PAD + 116, y + 38, f(700, 24, SERIF), C.lime);
    y += 60;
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
  const parts: [string, number][] = [['A', a.craft_a / sum], ['F', a.craft_f / sum], ['X', a.craft_x / sum]];
  const win = d.report.builder_persona.primary_code[3];
  let x = PAD;
  for (const [k, v] of parts) {
    const w = INNER * v;
    rr(ctx, x, y, Math.max(24, w - 6), 44, 9); ctx.fillStyle = k === win ? C.red : C.ink3; ctx.fill();
    const label = w > 140 ? `${ax.craft.poles[k].name} ${Math.round(v * 100)}%` : ax.craft.poles[k].name;
    text(ctx, label, x + 14, y + 29, f(700, 18, SANS), k === win ? '#fff' : C.paper2);
    x += w;
  }
  return y + 44;
}

function statsGrid(ctx: Ctx, d: Draft, y: number) {
  const r = d.report;
  const ratio = r.user_chars ? r.assistant_chars / r.user_chars : 0;
  const ratioTxt = !r.user_chars ? '—' : ratio < 2 ? `1:${ratio.toFixed(1)}` : `1:${int(Math.round(ratio))}`;
  const agentsOn = r.agents.filter(a => a.sessions > 0).length;
  const auto = r.automation;
  const hasAuto = !!auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0;
  const displayDays = hasAuto && auto.human_active_days < r.active_days ? auto.human_active_days : r.active_days;
  const daysSub = hasAuto && auto.human_active_days < r.active_days
    ? `含后台 ${int(r.active_days)} 天 · 纯后台 ${pct(auto.session_share)}`
    : hasAuto ? `共 ${int(r.total_sessions)} 场 · 纯后台 ${pct(auto.session_share)}` : `共 ${int(r.total_sessions)} 场对话`;
  const falseOps = r.vibe_notes?.operate_false_swears ?? 0;
  const swearSub = r.swear_count === 0
    ? (falseOps > 0 ? `零脏话 · 平反 ${int(falseOps)} 处「我操作」` : '全年零脏话')
    : r.swear_top_word ? `最爱「${r.swear_top_word}」` : '偶尔红温';
  const meritSub = r.rate_limit_hits !== null ? `429 限流 ${int(r.rate_limit_hits)} 次` : `每百句 ${Math.round(r.chat_style.polite_share * 100)} 句客气`;

  const items = [
    { k: hasAuto && auto.human_active_days < r.active_days ? '真人作战' : '并肩作战', v: int(displayDays), u: '天', sub: daysSub },
    { k: '烧掉 Token', v: cnText(r.total_tokens), u: '', sub: `估价 ${usd(r.estimated_usd)} · 细糠 ${pct(r.flagship_token_share)}` },
    { k: '最长连续', v: int(r.longest_streak_days), u: '天', sub: `${agentsOn} 款 Agent 轮班` },
    { k: '嘴硬字数比', v: ratioTxt, u: '', sub: `你 ${cnText(r.user_chars)} / AI ${cnText(r.assistant_chars)}` },
    { k: '国粹输出', v: int(r.swear_count), u: '处', sub: swearSub, hot: r.swear_count > 0 },
    { k: '赛博功德', v: '+' + int(r.polite_count), u: '', sub: meritSub, lime: true },
  ];
  const gap = 14, cw = (INNER - gap * 2) / 3, ch = 128;
  items.forEach((it, idx) => {
    const col = idx % 3, row = Math.floor(idx / 3);
    const x = PAD + col * (cw + gap), yy = y + row * (ch + gap);
    rr(ctx, x, yy, cw, ch, 16); ctx.fillStyle = C.ink2; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, it.k, x + 22, yy + 34, f(600, 17, SANS), C.mute);
    const vFont = f(700, it.v.length >= 6 ? 34 : 42, MONO);
    ctx.font = vFont; const vw = ctx.measureText(it.v).width;
    text(ctx, it.v, x + 22, yy + 84, vFont, it.hot ? C.red : it.lime ? C.lime : C.paper);
    if (it.u) text(ctx, it.u, x + 22 + vw + 6, yy + 84, f(700, 19, SANS), C.paper2);
    text(ctx, it.sub, x + 22, yy + 112, f(500, 15, SANS), C.mute);
  });
  return y + ch * 2 + gap;
}

function measureHeight(fn: (ctx: Ctx) => Promise<number>) {
  const c = document.createElement('canvas'); c.width = W; c.height = 6000;
  return fn(c.getContext('2d')!);
}

/* ---------------- unified concise long share image ---------------- */
export async function renderLong(d: Draft, detail: PersonaDetail): Promise<HTMLCanvasElement> {
  const r = d.report, p = detail.primary;
  const partner = personaOf(p.best_partner), nemesis = personaOf(p.nemesis);
  const playstyle = r.builder_persona.playstyle ? PLAYSTYLE[r.builder_persona.playstyle] : null;
  const topMeme = selectMemeAlerts(r)[0] ?? null;
  await ensureFonts([
    p.title, p.subtitle, p.ai_pov, ...p.keywords, partner.title, nemesis.title, playstyle?.name ?? '',
    topMeme?.title ?? '', topMeme?.posterLine ?? '',
    ...(r.chat_style.bubbles ?? []), ...r.heatmap_stories.flatMap(s => [s.caption, s.quote ?? '']),
    r.top_project_name ?? '', r.swear_top_word ?? '', d.display_name, ...detail.badges.map(b => b.name),
    '诊病历确诊单赛博生物钟批注解锁徽章年度口头禅死磕项目已确诊打码匿名并肩作战天烧掉最长连续场对话确诊度背后的吐槽抓包彩蛋这家伙是假装到北美的老中对吧最佳发版搭子工位天敌嘴硬字数比国粹输出赛博功德限流估价细糠正宫模型阳间作息阴间修仙甩手掌柜小作文狂赛博菩萨红温暴走画架构赶上线填大坑让你的也挂个号仅含脱敏聚合指标流派替身熬夜平反我操作纯后台样本不足暂不硬贴仅展示账单与统计处名场面警报',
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
      y = statsGrid(ctx, d, y) + 38;
    } else {
      const leftMaxW = 580;
      const metaFont = f(700, 18, MONO);
      ctx.font = metaFont;
      const metaBase = `确诊度 ${Math.round(r.builder_persona.confidence * 100)}%  ·  24 型病历`;
      const metaFull = playstyle ? `${metaBase}  ·  流派：${playstyle.name}` : metaBase;
      const metaLines = wrap(ctx, metaFull, leftMaxW).slice(0, 2);
      const extraMetaH = (metaLines.length - 1) * 26;

      ctx.font = f(500, 24, SANS);
      const subLines = wrap(ctx, p.subtitle, 540).slice(0, 2);
      const heroH = Math.max(336 + extraMetaH, 250 + extraMetaH + subLines.length * 36 + 38);
      rr(ctx, PAD, y, INNER, heroH, 24);
      ctx.fillStyle = C.ink2; ctx.fill();
      ctx.strokeStyle = 'rgba(255,75,43,.45)'; ctx.lineWidth = 2; ctx.stroke();

      const cx = PAD + 36;
      metaLines.forEach((l, i) => text(ctx, l, cx, y + 46 + i * 26, metaFont, i === 0 ? C.lime : C.amber));
      text(ctx, p.handle, cx - 4, y + 154 + extraMetaH, f(700, p.handle.length >= 5 ? 104 : 132, MONO), C.paper);
      text(ctx, p.title, cx, y + 216 + extraMetaH, f(900, 48, SERIF), C.paper);
      subLines.forEach((l, i) => text(ctx, l, cx, y + 260 + extraMetaH + i * 34, f(500, 24, SANS), C.paper2));
      text(ctx, p.keywords.map(k => '#' + k).join('   '), cx, y + heroH - 28, f(600, 18, SANS), C.amber);

      await drawEmblem(ctx, p.code, p.visual_motif, PAD + INNER - 304, y + 24, 276, undefined, p.handle);
      stamp(ctx, PAD + INNER - 98, y + heroH - 54);
      y += heroH + 24;

      // AI behind-the-back roast bubble right under hero
      y += bubbleLeft(ctx, p.ai_pov, PAD, y, INNER) + 34;

      // 2. 2x3 core vital stats
      y = statsGrid(ctx, d, y) + 38;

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
      y += 118 + 38;
    }

    // 4. 7x24 heatmap + top story + optional easter egg
    y = heatmapBlock(ctx, d, y) + 36;

    // 5. Top 3 catchphrases
    const bubbles = (r.chat_style.bubbles ?? []).filter(b => b !== r.heatmap_stories[0]?.quote).slice(0, 3);
    if (bubbles.length) {
      text(ctx, '年度口头禅', PAD, y + 26, f(900, 30, SERIF), C.paper);
      y += 50;
      for (const b of bubbles) y += bubbleRight(ctx, b, W - PAD, y, 660, 24) + 14;
      y += 22;
    }

    // 6. Top project & main/cold model bar
    const hasCold = r.min_model && r.min_model !== r.top_model;
    const projH = hasCold ? 136 : 118;
    rr(ctx, PAD, y, INNER, projH, 18); ctx.fillStyle = C.ink2; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, '全年死磕', PAD + 28, y + 38, f(600, 18, SANS), C.mute);
    if (r.top_project_name) {
      ctx.font = f(900, 34, SERIF);
      text(ctx, wrap(ctx, r.top_project_name, 480)[0], PAD + 28, y + 84, f(900, 34, SERIF), C.paper);
    } else {
      ctx.fillStyle = C.paper; ctx.fillRect(PAD + 28, y + 54, 196, 34);
      text(ctx, '已打码', PAD + 240, y + 82, f(900, 24, SERIF), C.red);
    }
    text(ctx, `吞掉 ${pct(r.top_project_share)} Token`, PAD + 28, y + 114, f(500, 16, SANS), C.mute);
    if (r.top_model) {
      text(ctx, '正宫模型', W - PAD - 28, y + 38, f(600, 18, SANS), C.mute, 'right');
      text(ctx, modelDisplayName(r.top_model), W - PAD - 28, y + 82, f(700, 28, SANS), C.lime, 'right');
    }
    if (hasCold) text(ctx, `冷宫 ${modelDisplayName(r.min_model!)}（仅 ${int(r.min_model_sessions)} 场）`, W - PAD - 28, y + 114, f(500, 16, SANS), '#8fd3ff', 'right');
    y += projH + (topMeme ? 14 : 34);
    if (topMeme) {
      const accent = topMeme.tone === 'red' ? C.red : topMeme.tone === 'lime' ? C.lime : topMeme.tone === 'blue' ? '#8fd3ff' : C.amber;
      rr(ctx, PAD, y, INNER, 58, 12);
      ctx.fillStyle = C.ink2; ctx.fill();
      ctx.strokeStyle = accent; ctx.lineWidth = 1.6; ctx.stroke();
      text(ctx, '名场面警报', PAD + 20, y + 36, f(800, 17, SANS), accent);
      const lineFont = f(700, 20, SERIF);
      text(ctx, fitText(ctx, topMeme.posterLine, INNER - 148, lineFont), PAD + 126, y + 37, lineFont, C.paper);
      y += 58 + 34;
    }

    // 7. Compact multi-row badges grid (supports 1..10 unlocked badges)
    if (detail.badges.length) {
      text(ctx, `解锁徽章 · ${detail.badges.length} / ${catalog.badges.length}`, PAD, y + 24, f(900, 26, SERIF), C.paper);
      y += 42;
      const perRow = Math.min(5, detail.badges.length);
      const rows = Math.ceil(detail.badges.length / perRow);
      for (let row = 0; row < rows; row++) {
        const slice = detail.badges.slice(row * perRow, (row + 1) * perRow);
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
