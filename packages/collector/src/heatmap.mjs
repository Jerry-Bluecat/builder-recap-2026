import { safeSamples, reportSafeClause, intentIds } from './clean.mjs';

export function histogram() {
  return Array.from({length:7},()=>Array(24).fill(0));
}
export function clockScore(grid, total) {
  let sum = 0, late = 0, evening = 0;
  for (const row of grid ?? []) row.forEach((v, h) => { sum += v; if (h < 6) late += v; if (h >= 22) evening += v; });
  const n = Math.max(1, total ?? sum);
  return Math.min(1, Math.max(0, (2.6 * late + 0.9 * evening) / (0.75 * n)));
}
export function count(map, key, amount = 1) {
  map.set(key,(map.get(key) ?? 0) + amount);
}
export function ranked(map) {
  return [...map].sort(([ka,a],[kb,b])=>b-a || String(ka).localeCompare(String(kb),'en'));
}

const captions = {
  peak:'到了这个点，你的发送键就没歇过',
  deep_night:'床头灯还亮着，终端又陪你熬过一轮',
  weekend_burst:'日历说该放假，你跟终端商量再来一轮',
  workday_sprint:'这时候的发送键，比工位闹钟还准时'
};

function rankedSamples(pool) {
  const tone = /[!?！？]|[吗嘛啊呀呗啦哇哎哈吧呢]|咋回事|到底|怎么又|说人话|赶紧|别磨|就这么定|笑死|离谱|冲鸭|\b(?:why|seriously|finally|please)\b/i;
  return [...pool].sort(([a,n],[b,m])=>m-n || Number(tone.test(b))-Number(tone.test(a)) || a.localeCompare(b,'en'))
    .map(([text])=>text);
}

export function heatmap(users) {
  const grid = histogram();
  const cells = new Map();
  const phrases = new Map();
  const samples = new Map();
  for (const {value,day,hour,minute} of users) {
    grid[day][hour]++;
    const key = day+'-'+hour;
    if (!cells.has(key)) cells.set(key,{day,hour,count:0,night:0,intents:new Map(),samples:new Map(),nightSamples:new Map()});
    const cell = cells.get(key);
    cell.count++;
    const night = hour >= 1 && hour*60+minute < 330;
    if (night) cell.night++;
    for (const id of intentIds(value)) { count(phrases,id); count(cell.intents,id); }
    for (const sample of safeSamples(value)) {
      count(samples,sample);
      count(cell.samples,sample);
      if (night) count(cell.nightSamples,sample);
    }
  }
  const entries = [...cells.values()].sort((a,b)=>a.day-b.day || a.hour-b.hour);
  const heatmap_cell_intents = {};
  for (const c of entries) if (c.intents.size) heatmap_cell_intents[c.day+'-'+c.hour] = ranked(c.intents)[0][0];
  const heatmap_stories = [];
  const slot_samples = {};
  for (const [type,weight] of [
    ['peak',c=>c.count],['deep_night',c=>c.night],
    ['weekend_burst',c=>c.day >= 5 && c.count],
    ['workday_sprint',c=>((c.day === 0 && c.hour >= 9 && c.hour < 12) || (c.day === 4 && c.hour >= 16 && c.hour < 22)) && c.count]
  ]) {
    let best;
    for (const c of entries) if (weight(c) > (best ? weight(best) : 0)) best = c;
    if (!best) continue;
    const pool = type === 'deep_night' ? best.nightSamples : best.samples;
    const candidates = rankedSamples(pool);
    slot_samples[type] = candidates.slice(0,5);
    const quote = candidates.find(s=>[...s].length >= 6 && [...s].length <= 26 && reportSafeClause(s));
    heatmap_stories.push({slot_type:type,day:best.day,hour:best.hour,count:best.count,
      top_intent:heatmap_cell_intents[best.day+'-'+best.hour] ?? null,caption:captions[type],...(quote ? {quote} : {})});
  }
  const ordered = rankedSamples(samples);
  const bubbles = ordered.filter(reportSafeClause).slice(0,5);
  return {heatmap_7x24:grid,heatmap_cell_intents,heatmap_stories,phrases,bubbles,
    style:{recurring:ordered.filter(s=>samples.get(s)>1).slice(0,12),sampled:ordered.slice(0,60),slot_samples}};
}

// ICU supplies zone names and historical aliases; offsets alone also match South America.
function regionZones(regions) {
  return new Set(regions.split(' ').flatMap(region=>new Intl.Locale('und-'+region).timeZones));
}
const northAmerica = regionZones('US CA MX GL BM PM BZ CR SV GT HN NI PA AI AG AW BS BB BQ VG KY CU CW DM DO GD GP HT JM MQ MS PR BL KN LC MF VC SX TT TC VI');
const eastAsia = regionZones('CN HK MO TW JP KR KP MN');

function canonicalZone(tz) {
  if (!tz) return;
  try { return new Intl.DateTimeFormat('en',{timeZone:tz}).resolvedOptions().timeZone; }
  catch { return undefined; }
}

// A bare weekday/hour grid has lost its dates. Only that legacy input needs a reference offset.
function projectedHours(byHour,zone) {
  const ref = Date.UTC(2026,0,15,12);
  const parts = new Intl.DateTimeFormat('en',{timeZone:zone,hour:'numeric',minute:'numeric',hourCycle:'h23'}).formatToParts(ref);
  const local = Object.fromEntries(parts.map(p=>[p.type,Number(p.value)]));
  const shift = 20 - local.hour - local.minute/60;
  const asia = Array(24).fill(0);
  byHour.forEach((n,h)=>{ asia[Math.floor((h+shift+24)%24)]+=n; });
  return asia;
}

export function timezoneEasterEgg({timezone, systemTimezone, heatmap_7x24, asiaHours, englishShare = 0}) {
  const byHour = Array(24).fill(0);
  let total = 0;
  for (const row of heatmap_7x24 ?? []) row.forEach((v,h)=>{ byHour[h]+=v; total+=v; });
  if (englishShare >= 0.75) return null;
  const zone = canonicalZone(timezone);
  if (northAmerica.has(zone) && total >= 30) {
    const asia = asiaHours ?? projectedHours(byHour,zone);
    let localMidday = 0, localWork = 0, asiaDay = 0, asiaWork = 0, asiaSleep = 0;
    for (let h = 0; h < 24; h++) {
      if (h >= 10 && h <= 15) localMidday += byHour[h];
      if (h >= 9 && h <= 20) localWork += byHour[h];
      if (h >= 8 && h <= 21) asiaDay += asia[h];
      if (h >= 9 && h <= 20) asiaWork += asia[h];
      if (h >= 2 && h <= 6) asiaSleep += asia[h];
    }
    if (localMidday/total < 0.12 && asiaSleep/total < 0.08 && asiaDay/total >= 0.75 && (asiaWork-localWork)/total >= 0.25) {
      return {code:'pretend_na_cn',kind:'inverted_clock',message:'你这家伙，是假装到北美的老中对吧',
        reported_timezone:timezone,suggested_timezone:'Asia/Shanghai'};
    }
  }
  if (eastAsia.has(zone) && northAmerica.has(canonicalZone(systemTimezone)) && total >= 1) {
    return {code:'pretend_na_cn',kind:'tz_override',message:'你这家伙，是假装到北美的老中对吧',
      reported_timezone:timezone,system_timezone:systemTimezone};
  }
  return null;
}
