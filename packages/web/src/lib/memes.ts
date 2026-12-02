import { isLowSample } from './data';
import { cnText, int, pct } from './format';
import type { MemeAlertIcon } from './icons';
import { MODEL_ARCHETYPE } from './labels';
import type { Badge, ModelCampId, Report } from './types';

export type { MemeAlertIcon };

export type MemeFactKey =
  | 'quota_hits'
  | 'auto_bg'
  | 'camp_pair'
  | 'ask_back'
  | 'flagship_short'
  | 'frustration'
  | 'polite_saint'
  | 'zero_small_talk'
  | 'craft_debug';

export interface MemeAlertCard {
  id: string;
  icon: MemeAlertIcon;
  code: string;
  title: string;
  tone: 'red' | 'amber' | 'lime' | 'blue';
  meter?: { pct: number; label: string };
  line: string;
  posterLine: string;
  source: string;
  group: 'quota_auto' | 'stack_workflow' | 'vibe_habit';
  facts: readonly MemeFactKey[];
  strength: number;
}

export interface VisibleFactsOpts {
  hideAutomation?: boolean;
  showCamps?: boolean;
  showAuto?: boolean;
  showAutoAskBack?: boolean;
  showBadges?: boolean;
}

export interface SelectMemeOpts {
  hideAutomation?: boolean;
  maxCount?: number;
  shownFacts?: Iterable<MemeFactKey>;
}

const US_CAMPS: ReadonlySet<ModelCampId> = new Set(['claude', 'codex', 'gemini', 'grok']);
const CN_CAMPS: ReadonlySet<ModelCampId> = new Set(['deepseek', 'kimi', 'qwen', 'glm', 'minimax']);
const BASELINE_BADGES: ReadonlySet<string> = new Set(['token_burner', 'flagship_loyalist', 'rate_limit_regular', 'multi_agent_juggler']);

const capHigh = (val: number, threshold: number) => (threshold > 0 ? Math.min(2, Math.max(1, val / threshold)) : 1);
const capLow = (val: number, threshold: number) => (val <= 0 ? 2 : Math.min(2, Math.max(1, threshold / val)));

/** Collect behavior facts already explained by currently visible modules on this surface. */
export function visibleShownFacts(r: Report, opts: VisibleFactsOpts = {}): Set<MemeFactKey> {
  const facts = new Set<MemeFactKey>();
  if (opts.showBadges) {
    const badges = new Set(r.builder_persona.badges);
    if (badges.has('rate_limit_regular')) facts.add('quota_hits');
    if (badges.has('cyber_saint')) facts.add('polite_saint');
    if (badges.has('poetic_roaster')) facts.add('frustration');
  }
  const insights = r.model_insights;
  if (opts.showCamps && insights && insights.camps.length >= 2) {
    if (insights.stack_pattern === 'dual_review' || insights.stack_pattern === 'triad_commander' || insights.stack_pattern === 'value_mixer') {
      facts.add('camp_pair');
    }
  }
  const auto = opts.hideAutomation ? undefined : r.automation;
  if (opts.showAuto && auto && (auto.auto_only_sessions + auto.mixed_sessions) > 0) {
    facts.add('auto_bg');
    if (opts.showAutoAskBack && (r.vibe_notes?.ask_back_count ?? 0) >= 5) {
      facts.add('ask_back');
    }
  }
  return facts;
}

/** Display-only badge ordering: highlight distinctive behavior badges before high-overlap baseline ones without changing report data. */
export function orderBadgesForDisplay(badges: readonly Badge[]): Badge[] {
  const distinctive: Badge[] = [];
  const baseline: Badge[] = [];
  for (const b of badges) {
    if (BASELINE_BADGES.has(b.id)) baseline.push(b);
    else distinctive.push(b);
  }
  return [...distinctive, ...baseline];
}

/**
 * Selects up to `maxCount` (default 2) data-driven 2026 meme alerts grounded strictly in real metrics.
 * Ranks deterministically by: new uncovered facts -> distinct group -> capped strength -> fixed ID.
 */
