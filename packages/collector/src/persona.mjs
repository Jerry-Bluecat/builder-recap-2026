import catalog from '../../../data/builder-personas.json' with { type: 'json' };

const clamp = v => Math.min(1,Math.max(0,v));
function shares(values) {
  const sum = values.reduce((a,b)=>a+b,0);
  return values.map(v=>sum ? v/sum : 0);
}
export function persona(report, phrases = new Map(report.top_phrases.map(p=>[p.id,p.count]))) {
  const r = report;
  const style = r.chat_style;
  const n = Math.max(1,style.message_count);
  const sum = (...ids)=>ids.reduce((a,id)=>a+(phrases.get(id) ?? 0),0);
  let late = 0, evening = 0;
  for (const row of r.heatmap_7x24) row.forEach((v,h)=>{ if (h < 6) late += v; if (h >= 22) evening += v; });
  const clock = clamp((2.6*late + 0.9*evening)/(0.75*n));
  const prompting = clamp(0.6*clamp((style.avg_chars-12)/78)+0.4*(1-style.short_share));
  const roast = clamp((14*r.swear_count+2.2*sum('redo')+0.8*sum('go'))/n);
  const temper = clamp(0.5+(roast-clamp(3.5*style.polite_share))*0.65);
  let craft = shares([sum('plan','clean','locate','better','why'),sum('go','ship','ui','shot'),sum('bug','test','redo')]);
  if (r.tool_usage.supported) {
    const b = r.tool_usage.buckets;
    const tools = shares([b.read_explore+b.subagent,b.edit_write+b.web_search,b.bash_exec]);
    craft = craft.map((v,i)=>0.7*v+0.3*tools[i]);
    if (r.rate_limit_hits >= 5) craft[2] += 0.04;
  }
  craft = craft.some(Boolean) ? shares(craft) : [1/3,1/3,1/3];
  const code = (clock >= 0.5 ? 'N':'D') + (prompting >= 0.5 ? 'V':'B') + (temper >= 0.5 ? 'R':'P') + 'AFX'[craft.indexOf(Math.max(...craft))];
  const vector = [clock,prompting,temper,...craft];
  // Equal weight per conceptual axis; the three craft coordinates share one vote.
  const distance = p => Math.sqrt(p.prototype_vector.reduce((acc,v,i)=>acc+(v-vector[i])**2*(i<3 ? 1 : 1/3),0)/4);
  const primary = catalog.personas.find(p=>p.code===code);
  const secondary = catalog.personas.filter(p=>p!==primary).sort((a,b)=>distance(a)-distance(b) || a.code.localeCompare(b.code))[0];
  const badges = [
    ['token_burner',r.total_tokens >= 10_000_000_000],['flagship_loyalist',r.total_tokens>0 && r.flagship_token_share>=0.7],
    ['rate_limit_regular',r.rate_limit_hits>=10],['la_4am',r.night_owl_share>=0.12 && n>=20],
    ['iron_streak',r.longest_streak_days>=100],['multi_agent_juggler',r.agents.filter(a=>a.sessions>0).length>=3],
    ['monolith_devotee',r.top_project_share>=0.65 && r.total_projects>=2],['cyber_saint',r.polite_count>=80 && r.swear_count<=5],
    ['poetic_roaster',r.swear_count>=30],['bilingual_coder',n>=20 && style.english_share>=0.2 && style.english_share<=0.8]
  ].filter(([,active])=>active).map(([id])=>id);
  return {primary_code:code,secondary_code:secondary.code,confidence:+(0.68+0.31*(1-distance(primary))).toFixed(4),
    axis_scores:Object.fromEntries(['clock_night','prompting_verbose','temperament_roast','craft_a','craft_f','craft_x'].map((k,i)=>[k,+vector[i].toFixed(6)])),badges};
}
