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

const shellTags = /<(\/?)(recommended_plugins|skill|subagent_notification|permissions|collaboration_mode|turn_aborted|environment_context|system-reminder)(?=[\s/>])(?:\s+[^<>]*?)?\/?\s*>/gi;

function stripShells(text,agent) {
  let kept = '', cursor = 0;
  const stack = [];
  for (const match of text.matchAll(shellTags)) {
    const tag = match[2].toLowerCase();
    if (agent !== 'codex' && tag !== 'environment_context' && tag !== 'system-reminder') continue;
    const end = match.index + match[0].length;
    if (match[1]) {
      const open = stack.lastIndexOf(tag);
      if (open < 0) continue;
      stack.length = open;
      if (!stack.length) cursor = end;
    } else {
      if (!stack.length) {
        const before = text.slice(cursor,match.index);
        if (tag !== 'system-reminder' && !/(?:^|\n)[ \t]*$/.test(before)) continue;
        kept += before;
      }
      if (!match[0].endsWith('/>')) stack.push(tag);
      else if (!stack.length) cursor = end;
    }
  }
  return (kept + (stack.length ? '' : text.slice(cursor))).trim();
}

export function cleanUser(text,agent) {
  let value = stripShells(text.trim(),agent);
  if (/^(?:# AGENTS\.md instructions\b|<INSTRUCTIONS>)/.test(value)) {
    const end = value.indexOf('</INSTRUCTIONS>');
    value = end < 0 ? '' : value.slice(end+'</INSTRUCTIONS>'.length).trim();
  }
  if (agent === 'codex' && /^Side conversation boundary\.(?:\s|$)/.test(value)) return '';
  if (agent === 'claude-code' && /^(?:This session is being continued from a previous conversation\b|Background \(from the session that started this one\):)/.test(value)) return '';
  return value;
}