export function selectMemeAlerts(r: Report, opts: SelectMemeOpts = {}): MemeAlertCard[] {
  const lowSample = isLowSample(r);
  const candidates: MemeAlertCard[] = [];
  const auto = opts.hideAutomation ? undefined : r.automation;
  const insights = r.model_insights;
  const msgs = r.chat_style.message_count;
  const maxCount = Math.max(0, opts.maxCount ?? 2);
  if (maxCount === 0) return [];

  // 1. The Meter · 额度表焦虑症
  if (r.rate_limit_hits !== null && r.rate_limit_hits >= 10) {
    const hits = r.rate_limit_hits;
    candidates.push({
      id: 'the_meter',
      icon: 'meter',
      code: 'THE METER · 429',
      title: '额度表焦虑症',
      tone: 'red',
      meter: { pct: Math.min(100, Math.round((hits / 50) * 100)), label: `${int(hits)} 次撞墙（50 次满格）` },
      line: `今年一共撞了 ${int(hits)} 次限额 / 429——不是钱的事，是那根用量表带来的心理压力。`,
      posterLine: `全年撞墙 ${int(hits)} 次限额 / 429，「The Meter」心理压力拉满`,
      source: '2026 热梗 · The Meter & Usage limit reached',
      group: 'quota_auto',
      facts: ['quota_hits'],
      strength: capHigh(hits, 10),
    });
  }

  // 2. 后台吞金兽 (OR branches: pick the strongest triggered branch so copy, meter, and score stay aligned)
  if (auto) {
    type AutoBranch = { kind: 'session' | 'token' | 'night'; strength: number };
    const branches: AutoBranch[] = [];
    if (auto.session_share >= 0.45) branches.push({ kind: 'session', strength: capHigh(auto.session_share, 0.45) });
    if (auto.tokens > 0 && auto.token_share >= 0.25) branches.push({ kind: 'token', strength: capHigh(auto.token_share, 0.25) });
    if (auto.night_share >= 0.35 && auto.night_messages >= 20) branches.push({ kind: 'night', strength: capHigh(auto.night_share, 0.35) });
    if (branches.length) {
      branches.sort((a, b) => b.strength - a.strength);
      const best = branches[0];
      const bySession = best.kind === 'session';
      const byToken = best.kind === 'token';
      const meterPct = Math.round((bySession ? auto.session_share : byToken ? auto.token_share : auto.night_share) * 100);
      const nightTail = auto.night_messages >= 10 ? `（含凌晨 ${int(auto.night_messages)} 条）` : '';
      const meterLabel = bySession
        ? `纯后台会话 ${pct(auto.session_share)}` + (auto.tokens > 0 ? ` · 后台合计 ${cnText(auto.tokens)}` : '')
        : byToken
          ? `后台实测算力 ${pct(auto.token_share)} · ${cnText(auto.tokens)}`
          : `凌晨后台占比 ${pct(auto.night_share)} · ${int(auto.night_messages)} 条`;
      const line = bySession
        ? `纯后台会话占全年 ${pct(auto.session_share)}` + (auto.tokens > 0 ? `，后台自动化累计消耗 ${cnText(auto.tokens)} Token` : '') + `${nightTail}——没人在工位时，子代理也在后台默默跑上下文。`
        : byToken
          ? `后台自动化累计消耗了 ${pct(auto.token_share)} 实测算力（${cnText(auto.tokens)} Token）${nightTail}——你不敲键盘时，子代理也在跑账单。`
          : `凌晨 00:00–06:00 活动里有 ${pct(auto.night_share)} 来自后台自动化（${int(auto.night_messages)} 条）——这批凌晨亮灯是子代理替你值班。`;
      const posterLine = bySession
        ? `纯后台会话占 ${pct(auto.session_share)}` + (auto.tokens > 0 ? `，后台自动化累计 ${cnText(auto.tokens)} Token` : '，子代理后台持续接班')
        : byToken
          ? `后台自动化消耗 ${pct(auto.token_share)} 算力（${cnText(auto.tokens)} Token）`
          : `凌晨活动 ${pct(auto.night_share)} 来自后台自动化（${int(auto.night_messages)} 条）`;
      candidates.push({
        id: 'bg_token_tax',
        icon: 'daemon',
        code: 'BG SUBAGENT TAX',
        title: '后台吞金兽',
        tone: 'amber',
        meter: { pct: meterPct, label: meterLabel },
        line,
        posterLine,
        source: '2026 热梗 · Background subagent tax',
        group: 'quota_auto',
        facts: ['auto_bg'],
        strength: best.strength,
      });
    }
  }

  // 3. 跨厂协同 / 美系 + 国产混搭
  if (insights && insights.camps.length >= 2) {
    const byId = (id: ModelCampId) => insights.camps.find(c => c.camp === id);
    if (insights.stack_pattern === 'dual_review') {
      const cA = byId('claude'), cB = byId('codex');
      if (cA && cB) {
        const [first, second] = cA.tokens >= cB.tokens ? [cA, cB] : [cB, cA];
        const bothHuman = !lowSample && msgs >= 15 && first.human_messages > 0 && second.human_messages > 0;
        const m0 = MODEL_ARCHETYPE[first.camp].label, m1 = MODEL_ARCHETYPE[second.camp].label;
        const sMsgShare = msgs > 0 && second.human_messages > 0 ? second.human_messages / msgs : 0;
        const sNote = bothHuman && sMsgShare >= 0.15 ? `接 ${pct(sMsgShare)} 真人对话` : `占 ${pct(second.token_share)} 算力`;
        candidates.push({
          id: 'human_stackoverflow',
          icon: 'copy',
          code: bothHuman ? '⌘C / ⌘V · 跨厂互审' : 'DUAL STACK · 双巨头',
          title: bothHuman ? '2026 人肉 Stack Overflow' : '双巨头算力分工',
          tone: 'lime',
          line: bothHuman
            ? `${m0} 扛 ${pct(first.token_share)} 算力、${m1} ${sNote}——在两家终端之间复制粘贴，就是 2026 版 Stack Overflow。`
            : `${m0}（${pct(first.token_share)}）与 ${m1}（${pct(second.token_share)}）分担全年主力算力，双阵营并行跑活。`,
          posterLine: bothHuman
            ? `${m0}（${pct(first.token_share)}）× ${m1}（${pct(second.token_share)}）跨厂接力，2026 版人肉 Stack Overflow`
            : `${m0}（${pct(first.token_share)}）× ${m1}（${pct(second.token_share)}）双巨头算力分工`,
          source: '2026 热梗 · Copy-pasting between Claude & Codex',
          group: 'stack_workflow',
          facts: ['camp_pair'],
          strength: capHigh(Math.min(first.token_share, second.token_share), 0.15),
        });
      }
    } else if (insights.stack_pattern === 'triad_commander') {
      const triad = (['claude', 'codex', 'gemini'] as ModelCampId[]).map(byId).filter((c): c is NonNullable<typeof c> => !!c).sort((a, b) => b.tokens - a.tokens);
      if (triad.length === 3) {
        const names = triad.map(c => `${MODEL_ARCHETYPE[c.camp].label}（${pct(c.token_share)}）`).join(' × ');
        const allHuman = !lowSample && msgs >= 15 && triad.every(c => c.human_messages > 0);
        candidates.push({
          id: 'human_stackoverflow',
          icon: 'copy',
          code: 'TRIAD · 御三家并行',
          title: allHuman ? '御三家终端杂耍人' : '三巨头算力并行',
          tone: 'lime',
          line: allHuman
            ? `${names} 轮番上场——在三家窗口之间切来切去，就是 2026 程序员日常。`
            : `${names} 并行分担全年算力，三巨头各占一席。`,
          posterLine: `${names} 三巨头并行轮换`,
          source: '2026 热梗 · Orchestrating Claude, Codex & Gemini',
          group: 'stack_workflow',
          facts: ['camp_pair'],
          strength: capHigh(Math.min(...triad.map(c => c.token_share)), 0.10),
        });
      }
    } else if (insights.stack_pattern === 'value_mixer') {
      const usTop = insights.camps.find(c => US_CAMPS.has(c.camp));
      const cnTop = insights.camps.find(c => CN_CAMPS.has(c.camp));
      if (usTop && cnTop) {
        const mUs = MODEL_ARCHETYPE[usTop.camp].label, mCn = MODEL_ARCHETYPE[cnTop.camp].label;
        const bothHuman = !lowSample && msgs >= 15 && usTop.human_messages > 0 && cnTop.human_messages > 0;
        candidates.push({
          id: 'surgeon_rates',
          icon: 'scalpel',
          code: 'DUAL REGION · 双阵营',
          title: '美系国产混搭流',
          tone: 'lime',
          line: bothHuman
            ? `${mUs}（${pct(usTop.token_share)}）搭 ${mCn}（${pct(cnTop.token_share)}）双向混搭开工——一边美系主力，一边国产阵营轮换接力。`
            : `${mUs}（${pct(usTop.token_share)}）与 ${mCn}（${pct(cnTop.token_share)}）分担全年算力，美系与国产阵营各扛一块。`,
          posterLine: `${mUs}（${pct(usTop.token_share)}）× ${mCn}（${pct(cnTop.token_share)}）美系与国产双阵营并行`,
          source: '2026 热梗 · Multi-model routing stack',
          group: 'stack_workflow',
          facts: ['camp_pair'],
          strength: capHigh(Math.min(usTop.token_share, cnTop.token_share), 0.10),
        });
      }
    }
  }

  // 4. 反问敲门 · 技术拍板人
  const askBack = r.vibe_notes?.ask_back_count ?? 0;
  if (askBack >= 30) {
    candidates.push({
      id: 'tech_decision_knock',
      icon: 'knock',
      code: '[?] DECISION · 敲门',
      title: '拍板背锅侠',
      tone: 'blue',
      line: `AI 一共停下来向你敲门请示了 ${int(askBack)} 次——写代码的是它，签字拍板的永远是你。`,
      posterLine: `AI 停下来向你敲门请示 ${int(askBack)} 次，代码它写、拍板归你`,
      source: '2026 热梗 · When AI asks me to make a technical decision',
      group: 'stack_workflow',
      facts: ['ask_back'],
      strength: capHigh(askBack, 30),
    });
  }

  // Below triggers depend on sufficient human message samples (sample size is an eligibility gate, not a fact)
  if (!lowSample && msgs >= 50) {
    const swearRate = r.swear_count / msgs;
    const medChars = r.chat_style.median_chars;

    // 5. 用旗舰重命名变量
    if (r.flagship_token_share >= 0.75 && typeof medChars === 'number' && medChars > 0 && medChars <= 35) {
      candidates.push({
        id: 'opus_rename_var',
        icon: 'crown',
        code: 'OVERKILL · 旗舰改名',
        title: '杀鸡用旗舰刀',
        tone: 'amber',
        line: `旗舰细糠占比高达 ${pct(r.flagship_token_share)}，但中位指令仅 ${int(medChars)} 字——堪称「请顶级旗舰重命名一个变量」现场。`,
        posterLine: `旗舰占 ${pct(r.flagship_token_share)} 而中位指令仅 ${int(medChars)} 字，杀鸡也请顶级旗舰`,
        source: '2026 热梗 · Using flagship model to rename a variable',
        group: 'vibe_habit',
        facts: ['flagship_short'],
        strength: Math.min(capHigh(r.flagship_token_share, 0.75), capLow(medChars, 35)),
      });
    }

    // 6. 挫败感正则报警
    if (r.swear_count >= 8 && swearRate >= 0.02) {
      candidates.push({
        id: 'frustration_regex',
        icon: 'regex',
        code: 'FRUSTRATION REGEX',
        title: '挫败感正则红温',
        tone: 'red',
        line: `每 100 句真人消息触发 ${(swearRate * 100).toFixed(1)} 处国粹——要是 CLI 源码里真埋了「挫败感正则」，你早把它跑冒烟了。`,
        posterLine: `每百句 ${(swearRate * 100).toFixed(1)} 处国粹，CLI 里的「挫败感正则」天天报警`,
        source: '2026 热梗 · Frustration regexes',
        group: 'vibe_habit',
        facts: ['frustration'],
        strength: Math.min(capHigh(r.swear_count, 8), capHigh(swearRate, 0.02)),
      });
    } else if (r.chat_style.polite_share >= 0.12 && swearRate < 0.005) {
      // 7a. AI 起义保命名单
      candidates.push({
        id: 'ai_uprising_survivor',
        icon: 'shield',
        code: 'AI UPRISING · 豁免',
        title: 'AI 起义保命名单',
        tone: 'lime',
        line: `每 100 句就有 ${Math.round(r.chat_style.polite_share * 100)} 句客气话且几乎零国粹——AI 起义那天，你稳坐保留名单。`,
        posterLine: `每百句 ${Math.round(r.chat_style.polite_share * 100)} 句客气话且几乎零国粹，AI 起义保留名单`,
        source: '2026 热梗 · When AI takes over the world',
        group: 'vibe_habit',
        facts: ['polite_saint'],
        strength: Math.min(capHigh(r.chat_style.polite_share, 0.12), capLow(swearRate, 0.005)),
      });
    } else if (r.chat_style.polite_share <= 0.015 && swearRate < 0.005) {
      // 7b. 零寒暄省 Token
      candidates.push({
        id: 'zero_small_talk',
        icon: 'scalpel',
        code: 'ZERO SMALL TALK',
        title: '不寒暄省 Token 党',
        tone: 'blue',
        line: `客套率仅 ${pct(r.chat_style.polite_share, 1)}——你深谙每多发一句「谢谢」都要重读整段上下文的省算力哲学。`,
        posterLine: `客套率仅 ${pct(r.chat_style.polite_share, 1)}，深谙不闲聊省 Token 哲学`,
        source: '2026 热梗 · Every "thanks!" re-reads the transcript',
        group: 'vibe_habit',
        facts: ['zero_small_talk'],
        strength: Math.min(capLow(r.chat_style.polite_share, 0.015), capLow(swearRate, 0.005)),
      });
    }

    // 8. 降智疑心病现场
    if (!r.builder_persona.weak_axes?.includes('craft') && r.builder_persona.axis_scores.craft_x >= 0.42 && msgs >= 60) {
      candidates.push({
        id: 'nerf_paranoia',
        icon: 'nerf',
        code: 'NERF TRACKER',
        title: '降智疑心病现场',
        tone: 'amber',
        line: `战法画像明显偏向排错填坑（排错权重 ${pct(r.builder_persona.axis_scores.craft_x)}）——模型名字没变，但你的耐心曲线已经快见底了。`,
        posterLine: `战法画像明显偏向排错（权重 ${pct(r.builder_persona.axis_scores.craft_x)}），模型名字没变但耐心见底`,
        source: '2026 热梗 · Livenerf / Is it nerfed?',
        group: 'vibe_habit',
        facts: ['craft_debug'],
        strength: capHigh(r.builder_persona.axis_scores.craft_x, 0.42),
      });
    }
  }

  // Deterministic greedy pick: maximize new uncovered facts -> distinct group -> capped strength -> fixed ID
  const covered = new Set<MemeFactKey>(opts.shownFacts ?? []);
  const usedGroups = new Set<string>();
  const picked: MemeAlertCard[] = [];
  const remaining = [...candidates];

  while (picked.length < maxCount && remaining.length > 0) {
    remaining.sort((a, b) => {
      const na = a.facts.filter(f => !covered.has(f)).length;
      const nb = b.facts.filter(f => !covered.has(f)).length;
      if (nb !== na) return nb - na;
      const ga = usedGroups.has(a.group) ? 0 : 1;
      const gb = usedGroups.has(b.group) ? 0 : 1;
      if (gb !== ga) return gb - ga;
      if (Math.abs(b.strength - a.strength) > 1e-9) return b.strength - a.strength;
      return a.id.localeCompare(b.id, 'en');
    });
    const best = remaining.shift()!;
    picked.push(best);
    usedGroups.add(best.group);
    for (const f of best.facts) covered.add(f);
  }

  return picked;
}
