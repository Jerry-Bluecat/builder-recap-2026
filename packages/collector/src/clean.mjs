import { createHash } from 'node:crypto';

export function fingerprint(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

export function plainText(parts) {
  if (typeof parts === 'string') return parts;
  if (Array.isArray(parts)) return parts.map(plainText).filter(Boolean).join('\n');
  if (!parts || typeof parts !== 'object') return '';
  if (parts.type && !['text','input_text','output_text','TextPart','textPart'].includes(parts.type)) return '';
  return typeof parts.text === 'string' ? parts.text : '';
}

const intents = {
  bug: /报错|修复|崩了|排错|\b(?:bug|debug|fix|error)\b/i,
  why: /为什么|为啥|\bwhy\b/i, ui: /界面|按钮|留白|间距|配色|\bui\b/i,
  go: /继续|直接上|开干|\b(?:go|continue)\b/i, redo: /重来|重写|再来|重做|返工|不对|\bredo\b/i,
  plan: /方案|计划|设计思路|\bplan\b/i, test: /测试|回归|跑一遍|\btests?\b/i,
  clean: /重构|清理|整理|\brefactor\b/i, better: /优化|改进|优雅|\bimprove\b/i,
  locate: /定位|查一下|找到|\blocate\b/i, shot: /截图|\bscreenshot\b/i,
  ship: /上线|发布|发版|部署|\b(?:ship|deploy|release)\b/i
};
export function intentIds(text) {
  return Object.keys(intents).filter(id => intents[id].test(text));
}
export function toolBucket(name) {
  const tool = String(name).split(/__|\./).pop().toLowerCase();
  if (/agent|delegate|^task$|subtask/.test(tool)) return 'subagent';
  if (/web|search.engine|browse|fetch|google.search/.test(tool)) return 'web_search';
  if (/bash|shell|terminal|exec|command|stdin/.test(tool)) return 'bash_exec';
  if (/edit|write|patch|replace|create.file/.test(tool)) return 'edit_write';
  if (/read|list|ls$|find|grep|glob|explore|search|view|open.file/.test(tool)) return 'read_explore';
  return 'other';
}

// Only this conservative subset may automatically appear in a shareable report.
const clausePattern = /^(?:(?:还是|又|先|再|把|帮我|一下|这块|这里|这个|那个|别|不要|直接|能不能|怎么|为什么|看看|看下|改改|继续|重来|重写|重新|跑|一遍|一次|测试|回归|报错|修复|解决|复现|排查|定位|修好|修|改|代码|逻辑|方案|计划|思路|确认|对齐|截图|界面|按钮|间距|留白|松一点|小一点|太挤了|上线|发版|部署|发布|今天|今晚|明天|先睡了|收工|谢谢|辛苦了|麻烦|请|好|了|吧|吗|不对|挺好|没过|过了|行|可以|等一下|稳住|bug|ui|test|please|thanks|ship|it|fix|again|run|the|tests|now|[ ，,。！？!?、])+)$/iu;
export function reportSafeClause(phrase) {
  return clausePattern.test(phrase);
}

// Check the whole sentence before splitting clauses, so delimiters inside URLs,
// credentials or a customer instruction cannot turn the suffix into a sample.
const privatePatterns = [
  /[/\\@<>{}\[\]`_#$￥¥€£=|]|https?|www\.|\.[a-z]{2,}/iu,
  /sk-|gh[pousr]_|github_pat_|Bearer\b|AKIA|-----BEGIN|[a-z\d+_-]{16,}/iu,
  /\p{N}{4}|\d[\d ().\-]{3,}\d|\d\.\d|[\d零一二三四五六七八九十百千万亿]\s*(?:年|月|日|号|元|块钱|美元|美金|万|亿)|\d\s*(?:块|刀|折|USD|RMB)/iu,
  /[\p{Cc}\p{Cf}]|联系|联络|客户|公司|集团|工作室|报价|合同|订单|账号|账户|密码|口令|密钥|令牌|验证码|手机|电话|邮箱|地址|身份证|银行卡|微信|薪资|预算|交易|保密|敏感|私密|内部项目|负责人|发给|转给|抄送|叫上|对接/u,
  /\b(?:client|customer|password|secret|token|invoice|email|phone|contact|inc|corp|ltd)\b/iu,
  /(?:找|问|给|让|跟|和|请)(?:一下)?[老小]?[王李张陈刘赵周吴郑孙徐黄林马胡郭钱方宋杨谢许邓何]|[老小][王李张陈刘赵周吴郑孙徐黄林马胡郭钱方宋杨谢许邓何]|\p{Script=Han}(?:总监|经理|先生|女士|老师)/u,
  /(?:^|[\s，,])[王李张陈刘赵周吴郑孙徐黄林马胡郭钱方宋杨谢许邓何]\p{Script=Han}{1,2}(?:$|[，,\s！？!?]|说|的|来|去)/u,
  /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b|(?:\p{Script=Han}|^)\s*[A-Z][a-z]+(?=\s*\p{Script=Han}|[!?., ]*$)|\b(?:ask|tell|to|with)\s+[A-Z][a-z]+\b/u
];
export function safeSamples(text) {
  if (/```|~~~|<\/?[\w:-]+\b[^>]*>/u.test(text) || (text.includes('\n') && /[[{]/u.test(text))) return [];
  // A label on one line can introduce an otherwise ordinary-looking secret on the next.
  for (const label of text.matchAll(/^([^\n]*[:：])[ \t]*\r?\n/gm)) {
    if (privatePatterns.some(pattern=>pattern.test(label[1].normalize('NFKC')))) return [];
  }
  const found = new Set();
  for (const sentence of text.split(/[。\n]/u)) {
    const check = sentence.trim().normalize('NFKC');
    if (privatePatterns.some(pattern=>pattern.test(check))) continue;
    for (const part of sentence.match(/[^；;！？!?]+[！？!?]*/gu) ?? []) {
      const clauses = [...part.trim()].length > 30 ? part.split(/[，,]/u) : [part];
      for (const chunk of clauses) {
        const phrase = chunk.trim(), size = [...phrase].length;
        if (size >= 3 && size <= 30 && /\p{L}/u.test(phrase)) found.add(phrase);
      }
    }
  }
  return [...found];
}

const codexOnlyTags = new Set(['recommended_plugins','skill','permissions','collaboration_mode','turn_aborted']);
const shellTags = /<(\/?)(recommended_plugins|skill|subagent_notification|subagent-notification|permissions|collaboration_mode|turn_aborted|environment_context|in-app-browser-context|send_user_message_question_reply|system-reminder|teammate-message|task-notification|command-message|command-name|command-args|local-command-stdout|local-command-stderr|local-command-caveat|automation-context|automation_context|scheduled-task|scheduled_task|agent-message|agent_message|swarm-message|swarm_message)(?=[\s/>])(?:\s+([^<>]*?))?\/?\s*>/gi;

const clientUiInjectedPatterns = [
  /^(?:PLEASE\s+IMPLEMENT\s+THIS\s+PLAN|Implement\s+the\s+following\s+plan)\s*:/i,
  /^I hit my usage limit while you were working,\s*but it has reset now\.\s*Please continue\b/i
];

const automatedOrA2aPatterns = [
  /^(?:\[(?:automation|scheduled(?:\s+task)?|cron|timer|background\s+task|subagent|agent[- ]to[- ]agent|a2a|swarm|handoff|system)\]|(?:scheduled\s+task|automated\s+task|automation\s+run|cron\s+trigger|periodic\s+check|background\s+task\s+notification|subagent\s+task|swarm\s+brief)\s*[:：])/i,
  /^(?:【(?:定时任务|自动化任务|自动巡检|子代理任务|跨\s*Agent\s*交接|交接卡|系统通知|派活单|任务单|工作单|前端单|后端单|验收单|审查单|修复单|小样第\s*\d+\s*版)[^】]{0,40}】|(?:定时任务触发|自动化任务触发|定时巡检触发|子代理委派|跨\s*Agent\s*交接)\s*[:：])/i,
  /^---\r?\n[\s\S]{1,1200}?\nname:\s*\S+[\s\S]{0,1200}?\n---\r?\n/i,
  /^(?:You are (?:a|an|the)\s+(?:subagent|worker|reviewer|verifier|specialist|autonomous\s+agent|background\s+agent|coding\s+agent|research\s+agent)\b|Role:\s*[^\n]+\r?\n(?:Task|Objective|Brief|Scope|Instructions):\s*)/i,
  /^(?:From:\s*(?:coordinator|orchestrator|subagent|worker|codex|claude|antigravity|agent[-_a-z0-9]*)\b|Message from (?:subagent|agent|coordinator|worker|background task)\b|\[(?:from|sender|to)\s*:\s*(?:coordinator|orchestrator|subagent|worker|codex|claude|antigravity)[^\]]*\])/i,
  /^(?:Conversation compacted\b|Context summary from previous session\b|HANDOFF(?:\s+PACKET|\s+BRIEF|\s+SUMMARY)?\s*[:：#])/i,
  /^(?:Your last turn ended with no visible answer\.|(?:Editorial|Review|Audit)\s+follow-up\s+for\b|(?:Codex|Claude|Antigravity|Gemini)\s+has\s+(?:now\s+)?(?:read|reviewed|finished|completed|saved|audited)\b|(?:Second|Third|Fourth|Final)\s+round\s*:\s*I\s+(?:agree|disagree|reviewed|checked)\b)/i,
  /^(?:(?:only|just)\s+(?:reply|respond|output|return)\s+(?:with\s+)?(?:[A-Z][A-Z0-9_-]{2,}|valid\s+json\b)|connectivity\s+diagnostic\.\s*reply\s+only\b|(?:仅|只)(?:回复|输出|返回)\s*[A-Z][A-Z0-9_-]{2,}(?:[。.\s，,]|$)|return\s+only\s+valid\s+json\b|这是[^\n]{0,30}(?:连通性测试|沙箱测试)[^\n]{0,80}(?:不要修改任何文件|不要运行任何工具|只回复\s*[A-Z0-9_]+))/i,
  /^(?:#{1,3}\s*(?:前端单|后端单|派活单|任务单|工作单|验收单|审查单|修复单|修改单|第\s*\d+\s*轮[^\n]{0,24})[：:\s｜|]|第\s*\d+\s*轮(?:审核结果|修改|审查|复核)[（(：:]|#{1,3}\s+[^\n]{2,60}(?:\r?\n)+[\s\S]{0,120}(?:只修改\s*[\w./-]|仅允许修改|你负责前端|只改\s*[\w./-]))/,
  /^(?:\/plan\s+(?:独立方案任务|请(?:你)?独立出一份|你是[^\n]{0,30}顾问|只读核对|只读审查|授权出处[（(])|(?:\/plan\s+)?(?:(?:重要[：:]\s*)?(?:只读写|仅允许修改|只允许修改|只做一件事[：:])[^\n]{0,140}(?:不要读|不要改|不修改|不要运行|不安装依赖)|(?:你是|你负责|你现在负责)[^\n]{0,100}(?:只读写|只改|只写|只读|不要运行|不运行任何|不改任何|不修改任何|不碰\s*git|不提交\s*git|不重新设计|授权(?:出处)?[（(]|后端[^\n]{0,20}由\s*(?:Codex|Claude|AGY|DSH|Gemini)))|请(?:你)?独立出一份[^\n]{0,30}(?:方案|意见)[^\n]{0,40}(?:只出方案|只读|不改任何|不写代码|不要运行)|任务[：:][^\n]{0,120}(?:只做样张|不改[^\n]{0,30}正式代码|不提交\s*git))/i,
  /^(?:先读\s*`?[^\n`]{1,80}\.md`?[^\n]{0,60}(?:全部照做|照着做|再读本单)|按\s*`?[^\n`]{1,80}\.md`?\s*(?:修|执行|做)|执行\s+[^\s\n]{3,160}(?:briefs?|tasks?)[/\\][^\s\n]+\.md\b)/i
];

function isJsonPayload(s) {
  if (s.length < 40) return false;
  const first = s[0], last = s[s.length - 1];
  if (!((first === '{' && last === '}') || (first === '[' && last === ']'))) return false;
  try { const parsed = JSON.parse(s); return parsed !== null && typeof parsed === 'object'; } catch { return false; }
}

function isRecapSelfPrompt(text) {
  return /collector\/start\.md/i.test(text) && /(?:builder-recap-2026|2026\s*AI\s*Builder|style-sample\.json)/i.test(text);
}

export function parseShells(text, agent, { automated = false } = {}) {
  const input = String(text ?? '').trim();
  if (!input) return { text: '', topControls: [], reason: null };
  let kept = '', cursor = 0;
  const stack = [];
  const topControls = [];
  for (const match of input.matchAll(shellTags)) {
    const tag = match[2].toLowerCase();
    if (agent !== 'codex' && codexOnlyTags.has(tag)) continue;
    const end = match.index + match[0].length;
    if (match[1]) {
      if (!stack.length) continue;
      if (stack[stack.length - 1] === tag) {
        stack.pop();
        if (!stack.length) cursor = end;
      } else {
        const open = stack.lastIndexOf(tag);
        if (open < 0) continue;
        stack.length = open;
        if (!stack.length) cursor = end;
      }
    } else {
      if (!stack.length) {
        const before = input.slice(cursor, match.index);
        if (tag !== 'system-reminder' && !/(?:^|\n)[ \t]*$/.test(before) && !(kept === '' && before.trim() === '')) continue;
        if (kept.trim() === '' && before.trim() === '') topControls.push({ tag, attrs: match[3] ?? '' });
        kept += before;
      }
      if (!match[0].endsWith('/>')) stack.push(tag);
      else if (!stack.length) cursor = end;
    }
  }
  let value = (kept + (stack.length ? '' : input.slice(cursor))).trim();
  if (/^(?:# AGENTS\.md instructions\b|<INSTRUCTIONS>)/.test(value)) {
    const end = value.indexOf('</INSTRUCTIONS>');
    value = end < 0 ? '' : value.slice(end + '</INSTRUCTIONS>'.length).trim();
  }
  if (agent === 'codex' && /^#\s*Files mentioned by the user:\s*\n/i.test(value)) {
    const req = /\n##\s*My request:\s*\n([\s\S]*)$/i.exec(value);
    if (req) value = req[1].trim();
  }
  const handoffEnd = /(?:^|\r?\n)==\s*End of handoff note;\s*the user's new message follows\s*==\s*(?:\r?\n)+/i.exec(value);
  if (handoffEnd) value = value.slice(handoffEnd.index + handoffEnd[0].length).trim();
  if (!value) return { text: '', topControls, reason: 'shell_or_meta' };
  if (/^\[Session handoff\s*[·:-]/i.test(value)) return { text: '', topControls, reason: 'shell_or_meta' };
  if (agent === 'codex' && /^Side conversation boundary\.(?:\s|$)/.test(value)) return { text: '', topControls, reason: 'shell_or_meta' };
  if (agent === 'claude-code' && /^(?:This session is being continued from a previous conversation\b|Background \(from the session that started this one\):)/.test(value)) return { text: '', topControls, reason: 'shell_or_meta' };
  if (clientUiInjectedPatterns.some(pattern=>pattern.test(value))) return { text: '', topControls, reason: 'shell_or_meta' };
  if (isRecapSelfPrompt(value)) return { text: '', topControls, reason: 'a2a_or_automation' };
  if (!automated && (isJsonPayload(value) || automatedOrA2aPatterns.some(pattern=>pattern.test(value)))) return { text: '', topControls, reason: 'a2a_or_automation' };
  return { text: value, topControls, reason: null };
}

export function cleanUserWithReason(text, agent, opts) {
  const parsed = parseShells(text, agent, opts);
  return { value: parsed.text, reason: parsed.reason };
}

export function cleanUser(text, agent, opts) {
  return cleanUserWithReason(text, agent, opts).value;
}

const autoPromptRe = /^(?:\s*(?:Automation\s*:|\[(?:cron|scheduled|automation|scheduled\s+task)[^\]]*\]|Scheduled\s+task\s*:)|[\s\S]{0,160}(?:running\s+as\s+a\s+scheduled\s+automation|automated\s+scheduled\s+run|scheduled\s+background\s+automation))/i;
export function isAutomationPrompt(text) {
  return autoPromptRe.test(String(text ?? ''));
}

const askBackToolRe = /^(?:request_user_input(?:_async)?|ask_user_question|askuserquestion|ask_question|ask_user)$/i;
export function isAskBackTool(name) {
  const tool = String(name ?? '').split(/__|\./).pop();
  return askBackToolRe.test(tool);
}

const guardRuleRe = /(?:门禁|停机|停止执行|立即停止|直接停|遇错即停|禁止(?:自动|直接)?(?:发送|外发|覆盖|删除|推送|修改|执行)|严禁(?:全表|覆盖|删除|发送|修改)|先确认|需确认|待确认|人工确认|不要自动发|只读不写|dry[\s-]?run|fail[\s-]?fast|stop\s+immediately|do\s+not\s+(?:send|push|delete|overwrite|modify)|ask\s+before|require\s+confirmation|send\s*=\s*false|schedule\s*=\s*false)/i;
export function hasGuardRule(text) {
  return guardRuleRe.test(String(text ?? ''));
}

function stripFence(raw, marker) {
  let i = raw.indexOf(marker);
  if (i < 0) return raw;
  let out = '', pos = 0;
  const len = marker.length;
  while (i >= 0) {
    out += raw.slice(pos, i) + ' ';
    const end = raw.indexOf(marker, i + len);
    if (end < 0) return out;
    pos = end + len;
    i = raw.indexOf(marker, pos);
  }
  return out + raw.slice(pos);
}

function isIdentifierToken(m) {
  if (m[0] === '$' || m[0] === '@' || m[0] === '/') return true;
  let seenAlnum = false, seenSep = false;
  for (let i = 0; i < m.length; i++) {
    const c = m.charCodeAt(i);
    const alnum = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    if (alnum) { if (seenSep) return true; seenAlnum = true; }
    else if (seenAlnum && (c === 45 || c === 46 || c === 95 || c === 47)) seenSep = true;
  }
  return false;
}

const proseStripPatterns = [
  /^[ \t]*(?:at\s+\S+\s+\([^)\n]+\)|File\s+"[^"]+",\s+line\s+\d+|Traceback \(most recent call last\):).*$/gm,
  /^[ \t]*(?:(?:npm|yarn|pnpm|pip|uv|cargo|git|docker|node|python|brew)\s+(?:ERR!|WARN|error|warning)\b|(?:FATAL|ERROR|WARN(?:ING)?|HINT|Exception|(?:[A-Z]\w*)?Error|EACCES|ENOENT|ECONNREFUSED)\b[:\s])[^\p{Script=Han}\n]*$/gmu,
  /`[^`\n]+`/g,
  /https?:\/\/\S+|www\.\S+/gi,
  /[“「『"][^”」』"\n]{1,160}[”」』"]/g,
  /(?<![\p{L}\p{N}])'[^'\n]{1,32}'(?![\p{L}\p{N}])/gu
];

export function humanProse(text) {
  let clean = stripFence(stripFence(String(text ?? ''), '```'), '~~~');
  for (const pattern of proseStripPatterns) clean = clean.replace(pattern, ' ');
  return clean.replace(/[$@/]?[\w.:/-]+/g, m => (isIdentifierToken(m) ? ' ' : m)).trim();
}

export function templateSignature(text) {
  const raw = String(text ?? '').trim();
  const normalized = raw.normalize('NFKC')
    .replace(/\b20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g,'<DATE>')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g,'<TIME>')
    .replace(/\b[0-9a-f]{7,40}\b/gi,'<HEX>')
    .replace(/\d+/g,'<N>')
    .replace(/\s+/g,' ')
    .trim()
    .toLowerCase();
  return {normalized,chars:[...raw].length};
}

const stripProseNoise = [
  /`[^`\n]+`/g,
  /https?:\/\/\S+|www\.\S+/gi,
  /[“「『"'][^”」』"'\n]{1,160}[”」』"']/g
];
function cleanProse(text) {
  let clean = stripFence(stripFence(String(text ?? ''), '```'), '~~~');
  for (const re of stripProseNoise) clean = clean.replace(re, ' ');
  return clean;
}

const harshRoastRe = /胡说|瞎编|胡扯|废话|垃圾|根本没改|完全没改|白写了|答非所问|听不懂人话|别装死|搞什么鬼/u;
const mildRoastRe = /重来|重写|重做|推倒|返工|还是不行|没生效|根本不对|全错了|改错了|这不是我要的|(?:^|[，,。\s])(?:不对|不行)(?:$|[，,。！!？?\s])|\b(?:redo|rewrite|wrong\s+again|still\s+broken)\b/iu;
export function temperamentVote(text, swearHits, isPolite) {
  const clean = cleanProse(text);
  const r = (swearHits > 0 || harshRoastRe.test(clean)) ? 1 : mildRoastRe.test(clean) ? 0.5 : 0;
  return { r, p: isPolite ? 1 : 0 };
}

const craftARe = /架构|重构|方案|计划|设计思路|思路|调研|竞品|拆解|测算|公式|对比|分析|策略|框架|评审|规划|建模|口径|\b(?:architect(?:ure)?|refactor|plan|design|research|benchmark|analy[sz]e|strategy|spec|proposal)\b/i;
const craftFRe = /界面|按钮|留白|间距|配色|截图|上线|发布|发版|部署|文案|脚本|海报|排版|分镜|生图|导出|长图|页面|样式|组件|原型|落盘|生成|\b(?:ui|ux|layout|css|ship|deploy|release|screenshot|copywriting|poster|export|landing|prototype)\b/i;
const craftXRe = /报错|修复|崩了|排错|复现|排查|定位|异常|卡住|失败|测试|回归|跑一遍|重来|重写|重做|返工|验证|验收|审计|\b(?:bug|debug|fix|error|crash|repro(?:duce)?|tests?|regression|redo|verify|audit)\b/i;
export function craftVote(text) {
  const clean = cleanProse(text);
  const a = craftARe.test(clean) ? 1 : 0;
  const f = craftFRe.test(clean) ? 1 : 0;
  const x = craftXRe.test(clean) ? 1 : 0;
  const sum = a + f + x;
  return sum ? [a / sum, f / sum, x / sum] : [0, 0, 0];
}
