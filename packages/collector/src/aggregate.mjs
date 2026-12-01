import { heatmap, count, ranked, timezoneEasterEgg } from './heatmap.mjs';
import { toolBucket, fingerprint } from './clean.mjs';
import { modelInfo, modelName } from './pricing.mjs';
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

function uniqueEvents(events) {
  const unique = new Map();
  for (const e of events) {
    const key = JSON.stringify([e.agent,e.session,e.kind,e.id]);
    const old = unique.get(key);
    if (!old || (e.kind==='usage' && e.value.total>old.value.total)) unique.set(key,e);
  }
  const timeline = [...unique.values()].sort((a,b)=>a.at-b.at);
  // Match history mirrors one-to-one. A later repetition of the same prompt is a new turn.
  const transcripts = new Map();
  const mirrorKey = e => fingerprint([e.agent,e.session,e.value]);
  for (const e of timeline) if (e.agent==='claude-code' && e.kind==='user' && !e.history) {
    const key = mirrorKey(e);
    if (!transcripts.has(key)) transcripts.set(key,[]);
    transcripts.get(key).push(e.at);
  }
  return timeline.filter(e=>{
    if (!e.history) return true;
    const times = transcripts.get(mirrorKey(e));
    const i = times?.findIndex(at=>Math.abs(at-e.at)<=5000) ?? -1;
    if (i<0) return true;
    times.splice(i,1);
    return false;
  });
}

