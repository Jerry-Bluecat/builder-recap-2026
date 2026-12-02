import { heatmap, histogram, clockScore, count, ranked, timezoneEasterEgg } from './heatmap.mjs';
import { toolBucket, fingerprint, humanProse, templateSignature, isAskBackTool, hasGuardRule, temperamentVote, craftVote } from './clean.mjs';
import { modelInfo, modelName, modelCamp } from './pricing.mjs';
import { persona } from './persona.mjs';
import { validateReport } from './validate.mjs';
import { agents } from './adapters/index.mjs';

const agentsSet = new Set(agents);

function localClock(timezone) {
  const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  return at=>{
    const p = Object.fromEntries(fmt.formatToParts(at).map(x=>[x.type,x.value]));
    const date = [p.year,p.month,p.day].join('-');
    return {date,month:+p.month,hour:+p.hour,minute:+p.minute,day:(new Date(date+'T00:00:00Z').getUTCDay()+6)%7};
  };
}

const CLAUDE_MSG_ID_RE = /^msg_[A-Za-z0-9]{16,}$/;
const CLAUDE_TOOL_ID_RE = /^toolu_[A-Za-z0-9]{16,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isGlobalClaudeId(e) {
  if (e.agent !== 'claude-code' || typeof e.id !== 'string') return false;
  if (e.kind === 'tool') return CLAUDE_TOOL_ID_RE.test(e.id);
  if (e.kind === 'user') return UUID_RE.test(e.id);
  if (e.kind === 'usage' || e.kind === 'reply' || e.kind === 'limit') {
    return CLAUDE_MSG_ID_RE.test(e.id) || UUID_RE.test(e.id);
  }
  return false;
}

function uniqueEvents(events, derived = [], rawOwners = []) {
  const claudeAncestors = new Map();
  const referencedAncestors = new Set();
  for (const [child, ancestor] of derived) {
    if (!child || !ancestor || child === ancestor) continue;
    if (!claudeAncestors.has(child)) claudeAncestors.set(child, new Set());
    claudeAncestors.get(child).add(ancestor);
    referencedAncestors.add(ancestor);
  }
  // Cycle-safe DAG depth: nodes on or reaching a cycle deterministically fall back to depth 0.
  const depthMemo = new Map();
  const cyclicNodes = new Set();
  const depthState = new Map(); // 1 = visiting, 2 = done
  const computeDepth = id => {
    if (depthState.get(id) === 2) return depthMemo.get(id) ?? 0;
    if (depthState.get(id) === 1) { cyclicNodes.add(id); return 0; }
    depthState.set(id, 1);
    const parents = claudeAncestors.get(id);
    let d = 0, reachesCycle = false;
    if (parents?.size) {
      for (const p of parents) {
        if (depthState.get(p) === 1) { reachesCycle = true; cyclicNodes.add(p); continue; }
        const pd = computeDepth(p);
        if (cyclicNodes.has(p)) reachesCycle = true;
        else d = Math.max(d, 1 + pd);
      }
    }
    depthState.set(id, 2);
    if (reachesCycle) { cyclicNodes.add(id); depthMemo.set(id, 0); return 0; }
    depthMemo.set(id, d);
    return d;
  };
  for (const id of claudeAncestors.keys()) computeDepth(id);
  const sessionDepth = id => depthMemo.get(id) ?? 0;

  // Preserve Claude physical subagent -> root parent links before deduplication.
  const claudeDirectOwner = new Map();
  for (const [agent, sid, owner] of rawOwners) {
    if (agent === 'claude-code' && sid && owner && sid !== owner) claudeDirectOwner.set(sid, owner);
  }
  for (const e of events) {
    if (e.agent === 'claude-code' && e.owner && e.owner !== e.session) {
      claudeDirectOwner.set(e.session, e.owner);
    }
  }
  const resolveClaudeRoot = sid => {
    let cur = sid;
    const seen = new Set();
    while (claudeDirectOwner.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = claudeDirectOwner.get(cur);
    }
    return cur;
  };

  // Single pre-scan of Claude non-history global keys for deterministic, transitive ownership ranking.
  const claudeRootMaxAt = new Map();
  const claudeRootKeys = new Map();
  const claudeGlobalKeyRoots = new Map();
  for (const e of events) {
    if (e.agent !== 'claude-code' || e.history) continue;
    const root = resolveClaudeRoot(e.session);
    const prev = claudeRootMaxAt.get(root);
    if (prev === undefined || e.at > prev) claudeRootMaxAt.set(root, e.at);
    if (isGlobalClaudeId(e)) {
      const gk = `${e.kind}:${e.id}`;
      if (!claudeRootKeys.has(root)) claudeRootKeys.set(root, new Set());
      claudeRootKeys.get(root).add(gk);
      if (!claudeGlobalKeyRoots.has(gk)) claudeGlobalKeyRoots.set(gk, new Set());
      claudeGlobalKeyRoots.get(gk).add(root);
    }
  }
  const claudeRootHasUnique = new Map();
  for (const [root, keys] of claudeRootKeys) {
    let hasUnique = false;
    for (const gk of keys) {
      if ((claudeGlobalKeyRoots.get(gk)?.size ?? 0) === 1) { hasUnique = true; break; }
    }
    claudeRootHasUnique.set(root, hasUnique);
  }

  // Per-session scalar rank tuple (independent of comparison partner or scan order -> strict total order).
  // Real sessions (unique events, referenced ancestors, or owned physical subagents) always outrank unreferenced pure copies.
  const claudeRankKey = sid => {
    const root = resolveClaudeRoot(sid);
    const hasUnique = claudeRootHasUnique.get(root) ?? false;
    const isReferenced = referencedAncestors.has(root);
    const isOwnedSub = claudeDirectOwner.has(sid);
    const isUnreferencedPureCopy = !hasUnique && !isReferenced && !isOwnedSub;
    const distinctCount = claudeRootKeys.get(root)?.size ?? 0;
    return [
      isUnreferencedPureCopy ? 1 : 0,
      sessionDepth(root),
      (isReferenced || isOwnedSub) ? 0 : 1,
      hasUnique ? 0 : 1,
      hasUnique ? 0 : -distinctCount,
      isOwnedSub ? 0 : 1,
      claudeRootMaxAt.get(root) ?? Number.MAX_SAFE_INTEGER,
      String(sid)
    ];
  };
  const compareClaudeSession = (a, b) => {
    const ka = claudeRankKey(a), kb = claudeRankKey(b);
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    }
    return 0;
  };
  const preferOwner = (e, old) => {
    if (old.history && !e.history) return true;
    if (!old.history && e.history) return false;
    if (e.session !== old.session) {
      return compareClaudeSession(e.session, old.session) < 0;
    }
    return false;
  };
  const preferUsage = (cand, cur) => {
    if (cand.value.total !== cur.value.total) return cand.value.total > cur.value.total;
    if (cand.session !== cur.session) {
      const cmp = compareClaudeSession(cand.session, cur.session);
      if (cmp !== 0) return cmp < 0;
    }
    if (cand.value.output !== cur.value.output) return cand.value.output < cur.value.output;
    return cand.at < cur.at;
  };
  const unique = new Map();
  const bestUsage = new Map();
  const bestModel = new Map();
  const claudeUserAliasTimes = new Map();
  for (const e of events) {
    const globalClaude = isGlobalClaudeId(e);
    const key = globalClaude
      ? JSON.stringify([e.agent,'*',e.kind,e.id])
      : JSON.stringify([e.agent,e.session,e.kind,e.id]);
    if (globalClaude && e.kind === 'user' && !e.history) {
      if (!claudeUserAliasTimes.has(key)) claudeUserAliasTimes.set(key, new Map());
      const bySession = claudeUserAliasTimes.get(key);
      if (!bySession.has(e.session)) bySession.set(e.session, e.at);
    }
    if (e.kind === 'usage') {
      const curBest = bestUsage.get(key);
      if (!curBest || preferUsage(e, curBest)) bestUsage.set(key, e);
      if (e.model) {
        const curModel = bestModel.get(key);
        if (!curModel || (e.session !== curModel.session && compareClaudeSession(e.session, curModel.session) < 0)) {
          bestModel.set(key, { session: e.session, model: e.model });
        }
      }
    }
    const old = unique.get(key);
    if (!old) {
      unique.set(key,e);
    } else if (e.session === old.session) {
      if (old.history && !e.history) unique.set(key,e);
    } else if (preferOwner(e,old)) {
      unique.set(key,e);
    }
  }
  for (const [key, best] of bestUsage) {
    const ownerRec = unique.get(key);
    if (!ownerRec) continue;
    const model = ownerRec.model ?? best.model ?? bestModel.get(key)?.model;
    if (best.value !== ownerRec.value || model !== ownerRec.model) {
      unique.set(key, { ...ownerRec, value: best.value, ...(model ? { model } : {}) });
    }
  }
  const timeline = [...unique.values()].sort((a,b)=>a.at-b.at);
  // Match history mirrors one-to-one. A later repetition of the same prompt is a new turn.
  const transcripts = new Map();
  const mirrorKey = (agent,session,value) => fingerprint([agent,session,value]);
  for (const [k,e] of unique) if (e.agent==='claude-code' && e.kind==='user' && !e.history) {
    const aliasTimes = claudeUserAliasTimes.get(k);
    if (aliasTimes?.size) {
      for (const [s, at] of aliasTimes) {
        const key = mirrorKey(e.agent,s,e.value);
        if (!transcripts.has(key)) transcripts.set(key,[]);
        transcripts.get(key).push(at);
      }
    } else {
      const key = mirrorKey(e.agent,e.session,e.value);
      if (!transcripts.has(key)) transcripts.set(key,[]);
      transcripts.get(key).push(e.at);
    }
  }
  for (const times of transcripts.values()) times.sort((a,b)=>a-b);
  return timeline.filter(e=>{
    if (!e.history) return true;
    const times = transcripts.get(mirrorKey(e.agent,e.session,e.value));
    const i = times?.findIndex(at=>Math.abs(at-e.at)<=5000) ?? -1;
    if (i<0) return true;
    times.splice(i,1);
    return false;
  });
}

