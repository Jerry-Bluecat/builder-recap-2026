// Frozen indicative USD per million tokens. Estimates are not subscription invoices.
const tiers = [
  [/opus/i, 'Claude Opus', 15, 75, true],
  [/(?:^|[-_. ])fable(?:$|[-_. \d])/i, 'Claude Fable', 15, 75, true],
  [/(?:^|[-_. ])mythos(?:$|[-_. \d])/i, 'Claude Mythos', 15, 75, true],
  [/sonnet/i, 'Claude Sonnet', 3, 15, false],
  [/haiku/i, 'Claude Haiku', 0.8, 4, false],
  [/gemini(?:.*[-_. ])?flash(?:[-_. ]|$)/i, 'Gemini Flash', 0.3, 2.5, false],
  [/gemini(?:.*[-_. ])?pro(?:[-_. ]|$)/i, 'Gemini Pro', 1.25, 10, true],
  [/gemini-4(?:[.-]|$)/i, 'Gemini 4', 1.25, 10, true],
  [/gpt-6(?:[.-]|$)/i, 'GPT-6', 2.5, 15, true],
  [/(?:\b(?:gpt|codex|o\d+)[\w.-]*[-_. ]|^)(?:mini|nano)(?:$|[-_. ])/i, 'GPT Mini', 0.4, 1.6, false],
  [/gpt-5|codex/i, 'GPT-5', 1.25, 10, true], [/gpt-4/i, 'GPT-4', 2.5, 10, false],
  [/(?:^|[-_. ])grok(?:$|[-_. \d])/i, 'Grok', 3, 15, true],
  [/kimi|moonshot/i, 'Kimi', 0.6, 2.5, false], [/deepseek/i, 'DeepSeek', 0.28, 0.42, false]
];

const cap = s => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '');

function stripNoise(raw) {
  let s = String(raw ?? '').trim().replace(/^[^/]+\//, '');
  s = s.replace(/\[[^\]]+\]/g, '').replace(/-\d{8}$/, '');
  for (let i = 0; i < 4; i++) {
    const next = s.replace(/-(?:tiered|xhigh|high|medium|low|thinking|preview|latest|lite|worker|agy|orchestrator)$/i, '');
    if (next === s) break;
    s = next;
  }
  return s.trim();
}

function detailedFamily(raw, fallback) {
  const s = stripNoise(raw);
  if (!s) return fallback;

  // Claude: claude-opus-5-5 / claude-fable-5-2 / claude-mythos-5-1 / claude-3-5-sonnet
  let m = /claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:[.-](\d+))?/i.exec(s);
  if (m) return `Claude ${cap(m[1])} ${m[2]}${m[3] ? '.' + m[3] : ''}`;
  m = /claude-(\d+)(?:[.-](\d+))?-(opus|sonnet|haiku|fable|mythos)/i.exec(s);
  if (m) return `Claude ${cap(m[3])} ${m[1]}${m[2] ? '.' + m[2] : ''}`;
  m = /\b(fable|mythos)[-_ ]?(\d+)(?:[.-](\d+))?\b/i.exec(s);
  if (m) return `Claude ${cap(m[1])} ${m[2]}${m[3] ? '.' + m[3] : ''}`;

  // GPT: gpt-6.1-sol / gpt-6-astra / gpt-5.6-sol / gpt-5.5 / gpt-4o-mini / gpt-4.1-nano
  m = /\bgpt-?(\d+(?:\.\d+)?o?)(?:[-_. ](sol|astra|terra|luna|mini|nano|turbo|codex|pro))?/i.exec(s);
  if (m) return `GPT-${m[1]}${m[2] ? ' ' + cap(m[2]) : ''}`;
  if (/\bgpt-reserve\b/i.test(s)) return 'GPT Reserve';
  m = /\b(o\d+)(?:[-_. ](mini|pro))?\b/i.exec(s);
  if (m && fallback === 'GPT Mini') return `${m[1].toLowerCase()}${m[2] ? ' ' + cap(m[2]) : ''}`;
  if (/^codex-auto-review$/i.test(s)) return 'Codex Auto Review';
  if (/^codex-mini/i.test(s)) return 'Codex Mini';
  if (/^codex\b/i.test(s)) return 'Codex';

  // Gemini: gemini-4-neon / gemini-4-argon / gemini-4-hydrogen / gemini-4-carbon / gemini-3.5-flash
  m = /gemini-(\d+(?:\.\d+)?)-(neon|argon|hydrogen|carbon|prototype|pro|flash|ultra)/i.exec(s);
  if (m) return `Gemini ${m[1]} ${cap(m[2])}`;
  m = /gemini-pro-.*?(neon|argon|hydrogen|carbon)/i.exec(raw ?? '');
  if (m) return `Gemini Pro ${cap(m[1])}`;
  if (/gemini-flash/i.test(s)) return 'Gemini Flash';
  if (/gemini-pro/i.test(s)) return 'Gemini Pro';

  // Grok: grok-4.7 / grok-4-fast / grok-code
  m = /\bgrok[-_. ]?(\d+(?:\.\d+)?)(?:[-_. ](mini|fast|code|build))?\b/i.exec(s);
  if (m) return `Grok ${m[1]}${m[2] ? ' ' + cap(m[2]) : ''}`;

  // DeepSeek: deepseek-flash / deepseek-v4-pro / deepseek-r1 / deepseek-v3
  m = /deepseek-(v\d+(?:\.\d+)?|r\d+)(?:-(pro|lite|flash))?/i.exec(s);
  if (m) return `DeepSeek ${m[1].toUpperCase()}${m[2] ? ' ' + cap(m[2]) : ''}`;
  if (/deepseek-flash/i.test(s)) return 'DeepSeek Flash';

  // Kimi: kimi-k3.1 / kimi-k2.5 / kimi-k2
  m = /kimi-(k\d+(?:\.\d+)?)/i.exec(s);
  if (m) return `Kimi ${m[1].toUpperCase()}`;

  return fallback;
}

export function modelName(...names) {
  for (const value of names) {
    if (typeof value !== 'string') continue;
    const name = value.trim();
    if (name && name.toLowerCase() !== '<synthetic>') return name;
  }
}
export function modelInfo(name) {
  const bare = String(name ?? '').trim().replace(/^[^/]+\//, '');
  const [, baseFamily, input, output, flagship] = tiers.find(([pattern]) => pattern.test(bare)) ?? [null, '其他模型', 0, 0, false];
  const family = baseFamily === '其他模型' && !/\bgpt-reserve\b/i.test(bare) ? '其他模型' : detailedFamily(name, baseFamily);
  return { family: family.slice(0, 32), input, output, flagship };
}
export function modelCamp(name, family) {
  const bareName = String(name ?? '').trim().replace(/^[^/]+\//, '');
  const s = `${bareName} ${family ?? ''}`.trim();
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
export function tokens(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const val = (...keys) => {
    for (const k of keys) if (Number.isSafeInteger(usage[k]) && usage[k] >= 0) return usage[k];
    return 0;
  };
  const input = val('input_tokens','inputTokens','input','prompt_tokens','promptTokenCount','input_other') +
    val('cache_read_input_tokens','cacheReadInputTokens','cache_read_tokens','cacheRead','input_cache_read') + val('cache_creation_input_tokens','cacheCreationInputTokens','cacheWrite','input_cache_creation');
  const output = val('output_tokens','outputTokens','output','completion_tokens','candidatesTokenCount');
  const total = val('total_tokens','totalTokens','totalTokenCount','total') || input + output;
  return total ? { total, output: Math.min(total, output) } : null;
}
