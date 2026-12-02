import catalog from '../../../data/builder-personas.json' with { type: 'json' };
import { clockScore } from './heatmap.mjs';

const clamp = v => Math.min(1,Math.max(0,v));
function shares(values) {
  const sum = values.reduce((a,b)=>a+b,0);
  return values.map(v=>sum ? v/sum : 0);
}

function pickPlaystyle(r, signals = {}) {
  if (r.chat_style.sample_sufficient === false || r.chat_style.message_count < 15) return null;
  const auto = r.automation;
  if (auto && r.total_sessions > 0 && auto.auto_only_sessions >= 20 && auto.auto_only_sessions / r.total_sessions >= 0.35) return 'auto_foreman';
  if (auto && (auto.guard_rules ?? 0) >= 20 && auto.messages > 0 && (auto.guard_rules ?? 0) / auto.messages >= 0.25) return 'gate_warden';
  const longOver800 = signals.longInputsOver800 ?? 0;
  const medianChars = r.chat_style.median_chars ?? r.chat_style.avg_chars;
  if (longOver800 >= 15 && r.chat_style.avg_chars / Math.max(medianChars, 1) >= 4) return 'context_feeder';
  const humanTools = signals.humanTools ?? (r.tool_usage.supported ? r.tool_usage.buckets : null);
  if (humanTools) {
    const sub = humanTools.subagent ?? 0;
    const totalTools = Object.values(humanTools).reduce((a,b)=>a+b,0);
    if (sub >= 50 || (sub >= 20 && totalTools > 0 && sub / totalTools >= 0.08)) return 'swarm_conductor';
  }
  const sessionCount = signals.humanSessionCount ?? 0;
  const medianTurns = signals.medianHumanTurns ?? 0;
  const pctLe3 = signals.pctHumanSessionsLe3 ?? 0;
  if (sessionCount >= 15 && medianTurns >= 20) return 'deep_diver';
  if (sessionCount >= 30 && medianTurns <= 3 && pctLe3 >= 0.6) return 'quick_draw';
  return null;
}