const SWEAR_QUICK_RE = /卧槽|我操|他妈的|傻逼|妈的|fuck|shit/i;
const OPERATE_QUICK_RE = /我操[作控]/u;
const SWEAR_EXTRA_STRIP = [
  /\b(?:(?:stop|shop)\s+that\s+shit|no\s+shit)\b/gi
];
const SWEAR_RE = /卧槽|我操(?![作控纵心盘演办刀持练劳守行场]|个心)|他妈的|傻逼|(?<![我爸妈爹娘奶爷阿老大姑姨叔舅姐哥弟妹干后亲继])妈的|(?<![\p{L}\p{N}_/$\\-])(?:fuck|shit)(?![\p{L}\p{N}_/-])/giu;
const OPERATE_FALSE_RE = /我操[作控]/gu;

export function matchSwears(text) {
  const raw = String(text ?? '');
  if (!SWEAR_QUICK_RE.test(raw)) return [];
  let clean = humanProse(raw);
  for (const re of SWEAR_EXTRA_STRIP) clean = clean.replace(re, ' ');
  return clean.match(SWEAR_RE) ?? [];
}

export function matchOperateFalseSwears(text) {
  const raw = String(text ?? '');
  if (!OPERATE_QUICK_RE.test(raw)) return [];
  return humanProse(raw).match(OPERATE_FALSE_RE) ?? [];
}

