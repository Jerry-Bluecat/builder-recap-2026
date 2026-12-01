import type { Camp, Intent, PlaystyleId, SlotType } from './types';

export const PLAYSTYLE: Record<PlaystyleId, { name: string; tag: string; roast: string }> = {
  auto_foreman: { name: '赛博包工头', tag: '后台托管流', roast: '自己只管立规矩和看回执，脏活累活全外包给后台自动化。' },
  gate_warden: { name: '门禁守卫派', tag: '边界风控流', roast: '宁可让任务原地停跑，也绝不放任 AI 没验收就乱动线上。' },
  context_feeder: { name: '资料投喂派', tag: '整篇喂料流', roast: '自己惜字如金，一出手就是动辄上千字原文砸进框里让 AI 拆账。' },
  swarm_conductor: { name: '子代理编排派', tag: '多兵团协作', roast: '不止自己聊，还习惯在对话里一口气派出一排子代理分工干活。' },
  deep_diver: { name: '深度对话派', tag: '单线程死磕', roast: '不爱动不动新开窗口，一个问题能拉着 AI 在同一线程死磕到底。' },
  quick_draw: { name: '快闪问答派', tag: '快充即走流', roast: '把 AI 当超级快充工具，一两轮拿完答案就关窗，绝不多废话。' },
};

export const DAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export const INTENT: Record<Intent, string> = {
  bug: '救火修 Bug', why: '灵魂拷问', ui: '像素扣细节', go: '暴力催更', redo: '推倒重来', plan: '先交方案',
  test: '跑测验真', clean: '屎山清淤', better: '强迫症挑刺', locate: '顺藤摸瓜', shot: '照图施工', ship: '光速发版',
};

/** Typical thing you'd say when doing this – used only as a caption flavour next to counts. */
export const INTENT_SAYING: Record<Intent, string> = {
  bug: '「又炸了，快看」', why: '「这到底咋回事？」', ui: '「往左挪 2px」', go: '「继续，别停」', redo: '「不行，重写」', plan: '「先给三套思路」',
  test: '「跑一遍测试看看」', clean: '「太乱了，理一下」', better: '「能不能更优雅点」', locate: '「这逻辑藏哪了」', shot: '「照这张图抄作业」', ship: '「行了，直接提」',
};

export const SLOT: Record<SlotType, { emoji: string; label: string }> = {
  peak: { emoji: '🔥', label: '火力峰值' },
  deep_night: { emoji: '🌙', label: '修仙高点' },
  weekend_burst: { emoji: '🫠', label: '周末偷卷' },
  workday_sprint: { emoji: '🚀', label: '发版冲刺' },
};
export function slotLabel(slot: SlotType, day: number) {
  if (slot === 'workday_sprint') return { emoji: '🚀', label: day === 0 ? '开工冲刺' : '发版冲刺' };
  return SLOT[slot];
}

const AGENT: Record<string, string> = {
  'claude-code': 'Claude Code', codex: 'Codex', 'gemini-cli': 'Gemini CLI', antigravity: 'Antigravity', dsh: 'DSH', pi: 'Pi',
  kimi: 'Kimi CLI', opencode: 'OpenCode', goose: 'Goose', codebuddy: 'CodeBuddy', workbuddy: 'WorkBuddy', qoder: 'Qoder',
};
export const agentName = (id: string) => AGENT[id] ?? id;
export const modelDisplayName = (name: string) => (name === '其他模型' ? '未收录新模型' : name);

export function modelShort(name: string) {
  const s = modelDisplayName(name);
  return s
    .replace(/^Claude\s+/i, '')
    .replace(/^GPT-/i, '')
    .replace(/^Gemini\s+(\d+(?:\.\d+)?)\s+Hydrogen/i, 'G$1 H2')
    .replace(/^Gemini\s+(\d+(?:\.\d+)?)\s+/i, 'G$1 ')
    .replace(/^Gemini\s+/i, 'G ')
    .replace(/^DeepSeek\s+/i, 'DS ')
    .replace(/^Codex Auto Review$/i, 'Review');
}

const MODEL_PALETTE: [RegExp, string][] = [
  [/claude.*opus/i, '#ff7b3a'],
  [/claude.*sonnet/i, '#ff5d8f'],
  [/claude.*haiku/i, '#fbbf24'],
  [/gemini.*neon/i, '#a497ff'],
  [/gemini.*hydrogen/i, '#5eead4'],
  [/gemini.*carbon/i, '#c084fc'],
  [/gemini/i, '#7dd3fc'],
  [/gpt-6\.2/i, '#38bdf8'],
  [/gpt-6\.1/i, '#60a5fa'],
  [/gpt-6.*astra/i, '#818cf8'],
  [/gpt-6/i, '#8fd3ff'],
  [/gpt-5\.6/i, '#d4ff3f'],
  [/gpt-5\.5/i, '#a3e635'],
  [/gpt-5\.4/i, '#34d399'],
  [/gpt-5|codex/i, '#4ade80'],
  [/\b(?:gpt-4|o\d|.*(?:mini|nano))/i, '#facc15'],
  [/deepseek/i, '#2dd4bf'],
  [/kimi/i, '#f472b6'],
];
export function modelColor(name: string | null | undefined) {
  if (!name) return '#8d8576';
  for (const [re, col] of MODEL_PALETTE) if (re.test(name)) return col;
  return '#fb923c';
}

export const CAMP: Record<Camp, string> = {
  claude: 'Claude 系', codex: 'Codex 系', antigravity: 'Antigravity', 'gemini-cli': 'Gemini CLI',
  dsh: 'DSH', pi: 'Pi', kimi: 'Kimi CLI', opencode: 'OpenCode', goose: 'Goose',
  codebuddy: 'CodeBuddy', workbuddy: 'WorkBuddy', qoder: 'Qoder', other: '其他',
};

export const TOOL_BUCKETS: { key: 'read_explore' | 'edit_write' | 'bash_exec' | 'web_search' | 'subagent' | 'other'; label: string; hint: string }[] = [
  { key: 'read_explore', label: '翻代码', hint: '读文件 / 翻仓库' },
  { key: 'edit_write', label: '写代码', hint: '改文件 / 补逻辑' },
  { key: 'bash_exec', label: '敲终端', hint: '跑脚本 / 干测试' },
  { key: 'web_search', label: '上网查', hint: '搜资料 / 抓页面' },
  { key: 'subagent', label: '摇小弟', hint: '派子 Agent 干活' },
  { key: 'other', label: '其他', hint: '零碎杂活' },
];

export const VISIBILITY = {
  unlisted: { label: '凭链接可看', hint: '不进任何列表，拿到链接的人才能打开' },
  public: { label: '公开', hint: '任何人都能看' },
  private: { label: '仅自己', hint: '只有带管理凭证的浏览器能打开' },
} as const;

export const hh = (h: number) => String(h).padStart(2, '0') + ':00';
