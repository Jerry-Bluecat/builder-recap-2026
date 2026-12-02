import type { Camp, Intent, ModelCampId, PlaystyleId, SlotType, StackPattern } from './types';

export const PLAYSTYLE: Record<PlaystyleId, { name: string; tag: string; roast: string }> = {
  auto_foreman: { name: '赛博包工头', tag: '后台托管流', roast: '自己只管立规矩和看回执，脏活累活全外包给后台自动化。' },
  gate_warden: { name: '门禁守卫派', tag: '边界风控流', roast: '宁可让任务原地停跑，也绝不放任 AI 没验收就乱动线上。' },
  context_feeder: { name: '资料投喂派', tag: '整篇喂料流', roast: '自己惜字如金，一出手就是动辄上千字原文砸进框里让 AI 拆账。' },
  swarm_conductor: { name: '子代理编排派', tag: '多兵团协作', roast: '不止自己聊，还习惯在对话里一口气派出一排子代理分工干活。' },
  deep_diver: { name: '深度对话派', tag: '单线程死磕', roast: '不爱动不动新开窗口，一个问题能拉着 AI 在同一线程死磕到底。' },
  quick_draw: { name: '快闪问答派', tag: '快充即走流', roast: '把 AI 当超级快充工具，一两轮拿完答案就关窗，绝不多废话。' },
};

export interface ModelArchetype {
  label: string;
  color: string;
  alert: string;
  alertAlt?: string;
  pros: string;
  cons: string;
  coldLine: string;
}

export const MODEL_ARCHETYPE: Record<ModelCampId, ModelArchetype> = {
  claude: {
    label: 'Claude 系', color: '#ff7b3a',
    alert: 'Weekly limit · “You\'re right to be angry.”',
    alertAlt: 'frustration_regex · 限额冷却中',
    pros: '复杂多文件与长程主控稳，Opus / Fable 写难活与审代码像靠谱主程',
    cons: '周限额吃紧动不动撞墙，外加封号焦虑、顺毛道歉与隔三差五「降智玄学」',
    coldLine: '多半是被 5 小时 / 周限额撞麻了，或者一进门就被「不支持的地区」劝退。'
  },
  codex: {
    label: 'Codex / GPT 系', color: '#4ade80',
    alert: 'The Meter · Banked reset 已就位',
    alertAlt: '[?] Awaiting approval · 敲门签字中',
    pros: '规划清后执行够硬、后台与云端长跑耐造，适合重构攻坚与跨厂二审',
    cons: '额度池收紧带来「The Meter」心理压力，门禁足时偶尔还爱回来敲门请示',
    coldLine: '通常拉出来当严谨二审，或者等官方「重置教」发福利时才点开两回。'
  },
  gemini: {
    label: 'Gemini 系', color: '#a497ff',
    alert: 'Neon / Argon · 1M CTX 老二逆袭',
    pros: 'Gemini 4 Neon 长任务性价比直追旗舰，1M 上下文与多模态吞吐够顶',
    cons: '重度代理模式下额度烧得快，超长推导偶发丢符号，社区口碑偏两极',
    coldLine: '平时收在工具箱里，遇上超长仓库、多模态或主力限额才拉「哈基米」救场。'
  },
  deepseek: {
    label: 'DeepSeek 系', color: '#2dd4bf',
    alert: '峰谷电价 · 便宜到像不限量',
    pros: 'V4.1 Flash 极速且缓存白菜价，周末低谷跑批与子代理外包毫无心痛感',
    cons: '高峰期偏慢或超时，部分第三方托管的 tool calling 与复杂终端任务偶发掉链子',
    coldLine: '急着用时撞上高峰卡顿或超时，顺手切回主力，等周末低谷再见。'
  },
  kimi: {
    label: 'Kimi 系', color: '#f472b6',
    alert: 'K3.1 Pro · 1.56TB 开源但显卡跑不动',
    pros: 'K3 / K3.1 Pro 开源前沿编码与难题短会话能打，长文档与前端多模态稳',
    cons: '长上下文 API 费用偏高、本地权重吃显存，第三方 harness 偶尔水土不服',
    coldLine: '遇到超长中文资料或卡点才请出山，本地显卡看了一眼权重体积默默关窗。'
  },
  qwen: {
    label: 'Qwen 通义千问', color: '#38bdf8',
    alert: 'Thinking 16K+ · 本地 27B 甜点档',
    pros: 'Qwen 3.6 / 3.8 27B 消费级显卡甜点档，Apache 2.0 友好、本地隐私平替首选',
    cons: '默认爱过度思考（Overthinking）拖慢节奏，长思考链性价比偶尔划不来',
    coldLine: '试跑了几次消费级显卡本地平替，日常主力还是切回顺手的云端。'
  },
  glm: {
    label: 'GLM 智谱', color: '#60a5fa',
    alert: '10:00 Coding Plan · 秒售罄抢票中',
    pros: 'GLM-5.3 / 5.4 开源 agentic 编码与自托管性价比极强，企业级平替真香',
    cons: 'Coding Plan 10 点整点秒没抢不到，高峰偶发 429，Flash 版节奏偏慢',
    coldLine: '大概率是 10 点没抢到 Coding Plan 门票，只好先拿别家顶着凑合用。'
  },
  minimax: {
    label: 'MiniMax 系', color: '#fbbf24',
    alert: 'M3.1 Flash · 龙虾御用低价引擎',
    pros: 'M3.1 Flash 成本压得狠、Agent 底座与全栈/多模态出活快，轻量任务省钱',
    cons: '超长复杂任务容易撞步数或时间上限，重活吞吐略慢于顶尖旗舰',
    coldLine: '拿来跑过几趟轻量 Agent 和页面打样，重活还是交回主力阵营。'
  },
  grok: {
    label: 'Grok / xAI', color: '#e2e8f0',
    alert: 'Cursor → Grok Build · 3-10x 重写上线',
    pros: '实时 X 检索与多 Bot 后台团队编排顺手，重写后的 Grok Build 轻快省内存',
    cons: '重度 coding 烧 token 极猛（token sink），突然改名引发老用户情怀震荡',
    coldLine: '点开围观了一圈 Cursor 改名 Grok Build 或查热点，写主仓库还是回老窝。'
  },
  other: {
    label: '其他模型', color: '#8d8576',
    alert: '神秘外援 · 客串出场',
    pros: '用来尝鲜或补齐特定细分场景的奇兵',
    cons: '暂未纳入主价表的自定义或新发布模型',
    coldLine: '点开尝了口鲜，很快就回到了主力阵营。'
  }
};