const RAW_POLITE_RE = /谢谢|感谢|辛苦|麻烦|请|\b(?:please|thanks?|thank\s+you)\b/i;
const POLITE_NEGATION = /(?:(?:(?:从来)?(?:不用|不必|无需|不需要|不|没|没有|别|不要)\s*(?:再)?(?:说|讲|用|打|发|写)过?|(?:不用|不必|无需|不需要)\s*(?:再)?)\s*(?:客气|谢谢|多谢|感谢|辛苦|麻烦|请帮我|请问|please|thanks?|thank\s+you)|\b(?:(?:never|don't|do\s+not)\s+(?:say|use|write)\s+(?:please|thanks?|thank\s+you)|(?:no\s+need\s+to|don't|do\s+not)\s+thank\b))/giu;
const POLITE_NEGATION_TEST = new RegExp(POLITE_NEGATION.source, 'iu');
const POLITE_RULES = [
  ['thanks', /谢谢|多谢|非常感谢|感谢(?:你|您|啦|了|帮忙|协助|解答|支持|大佬)?(?!使用|阅读|关注|观看|收看|收听|订阅|转发|点赞|分享)|(?<![\p{L}\p{N}_/$\\-])(?:thanks|thank\s+you|thank\s+u|thx)(?![\p{L}\p{N}_/-])/iu],
  ['xinku', /(?<![太好很真挺不最有多这那])辛苦(?:了|啦|你|您|帮|看|查|改|跑|写|做|整理|处理|确认|跟进|一下)|^辛苦[！!。.~～]*$/u],
  ['mafan', /(?<![太好很真挺不最怕惹省找添嫌搞弄])麻烦(?:你|您|帮|看|查|改|修|写|跑|测|加|删|整理|处理|确认|检查|分析|总结|生成|发|给|再|先|顺便|把|将|一下|了|啦)/u],
  ['qingbang', /请(?:你|您)?帮(?:我|忙|着)?/u],
  ['qingwen', /请问/u],
  ['courtesy', /劳驾|拜托|有劳|不好意思|打扰了/u],
  ['please', /(?<![\p{L}\p{N}_/$\\-])please(?![\p{L}\p{N}_/-])(?!\s+(?:note|ensure|verify|make\s+sure|follow|read|refer\s+to|see|install|upgrade|configure|set|enable|disable|provide|return|output|respond|adhere|strictly|do\s+not|don't|avoid|remember|contact|visit|consult|try\s+again|check\s+your|specify|use\s+the)\b)/iu]
];

function politeScope(clean) {
  const lines = clean.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) return '';
  const chars = [...clean].length;
  if (chars > 200 && lines.length >= 3 && /^#{1,6}\s/.test(lines[0])) return '';
  if (chars > 400 && lines.length >= 5) {
    const head = [...lines[0]].slice(0, 160).join('');
    const tail = [...lines[lines.length - 1]].slice(-120).join('');
    return head + '\n' + tail;
  }
  return clean;
}

export function matchPolite(text) {
  const target = politeScope(humanProse(text)).replace(POLITE_NEGATION, ' ');
  if (!target.trim()) return null;
  for (const [kind, re] of POLITE_RULES) if (re.test(target)) return kind;
  return null;
}

function politeWaterReason(text) {
  const s = String(text ?? '');
  if (/请求|申请|邀请|请假|请客|请柬|请愿|请帖|聘请|敦请|报请|提请|呈请|回请|宴请|请示/u.test(s)) return '请求/申请/邀请';
  if (/(?:太|好|真|挺|很|有点儿?|特别|非常|实在|这么|那么|更|最|嫌|怕|省得|免得|惹|找|添|出|遇到|带来|制造|避免|解决|搞出)\s*麻烦|麻烦(?:死了|极了|透了|得很|事儿?|不断|太多|太大|一堆)/u.test(s)) return '吐槽「太麻烦」';
  if (POLITE_NEGATION_TEST.test(s)) return '否定客气话';
  if (/```|`[^`\n]+`|https?:\/\/|www\./i.test(s)) return '代码/链接';
  if (/[“「『"][^”」』"\n]{1,160}[”」』"]|(?<![\p{L}\p{N}])'[^'\n]{1,32}'(?![\p{L}\p{N}])/u.test(s)) return '引文摘录';
  if (/^[ \t]*(?:(?:npm|yarn|pnpm|pip|uv|cargo|git|docker|node|python|brew)\s+(?:ERR!|WARN)|(?:FATAL|ERROR|EACCES|ENOENT)\b)/im.test(s) || ([...s].length > 200 && s.split(/\r?\n/).filter(Boolean).length >= 3 && /^#{1,6}\s/.test(s.trim())) || ([...s].length > 400 && s.split(/\r?\n/).filter(Boolean).length >= 5)) return '粘贴长文档/报错';
  if (/请勿|请(?:严格|注意|确保|遵循|按|不要|先|再|在|将|把)|\bplease\s+(?:note|ensure|verify|follow|return|output)\b/iu.test(s)) return '公告/裸「请」指令';
  return '语境误伤';
}

function stats(map,key) {
  if (!map.has(key)) map.set(key,{sessions:new Set(),days:new Set(),tokens:0});
  return map.get(key);
}

function medianNum(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a,b)=>a-b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
}

function streakStats(dateSet) {
  const dates=[...dateSet].sort();
  let last=0,streak=0,longest=0,peakMonth=null;
  for (const date of dates) {
    const day=Date.parse(date)/86400000;
    streak=day===last+1 ? streak+1:1;
    if (streak>longest) {longest=streak;peakMonth=+date.slice(5,7);}
    last=day;
  }
  return {dates,longest,peakMonth};
}

export function aggregate(scan,{year=2026,timezone=Intl.DateTimeFormat().resolvedOptions().timeZone,systemTimezone=Intl.DateTimeFormat().resolvedOptions().timeZone,now=new Date()}={}) {
  const local = localClock(timezone);
  const owners = new Map(), sessionProjects = new Map(), autoPhysical = new Map();
  const key = (agent,session)=>JSON.stringify([agent,session]);
  // Collect physical thread metadata from raw events & adapter owner links before dedup so subagent owners survive even with zero events.
  for (const [agent, sid, owner] of scan.owners ?? []) {
    if (agent && sid && owner && sid !== owner) owners.set(key(agent,sid),key(agent,owner));
  }
  for (const e of scan.events) {
    const physical = key(e.agent,e.session);
    if (e.owner && e.owner !== e.session) owners.set(physical,key(e.agent,e.owner));
    if (e.project && !sessionProjects.has(physical)) sessionProjects.set(physical,e.project);
    if (e.turnAutomated === undefined) {
      const conf = e.sourceConfidence ?? 0;
      const cur = autoPhysical.get(physical);
      if (!cur || conf > cur.confidence || (conf === cur.confidence && e.automated && !cur.automated)) {
        autoPhysical.set(physical,{automated:Boolean(e.automated),confidence:conf});
      }
    }
  }
  const events = uniqueEvents(scan.events, scan.derived, scan.owners);
  for (const e of events) {
    const physical = key(e.agent,e.session);
    if (e.owner && e.owner !== e.session) owners.set(physical,key(e.agent,e.owner));
    if (e.project) sessionProjects.set(physical,e.project);
  }
  const resolveOwner = physical => {
    let owner = physical;
    const visited = new Set();
    while (owners.has(owner) && !visited.has(owner)) { visited.add(owner); owner = owners.get(owner); }
    return owner;
  };
  const months = Array.from({length:12},(_,i)=>({month:i+1,tokens:0,sessions:new Set(),camps:new Map(),models:new Map()}));
  const users = [], autoUsers = [], days = new Set(), humanDays = new Set(), sessions = new Set(), before = new Set();
  const rootActivity = new Map(), autoThreads = new Set();
  const asiaHours = Array(24).fill(0);
  const byAgent = new Map(), byModel = new Map(), byCamp = new Map(), projects = new Map(), claudeDays = new Map();
  const campEntry = camp => {
    if (!byCamp.has(camp)) byCamp.set(camp,{tokens:0,autoTokens:0,sessions:new Set(),humanMessages:0,craft:[0,0,0],swears:0,polites:0});
    return byCamp.get(camp);
  };
  const swearWords = new Map(), swearModels = new Map(), politeBreakdown = new Map(), waterReasons = new Map(), askIds = new Set();
  const buckets = {read_explore:0,edit_write:0,bash_exec:0,web_search:0,subagent:0,other:0};
  const humanBuckets = {read_explore:0,edit_write:0,bash_exec:0,web_search:0,subagent:0,other:0};
  const humanCharLens = [], humanTurnsByRoot = new Map();
  const craftIntent = [0,0,0];
  let assistant_chars=0,user_chars=0,swear_count=0,polite_count=0,short=0,questions=0,english=0,night=0;
  let hits=0, cost=0, flagship=0, latest=null, latestScore=-1;
  let unpriced=0, autoTokens=0, humanLate=0, autoLate=0;
  let operateFalseSwears=0, politeWaterCount=0, guardRules=0, abortedRuns=0;
  let sumR=0, sumP=0, longInputsOver800=0, repeatedFiltered=0, childHistoryFiltered=0;
  // Attribute prompts to the next reply's model within the same turn when the client omits the model on input.
  const nextModel = new Map();
  for (let i=events.length-1;i>=0;i--) {
    const e=events[i], k=key(e.agent,e.session);
    if (e.kind==='reply' || e.kind==='usage') {
      const m = modelName(e.model);
      if (m) nextModel.set(k,m);
    } else if (e.kind==='abort') {
      nextModel.delete(k);
    } else if (e.kind==='user') {
      if (!e.model && nextModel.has(k)) events[i]={...e,model:nextModel.get(k)};
      nextModel.delete(k);
    }
  }
  function resolveAuto(physical, isChild) {
    const own = autoPhysical.get(physical);
    if (own && (own.automated || own.confidence > 0)) return own.automated;
    if (!isChild) return false;
    let cur = owners.get(physical);
    const seen = new Set([physical]);
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const st = autoPhysical.get(cur);
      if (st && (st.automated || st.confidence > 0)) return st.automated;
      cur = owners.get(cur);
    }
    return false;
  }
  const templates = new Map();
  const eventSignatures = new Map();
  for (const e of events) {
    if (e.kind !== 'user') continue;
    const physical = key(e.agent,e.session);
    if (e.history && owners.has(physical)) continue;
    const isAuto = e.turnAutomated !== undefined ? e.turnAutomated : resolveAuto(physical, Boolean(e.child));
    if (isAuto) continue;
    const time = local(e.at);
    if (+time.date.slice(0,4) !== year) continue;
    const sig = templateSignature(e.value);
    if (sig.chars < 60) continue;
    eventSignatures.set(e, sig.normalized);
    if (!templates.has(sig.normalized)) templates.set(sig.normalized, {sessions:new Set(), days:new Set()});
    const entry = templates.get(sig.normalized);
    entry.sessions.add(resolveOwner(physical));
    entry.days.add(time.date);
  }
  const repeatedTemplates = new Set([...templates].filter(([,v])=>v.sessions.size>=3 || v.days.size>=3).map(([k])=>k));
  for (const e of events) {
    const time = local(e.at);
    const physical = key(e.agent,e.session);
    const owner = resolveOwner(physical);
    const project = e.project ?? sessionProjects.get(owner);
    if (+time.date.slice(0,4)<year && project) before.add(project);
    if (+time.date.slice(0,4)!==year) continue;
    const isAuto = e.turnAutomated !== undefined ? e.turnAutomated : resolveAuto(physical, Boolean(e.child));
    if (e.kind==='abort') { if (isAuto) abortedRuns++; continue; }
    if (e.kind==='ask_reply') { if (e.callId) askIds.add(JSON.stringify([e.agent,e.session,e.callId])); continue; }
    if (e.kind==='user' && e.history && owners.has(physical)) { childHistoryFiltered++; continue; }
    if (e.kind==='user' && !isAuto && repeatedTemplates.has(eventSignatures.get(e))) { repeatedFiltered++; continue; }
    const month=months[time.month-1];
    days.add(time.date); sessions.add(owner); month.sessions.add(owner);
    if (!rootActivity.has(owner)) rootActivity.set(owner,{hasHuman:false,hasAuto:false});
    if (isAuto) { rootActivity.get(owner).hasAuto=true; autoThreads.add(physical); }
    else rootActivity.get(owner).hasHuman=true;
    const info = modelInfo(e.model);
    const camp = e.model ? campEntry(modelCamp(e.model,info.family)) : null;
    if (camp) camp.sessions.add(owner);
    const groups = [stats(byAgent,e.agent)];
    if (e.model) groups.push(stats(byModel,info.family));
    if (project) groups.push(stats(projects,project));
    for (const g of groups) {g.sessions.add(owner); g.days.add(time.date);}
    if (e.kind==='usage') {
      const {total,output} = e.value;
      month.tokens += total;
      if (isAuto) autoTokens += total;
      if (camp) { camp.tokens += total; if (isAuto) camp.autoTokens += total; }
      count(month.camps,e.agent==='claude-code' ? 'claude' : agentsSet.has(e.agent) ? e.agent : 'other',total);
      if (e.model) count(month.models,info.family,total);
      for (const g of groups) g.tokens+=total;
      cost+=((total-output)*info.input+output*info.output)/1e6;
      if (!info.input) unpriced+=total;
      if (info.flagship) flagship+=total;
      if (e.agent==='claude-code') count(claudeDays,JSON.stringify([time.date,e.model]),total);
    } else if (e.kind==='tool') {
      const tb=toolBucket(e.value);
      buckets[tb]++;
      if (!isAuto) humanBuckets[tb]++;
      if (isAskBackTool(e.value) && e.callId) askIds.add(JSON.stringify([e.agent,e.session,e.callId]));
    } else if (e.kind==='limit') hits++;
    else if (e.kind==='reply') { if (!isAuto) assistant_chars+=e.value; }
    else if (e.kind==='user') {
      if (isAuto) {
        autoUsers.push({...time,value:e.value});
        if (time.hour<6) autoLate++;
        if (hasGuardRule(e.value)) guardRules++;
        if (RAW_POLITE_RE.test(e.value)) { politeWaterCount++; count(waterReasons,'后台模板词'); }
        continue;
      }
      humanDays.add(time.date);
      users.push({...time,value:e.value});
      count(humanTurnsByRoot,owner);
      if (time.hour<6) humanLate++;
      asiaHours[(new Date(e.at).getUTCHours()+8)%24]++;
      const len=[...e.value].length;
      humanCharLens.push(len);
      if (len>800) longInputsOver800++;
      user_chars+=len;
      if (len<=20) short++;
      if (/[?？]|为什么|怎么|能否/.test(e.value)) questions++;
      if (/[a-z]/i.test(e.value) && (e.value.match(/[a-z]/gi)?.length ?? 0)>len/2) english++;
      const politeKind = matchPolite(e.value);
      const isPolite = Boolean(politeKind);
      if (politeKind) { polite_count++; count(politeBreakdown, politeKind); }
      else if (RAW_POLITE_RE.test(e.value)) { politeWaterCount++; count(waterReasons,politeWaterReason(e.value)); }
      const swears=matchSwears(e.value);
      swear_count+=swears.length;
      operateFalseSwears+=matchOperateFalseSwears(e.value).length;
      const tv=temperamentVote(e.value,swears.length,isPolite);
      sumR+=tv.r; sumP+=tv.p;
      const cv=craftVote(e.value);
      craftIntent[0]+=cv[0]; craftIntent[1]+=cv[1]; craftIntent[2]+=cv[2];
      if (camp) {
        camp.humanMessages++;
        camp.craft[0]+=cv[0]; camp.craft[1]+=cv[1]; camp.craft[2]+=cv[2];
        camp.swears+=swears.length;
        if (isPolite) camp.polites++;
      }
      for (const word of swears) count(swearWords,word.toLowerCase());
      if (swears.length && e.model) count(swearModels,info.family,swears.length);
      if (time.hour>=2 && time.hour*60+time.minute<330) night++;
      const score=((time.hour+18)%24)*60+time.minute;
      if (score>=latestScore) {latestScore=score;latest={date:time.date,time:String(time.hour).padStart(2,'0')+':'+String(time.minute).padStart(2,'0'),model:e.model ? info.family:null};}
    }
  }
  const maxima=new Map();
  for (const c of scan.cache) if (+c.date.slice(0,4)===year) {
    const k=JSON.stringify([c.date,modelName(c.model)]);
    maxima.set(k,Math.max(maxima.get(k) ?? 0,c.count));
  }
  let recovered=0;
  for (const [k,n] of maxima) {
    const gap=Math.max(0,n-(claudeDays.get(k) ?? 0));
    const info=modelInfo(JSON.parse(k)[1]);
    recovered+=gap; cost+=gap*info.input/1e6;
    if (!info.input) unpriced+=gap;
    if (info.flagship) flagship+=gap;
  }
  const observed=months.reduce((a,m)=>a+m.tokens,0);
  const total=observed+recovered;
  const {dates,longest,peakMonth}=streakStats(days);
  const {longest:humanLongest}=streakStats(humanDays);
  let humanOnlySessions=0, autoOnlySessions=0, mixedSessions=0;
  for (const owner of sessions) {
    const a=rootActivity.get(owner);
    if (a?.hasAuto && a?.hasHuman) mixedSessions++;
    else if (a?.hasAuto) autoOnlySessions++;
    else humanOnlySessions++;
  }
  const order=map=>[...map].sort(([ak,a],[bk,b])=>b.tokens-a.tokens || b.sessions.size-a.sessions.size || String(ak).localeCompare(String(bk),'en'));
  const share=(n,d)=>d ? +(n/d).toFixed(6):0;
  const allModels=order(byModel).map(([family,s])=>({family,sessions:s.sessions.size,tokens:s.tokens,share:share(s.tokens,observed),days:s.days.size}));
  const models=allModels.slice(0,32);
  const top=allModels[0], min=[...allModels].sort((a,b)=>a.sessions-b.sessions || a.tokens-b.tokens || a.family.localeCompare(b.family,'en'))[0];
  const projLabel = p => [...String(p).split(/[/\\]/).filter(Boolean).at(-1) || '项目'].slice(0,40).join('');
  const orderedProjects = order(projects);
  const [project,projectStats] = orderedProjects[0] ?? [];
  const topProjects = orderedProjects.slice(0,5).map(([p,s])=>({
    name:projLabel(p),sessions:s.sessions.size,tokens:s.tokens,share:share(s.tokens,observed),days:s.days.size
  }));
  const {heatmap_7x24,heatmap_stories,heatmap_cell_intents,style,phrases,bubbles}=heatmap(users);
  const allGrid=histogram();
  for (const u of users) allGrid[u.day][u.hour]++;
  for (const u of autoUsers) allGrid[u.day][u.hour]++;
  const cHuman=clockScore(heatmap_7x24,users.length);
  const cAll=clockScore(allGrid,users.length+autoUsers.length);
  const supported = field=>scan.adapters.some(a=>a[field]);
  const coverage={adapters:scan.adapters.map(({agent,status,files_discovered,files_parsed,files_failed})=>({agent,status,files_discovered,files_parsed,files_failed})),
    rate_limit_supported:supported('rate_limit_supported'),tool_usage_supported:supported('tool_usage_supported')};
  const n=users.length;
  const automation={
    human_only_sessions:humanOnlySessions,auto_only_sessions:autoOnlySessions,mixed_sessions:mixedSessions,
    threads:autoThreads.size,messages:autoUsers.length,tokens:autoTokens,
    session_share:share(autoOnlySessions,sessions.size),token_share:share(autoTokens,observed),
    night_messages:autoLate,night_share:share(autoLate,humanLate+autoLate),
    mixed_clock_night:+cAll.toFixed(6),clock_flipped:cAll>=0.5 && cHuman<0.5,
    human_active_days:humanDays.size,human_longest_streak_days:humanLongest,
    guard_rules:guardRules,aborted_runs:abortedRuns
  };
  const vibe_notes={
    operate_false_swears:operateFalseSwears,
    polite_water_count:politeWaterCount,
    polite_water_top:ranked(waterReasons)[0]?.[0] ?? null,
    ask_back_count:askIds.size
  };
  const allCamps=[...byCamp].map(([id,c])=>{
    const cSum=c.craft[0]+c.craft[1]+c.craft[2];
    const maxC=Math.max(...c.craft);
    const winners=[0,1,2].filter(i=>c.craft[i]===maxC);
    const topCraft=(c.humanMessages>=5 && cSum>=2 && winners.length===1) ? 'AFX'[winners[0]] : null;
    return {camp:id,tokens:c.tokens,token_share:share(c.tokens,observed),auto_token_share:share(c.autoTokens,c.tokens),
      sessions:c.sessions.size,human_messages:c.humanMessages,top_craft:topCraft,swear_count:c.swears,polite_count:c.polites};
  }).sort((a,b)=>b.tokens-a.tokens || b.sessions-a.sessions || a.camp.localeCompare(b.camp,'en'));
  const namedCamps=allCamps.filter(c=>c.camp!=='other' && c.tokens>0);
  const campShare=id=>namedCamps.find(c=>c.camp===id)?.token_share ?? 0;
  let stackPattern=null;
  if (observed>0 && namedCamps.length>0) {
    const usShare=campShare('claude')+campShare('codex')+campShare('gemini')+campShare('grok');
    const cnShare=campShare('deepseek')+campShare('kimi')+campShare('qwen')+campShare('glm')+campShare('minimax');
    if (Math.max(...namedCamps.map(c=>c.token_share))>=0.85) stackPattern='monogamist';
    else if (campShare('claude')>=0.15 && campShare('codex')>=0.15 && campShare('claude')+campShare('codex')>=0.7) stackPattern='dual_review';
    else if (campShare('claude')>=0.1 && campShare('codex')>=0.1 && campShare('gemini')>=0.1) stackPattern='triad_commander';
    else if (usShare>=0.1 && cnShare>=0.1) stackPattern='value_mixer';
    else if (cnShare>=0.5) stackPattern='domestic_power';
    else if (namedCamps.filter(c=>c.token_share>=0.08).length>=3) stackPattern='all_rounder';
  }
  const model_insights={stack_pattern:stackPattern,camps:allCamps.slice(0,4)};
  const report={schema_version:1,collector_version:'1.1.0',year,generated_at:now.toISOString(),timezone,
    coverage_end:[year+'-12-31',local(now).date].sort()[0],coverage,
    agents:order(byAgent).map(([agent,s])=>({agent,sessions:s.sessions.size,observed_tokens:s.tokens})),
    first_session_date:dates[0] ?? null,active_days:days.size,longest_streak_days:longest,streak_peak_month:peakMonth,total_sessions:sessions.size,
    observed_tokens:observed,recovered_tokens:recovered,total_tokens:total,estimated_usd:+cost.toFixed(4),pricing_version:'indicative-v1',
    flagship_token_share:share(flagship,total),user_chars,assistant_chars,swear_count,swear_top_word:ranked(swearWords)[0]?.[0] ?? null,
    swear_top_model:ranked(swearModels)[0]?.[0] ?? null,polite_count,top_phrases:ranked(phrases).slice(0,5).map(([id,count])=>({id,count})),
    chat_style:{message_count:n,avg_chars:Math.round(user_chars/(n||1)),median_chars:Math.round(medianNum(humanCharLens)),short_share:share(short,n),question_share:share(questions,n),english_share:share(english,n),polite_share:share(polite_count,n),sample_sufficient:n>=15},
    tool_usage:{supported:coverage.tool_usage_supported,total_calls:Object.values(buckets).reduce((a,b)=>a+b,0),buckets},
    heatmap_7x24,heatmap_cell_intents,heatmap_stories,top_model:top?.family ?? null,top_model_short:top?.family ?? null,
    top_model_share:top?.share ?? 0,top_model_sessions:top?.sessions ?? 0,top_model_days:top?.days ?? 0,min_model:min?.family ?? null,
    min_model_sessions:min?.sessions ?? 0,active_model_count:allModels.length,models,total_projects:projects.size,first_seen_projects:[...projects.keys()].filter(p=>!before.has(p)).length,
    top_project_name:project ? projLabel(project):null,
    top_project_share:share(projectStats?.tokens ?? 0,observed),top_project_sessions:projectStats?.sessions.size ?? 0,
    ...(topProjects.length ? {top_projects:topProjects} : {}),latest_build:latest,
    night_owl_share:share(night,n),rate_limit_hits:coverage.rate_limit_supported ? hits:null,automation,vibe_notes,model_insights,
    months:months.map(m=>({month:m.month,tokens:m.tokens,sessions:m.sessions.size,top_camp:ranked(m.camps)[0]?.[0] ?? 'other',top_model:ranked(m.models)[0]?.[0] ?? null}))};
  const humanTurns = [...humanTurnsByRoot.values()];
  const personaSignals = {
    temperament: { sumR, sumP },
    craftIntent,
    humanTools: humanBuckets,
    longInputsOver800,
    humanSessionCount: humanTurns.length,
    medianHumanTurns: medianNum(humanTurns),
    pctHumanSessionsLe3: humanTurns.length ? humanTurns.filter(t=>t<=3).length / humanTurns.length : 0
  };
  report.builder_persona=persona(report,phrases,personaSignals);
  if (bubbles.length>=3) report.chat_style.bubbles=bubbles;
  if (n>=15) {
    const code=report.builder_persona.primary_code;
    const intro=code[1]==='B' ? '你一开口就直奔正题，键盘上很少有多余的字。':'你习惯把来龙去脉铺在桌上，连下一步怎么验收都交代得明明白白。';
    report.chat_style.summary=intro+(code[2]==='P' ? '催进度的时候还给我留一句客气话，我连想偷懒都得先掂量一下。':'我刚把这轮的活交上来，你的下一句已经在发送框里等着了。');
  }
  validateReport(report);
  const egg=timezoneEasterEgg({timezone,systemTimezone,heatmap_7x24,asiaHours,englishShare:english/(n||1)});
  const filtered_user_messages={
    child_session:(scan.filtered?.child_session ?? 0)+childHistoryFiltered,
    shell_or_meta:scan.filtered?.shell_or_meta ?? 0,
    a2a_or_automation:(scan.filtered?.a2a_or_automation ?? 0)+autoUsers.length,
    repeated_template:repeatedFiltered
  };
  return {report,style,diagnostics:{year,timezone,adapters:scan.adapters,unpriced_tokens:unpriced,
    filtered_user_messages,polite_breakdown:Object.fromEntries(ranked(politeBreakdown)),
    swear_breakdown:Object.fromEntries(ranked(swearWords)),...(egg ? {easter_eggs:[egg]} : {})}};
}