export function persona(report, phrases = new Map(report.top_phrases.map(p=>[p.id,p.count])), signals = {}) {
  const r = report;
  const style = r.chat_style;
  const n = Math.max(1,style.message_count);
  const sum = (...ids)=>ids.reduce((a,id)=>a+(phrases.get(id) ?? 0),0);
  const weakAxes = [];
  const clock = clockScore(r.heatmap_7x24, n);
  const lenBasis = style.median_chars ?? style.avg_chars;
  const prompting = clamp(0.6*clamp((lenBasis-12)/78)+0.4*(1-style.short_share));

  const sumR = signals.temperament ? signals.temperament.sumR : (r.swear_count + 0.5*sum('redo'));
  const sumP = signals.temperament ? signals.temperament.sumP : Math.round((style.polite_share ?? 0)*n);
  const temper = clamp(0.5 + 0.5*(sumR - sumP)/(sumR + sumP + 4));
  if (sumR + sumP < 6 || Math.abs(temper - 0.5) < 0.04) weakAxes.push('temperament');

  const intentRaw = signals.craftIntent ?? [sum('plan','clean','locate','better','why'),sum('ship','ui','shot'),sum('bug','test','redo')];
  const intentSum = intentRaw[0] + intentRaw[1] + intentRaw[2];
  let craft;
  if (intentSum > 0) {
    let combined = [...intentRaw];
    const tBuckets = signals.humanTools ?? r.tool_usage.buckets;
    const tRaw = [(tBuckets?.read_explore ?? 0)+(tBuckets?.subagent ?? 0),(tBuckets?.edit_write ?? 0)+(tBuckets?.web_search ?? 0),0];
    const tSum = tRaw[0] + tRaw[1];
    if (r.tool_usage.supported && tSum > 0) {
      const maxI = Math.max(...intentRaw);
      const leaders = [0,1,2].filter(i=>intentRaw[i] === maxI);
      if (leaders.length === 1) {
        const second = Math.max(...intentRaw.filter((_,i)=>i !== leaders[0]));
        const w = Math.min(0.2*intentSum, 3, (maxI - second)*0.85);
        combined = combined.map((v,i)=>v + w*(tRaw[i]/tSum));
      } else {
        const w = Math.min(0.2*intentSum, 3);
        combined = combined.map((v,i)=>leaders.includes(i) ? v + w*(tRaw[i]/tSum) : v);
      }
    }
    craft = shares(combined);
  } else {
    weakAxes.push('craft');
    craft = [1/3,1/3,1/3];
  }

  const code = (clock >= 0.5 ? 'N':'D') + (prompting >= 0.5 ? 'V':'B') + (temper > 0.5 ? 'R':'P') + 'AFX'[craft.indexOf(Math.max(...craft))];
  const vector = [clock,prompting,temper,...craft];
  // Equal weight per conceptual axis; the three craft coordinates share one vote.
  const distance = p => Math.sqrt(p.prototype_vector.reduce((acc,v,i)=>acc+(v-vector[i])**2*(i<3 ? 1 : 1/3),0)/4);
  const primary = catalog.personas.find(p=>p.code===code);
  const secondaryCode = pickSecondaryCode(code, clock, prompting, temper, craft, weakAxes);
  const badges = [
    ['token_burner',r.total_tokens >= 10_000_000_000],['flagship_loyalist',r.total_tokens>0 && r.flagship_token_share>=0.7],
    ['rate_limit_regular',r.rate_limit_hits>=10],['la_4am',r.night_owl_share>=0.12 && style.message_count>=20],
    ['iron_streak',r.longest_streak_days>=100],['multi_agent_juggler',r.agents.filter(a=>a.sessions>0).length>=3],
    ['monolith_devotee',r.top_project_share>=0.65 && r.total_projects>=2],['cyber_saint',r.polite_count>=80 && r.swear_count<=5 && temper<0.5],
    ['poetic_roaster',r.swear_count>=30],['bilingual_coder',style.message_count>=20 && style.english_share>=0.2 && style.english_share<=0.8]
  ].filter(([,active])=>active).map(([id])=>id);
  const playstyle = pickPlaystyle(r, signals);
  return {primary_code:code,secondary_code:secondaryCode,confidence:+(0.68+0.31*(1-distance(primary))).toFixed(4),
    axis_scores:Object.fromEntries(['clock_night','prompting_verbose','temperament_roast','craft_a','craft_f','craft_x'].map((k,i)=>[k,+vector[i].toFixed(6)])),
    badges,playstyle,...(weakAxes.length ? {weak_axes:weakAxes} : {})};
}

function pickSecondaryCode(code, clock, prompting, temper, craft, weakAxes) {
  const craftOrder = [0, 1, 2].sort((a, b) => craft[b] - craft[a] || a - b);
  const craftRunnerUp = craftOrder[1];
  const candidates = [
    { axis: 'clock', margin: Math.abs(2 * clock - 1), next: (code[0] === 'N' ? 'D' : 'N') + code.slice(1) },
    { axis: 'prompting', margin: Math.abs(2 * prompting - 1), next: code[0] + (code[1] === 'V' ? 'B' : 'V') + code.slice(2) },
    { axis: 'temperament', margin: Math.abs(2 * temper - 1), next: code.slice(0, 2) + (code[2] === 'R' ? 'P' : 'R') + code[3] },
    { axis: 'craft', margin: craft[craftOrder[0]] - craft[craftRunnerUp], next: code.slice(0, 3) + 'AFX'[craftRunnerUp] }
  ];
  const weak = new Set(weakAxes);
  const nonWeak = candidates.filter(c => !weak.has(c.axis));
  const pool = nonWeak.length ? nonWeak : candidates;
  let best = pool[0];
  for (let i = 1; i < pool.length; i++) {
    if (pool[i].margin < best.margin) best = pool[i];
  }
  return best.next;
}