const SWEAR_STRIP = [
  /```[\s\S]*?```/g,
  /`[^`\n]+`/g,
  /https?:\/\/\S+|www\.\S+/gi,
  /(?:[$@/][\w.:-]+|[\w.]+(?:[-_/][\w.]+)+)/g,
  /[“「『"'][^”」』"'\n]{1,32}[”」』"']/g,
  /\b(?:(?:stop|shop)\s+that\s+shit|no\s+shit)\b/gi
];
const SWEAR_RE = /卧槽|我操|他妈的|傻逼|妈的|(?<![\p{L}\p{N}_/$\\-])(?:fuck|shit)(?![\p{L}\p{N}_/-])/giu;

export function matchSwears(text) {
  let clean = String(text ?? '');
  for (const re of SWEAR_STRIP) clean = clean.replace(re, ' ');
  return clean.match(SWEAR_RE) ?? [];
}

function stats(map,key) {
  if (!map.has(key)) map.set(key,{sessions:new Set(),days:new Set(),tokens:0});
  return map.get(key);
}

export function aggregate(scan,{year=2026,timezone=Intl.DateTimeFormat().resolvedOptions().timeZone,systemTimezone=Intl.DateTimeFormat().resolvedOptions().timeZone,now=new Date()}={}) {
  const local = localClock(timezone);
  const events = uniqueEvents(scan.events);
  const owners = new Map(), sessionProjects = new Map();
  const key = (agent,session)=>JSON.stringify([agent,session]);
  for (const e of events) {
    if (e.owner) owners.set(key(e.agent,e.session),key(e.agent,e.owner));
    if (e.project) sessionProjects.set(key(e.agent,e.session),e.project);
  }
  const months = Array.from({length:12},(_,i)=>({month:i+1,tokens:0,sessions:new Set(),camps:new Map(),models:new Map()}));
  const users = [], days = new Set(), sessions = new Set(), before = new Set();
  const asiaHours = Array(24).fill(0);
  const byAgent = new Map(), byModel = new Map(), projects = new Map(), claudeDays = new Map();
  const swearWords = new Map(), swearModels = new Map();
  const buckets = {read_explore:0,edit_write:0,bash_exec:0,web_search:0,subagent:0,other:0};
  let assistant_chars=0,user_chars=0,swear_count=0,polite_count=0,short=0,questions=0,english=0,night=0;
  let hits=0, cost=0, flagship=0, latest=null, latestScore=-1;
  let unpriced=0;
  // Attribute prompts to the next reply's model when the client omits the model on input.
  const nextModel = new Map();
  for (let i=events.length-1;i>=0;i--) {
    const e=events[i], k=key(e.agent,e.session);
    if (e.kind==='reply' || e.kind==='usage') nextModel.set(k,modelName(e.model));
    if (e.kind==='user') {
      if (!e.model) events[i]={...e,model:nextModel.get(k)};
      nextModel.delete(k);
    }
  }
  for (const e of events) {
    const time = local(e.at);
    const physical = key(e.agent,e.session);
    let owner = physical;
    const visited = new Set();
    while (owners.has(owner) && !visited.has(owner)) { visited.add(owner); owner=owners.get(owner); }
    const project = e.project ?? sessionProjects.get(owner);
    if (+time.date.slice(0,4)<year && project) before.add(project);
    if (+time.date.slice(0,4)!==year) continue;
    const month=months[time.month-1];
    days.add(time.date); sessions.add(owner); month.sessions.add(owner);
    const info = modelInfo(e.model);
    const groups = [stats(byAgent,e.agent)];
    if (e.model) groups.push(stats(byModel,info.family));
    if (project) groups.push(stats(projects,project));
    for (const g of groups) {g.sessions.add(owner); g.days.add(time.date);}
    if (e.kind==='usage') {
      const {total,output} = e.value;
      month.tokens += total;
      count(month.camps,e.agent==='claude-code' ? 'claude' : agentsSet.has(e.agent) ? e.agent : 'other',total);
      if (e.model) count(month.models,info.family,total);
      for (const g of groups) g.tokens+=total;
      cost+=((total-output)*info.input+output*info.output)/1e6;
      if (!info.input) unpriced+=total;
      if (info.flagship) flagship+=total;
      if (e.agent==='claude-code') count(claudeDays,JSON.stringify([time.date,e.model]),total);
    } else if (e.kind==='tool') buckets[toolBucket(e.value)]++;
    else if (e.kind==='limit') hits++;
    else if (e.kind==='reply') assistant_chars+=e.value;
    else if (e.kind==='user') {
      users.push({...time,value:e.value});
      asiaHours[(new Date(e.at).getUTCHours()+8)%24]++;
      const len=[...e.value].length;
      user_chars+=len;
      if (len<=20) short++;
      if (/[?？]|为什么|怎么|能否/.test(e.value)) questions++;
      if (/[a-z]/i.test(e.value) && (e.value.match(/[a-z]/gi)?.length ?? 0)>len/2) english++;
      if (/谢谢|感谢|辛苦|麻烦|请|\b(?:please|thanks?|thank you)\b/i.test(e.value)) polite_count++;
      const swears=matchSwears(e.value);
      swear_count+=swears.length;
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
  const dates=[...days].sort();
  let last=0,streak=0,longest=0,peakMonth=null;
  for (const date of dates) {
    const day=Date.parse(date)/86400000;
    streak=day===last+1 ? streak+1:1;
    if (streak>longest) {longest=streak;peakMonth=+date.slice(5,7);}
    last=day;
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
  const supported = field=>scan.adapters.some(a=>a[field]);
  const coverage={adapters:scan.adapters.map(({agent,status,files_discovered,files_parsed,files_failed})=>({agent,status,files_discovered,files_parsed,files_failed})),
    rate_limit_supported:supported('rate_limit_supported'),tool_usage_supported:supported('tool_usage_supported')};
  const n=users.length;
  const report={schema_version:1,collector_version:'1.0.0',year,generated_at:now.toISOString(),timezone,
    coverage_end:[year+'-12-31',local(now).date].sort()[0],coverage,
    agents:order(byAgent).map(([agent,s])=>({agent,sessions:s.sessions.size,observed_tokens:s.tokens})),
    first_session_date:dates[0] ?? null,active_days:days.size,longest_streak_days:longest,streak_peak_month:peakMonth,total_sessions:sessions.size,
    observed_tokens:observed,recovered_tokens:recovered,total_tokens:total,estimated_usd:+cost.toFixed(4),pricing_version:'indicative-v1',
    flagship_token_share:share(flagship,total),user_chars,assistant_chars,swear_count,swear_top_word:ranked(swearWords)[0]?.[0] ?? null,
    swear_top_model:ranked(swearModels)[0]?.[0] ?? null,polite_count,top_phrases:ranked(phrases).slice(0,5).map(([id,count])=>({id,count})),
    chat_style:{message_count:n,avg_chars:Math.round(user_chars/(n||1)),short_share:share(short,n),question_share:share(questions,n),english_share:share(english,n),polite_share:share(polite_count,n)},
    tool_usage:{supported:coverage.tool_usage_supported,total_calls:Object.values(buckets).reduce((a,b)=>a+b,0),buckets},
    heatmap_7x24,heatmap_cell_intents,heatmap_stories,top_model:top?.family ?? null,top_model_short:top?.family ?? null,
    top_model_share:top?.share ?? 0,top_model_sessions:top?.sessions ?? 0,top_model_days:top?.days ?? 0,min_model:min?.family ?? null,
    min_model_sessions:min?.sessions ?? 0,active_model_count:allModels.length,models,total_projects:projects.size,first_seen_projects:[...projects.keys()].filter(p=>!before.has(p)).length,
    top_project_name:project ? projLabel(project):null,
    top_project_share:share(projectStats?.tokens ?? 0,observed),top_project_sessions:projectStats?.sessions.size ?? 0,
    ...(topProjects.length ? {top_projects:topProjects} : {}),latest_build:latest,
    night_owl_share:share(night,n),rate_limit_hits:coverage.rate_limit_supported ? hits:null,
    months:months.map(m=>({month:m.month,tokens:m.tokens,sessions:m.sessions.size,top_camp:ranked(m.camps)[0]?.[0] ?? 'other',top_model:ranked(m.models)[0]?.[0] ?? null}))};
  report.builder_persona=persona(report,phrases);
  if (bubbles.length>=3) report.chat_style.bubbles=bubbles;
  if (n) {
    const code=report.builder_persona.primary_code;
    const intro=code[1]==='B' ? '你一开口就直奔正题，键盘上很少有多余的字。':'你习惯把来龙去脉铺在桌上，连下一步怎么验收都交代得明明白白。';
    report.chat_style.summary=intro+(polite_count>swear_count ? '催进度的时候还给我留一句客气话，我连想偷懒都得先掂量一下。':'我刚把这轮的活交上来，你的下一句已经在发送框里等着了。');
  }
  validateReport(report);
  const egg=timezoneEasterEgg({timezone,systemTimezone,heatmap_7x24,asiaHours,englishShare:english/(n||1)});
  return {report,style,diagnostics:{year,timezone,adapters:scan.adapters,unpriced_tokens:unpriced,...(egg ? {easter_eggs:[egg]} : {})}};
}