export const STACK_PATTERN: Record<StackPattern, { title: string; roast: string }> = {
  monogamist: { title: '专一单推党', roast: '全年 85% 及以上实测算力押在同一模型阵营，认准一家就不轻易换桌。' },
  dual_review: { title: '双巨头主力配置', roast: 'Claude 与 Codex 两大阵营合计占 70% 及以上实测算力，且各自不少于 15%。' },
  triad_commander: { title: '三巨头并行配置', roast: 'Claude、Codex 与 Gemini 三大阵营实测算力各自达到 10% 及以上，多线并行轮换。' },
  value_mixer: { title: '美系 + 国产混搭流', roast: '美系主力与国产阵营实测算力各自达到 10% 及以上，双阵营配合使用。' },
  domestic_power: { title: '国产阵营主力军', roast: '国产模型阵营合计扛下 50% 及以上实测算力，把高性价比与开源生态用到位。' },
  all_rounder: { title: '多模型轮换派', roast: '至少三大阵营各自贡献 8% 及以上实测算力，按场景与状态随时切牌。' },
};

export function campOfFamily(family: string | null | undefined): ModelCampId {
  const s = String(family ?? '').trim().replace(/^[^/]+\//, '');
  if (/claude|(?:^|[-_. ])(?:fable|mythos)[-_ ]?\d/i.test(s)) return 'claude';
  if (/\b(?:gpt|o[134]|codex)\b|gpt-|codex-/i.test(s)) return 'codex';
  if (/gemini/i.test(s)) return 'gemini';
  if (/deepseek/i.test(s)) return 'deepseek';
  if (/kimi|moonshot/i.test(s)) return 'kimi';
  if (/qwen/i.test(s)) return 'qwen';
  if (/\b(?:glm|chatglm)\b|glm-/i.test(s)) return 'glm';
  if (/minimax/i.test(s)) return 'minimax';
  if (/(?:^|[-_. ])grok(?:$|[-_. \d])/i.test(s)) return 'grok';
  return 'other';
}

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
  [/claude.*(?:fable|mythos)/i, '#fb7185'],
  [/claude.*sonnet/i, '#ff5d8f'],
  [/claude.*haiku/i, '#fbbf24'],
  [/gemini.*neon/i, '#a497ff'],
  [/gemini.*argon/i, '#818cf8'],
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
  [/(?:^|[-_. ])grok(?:$|[-_. \d])/i, '#e2e8f0'],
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
