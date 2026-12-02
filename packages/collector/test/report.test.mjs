import test from 'node:test';
import assert from 'node:assert/strict';
import { heatmap, histogram, timezoneEasterEgg } from '../src/heatmap.mjs';
import { modelInfo, modelCamp } from '../src/pricing.mjs';
import { persona } from '../src/persona.mjs';
import { safeSamples, toolBucket, temperamentVote, craftVote } from '../src/clean.mjs';
import { aggregate, matchSwears, matchOperateFalseSwears, matchPolite } from '../src/aggregate.mjs';
import { validateReport } from '../src/validate.mjs';
import sample from '../../../fixtures/sample-report.json' with {type:'json'};
import catalog from '../../../data/builder-personas.json' with {type:'json'};

test('四个锚点的热图、意图、真实槽内采样与 05:30 边界',()=>{
  const turns=[];
  const texts=['先跑一遍回归测试','还是报错，麻烦看看','请再跑一次测试','先定位一下报错','谢谢，先跑测试','测试过了吗'];
  for (const [day,hour,minute,n] of [[2,21,1,12],[5,15,2,8],[4,18,3,7],[1,5,29,5],[1,5,30,2],[6,0,1,2]]) {
    for (let i=0;i<n;i++) turns.push({day,hour,minute,value:minute===30?'这个界面可以上线了':texts[i%texts.length]});
  }
  const result=heatmap(turns);
  assert.equal(result.heatmap_7x24.length,7);assert.ok(result.heatmap_7x24.every(row=>row.length===24));
  assert.equal(result.heatmap_7x24.flat().reduce((a,b)=>a+b,0),turns.length);
  assert.deepEqual(result.heatmap_stories.map(s=>[s.slot_type,s.day,s.hour,s.count]),[
    ['peak',2,21,12],['deep_night',1,5,7],['weekend_burst',5,15,8],['workday_sprint',4,18,7]]);
  assert.equal(result.heatmap_cell_intents['2-21'],'test');
  for (const s of result.heatmap_stories) {
    const quotes=result.style.slot_samples[s.slot_type];
    assert.ok(quotes.length>=3 && quotes.length<=5);assert.ok(quotes.includes(s.quote));
  }
  assert.ok(!result.style.slot_samples.deep_night.includes('这个界面可以上线了'));
  assert.ok(!heatmap([{day:0,hour:5,minute:30,value:'含私密内容'}]).heatmap_stories.some(s=>s.slot_type==='deep_night'));
  const sparse=heatmap([{day:4,hour:18,minute:0,value:'联系王小明与客户协商交易价'}]);
  assert.deepEqual(sparse.style.sampled,[]);assert.ok(sparse.heatmap_stories.every(s=>!('quote' in s)));
});

test('样本只保留真实的可识别短句，过滤路径、客户、人名、网址与数字',()=>{
  const message='先跑一遍测试。王小明给海风公司的报价是 1700。访问 https://private.invalid 。邮箱 x@y.io。sk-demo-secret。/path/secret。再跑一次测试';
  assert.deepEqual(safeSamples(message),['先跑一遍测试','再跑一次测试']);
  assert.deepEqual(['read_file','apply_patch','functions.exec_command','web_search','spawn_agent','misc'].map(toolBucket),
    ['read_explore','edit_write','bash_exec','web_search','subagent','other']);
});
test('24 型可由其四轴稳定命中，副人格独立，置信度与距离落在规定区间',()=>{
  const codes=new Set();
  for (const p of catalog.personas) {
    const craftSum=p.prototype_vector.slice(3).reduce((a,b)=>a+b,0);
    assert.ok(Math.abs(craftSum-1)<1e-6,`${p.code} craft vector sum=${craftSum}`);
    const [clock,prompt,temper,craft]=p.code;
    const r=structuredClone(sample);
    r.heatmap_7x24=histogram();r.heatmap_7x24[0][clock==='N'?2:12]=100;
    r.chat_style={message_count:100,avg_chars:prompt==='B'?10:110,short_share:prompt==='B'?1:0,polite_share:temper==='P'?0.5:0};
    r.swear_count=temper==='P'?0:25;r.tool_usage.supported=false;
    const phrases=new Map([[{A:'plan',F:'ship',X:'bug'}[craft],55]]);
    const actual=persona(r,phrases);
    assert.equal(actual.primary_code,p.code);assert.notEqual(actual.secondary_code,p.code);assert.ok(catalog.personas.some(x=>x.code===actual.secondary_code));
    assert.ok(actual.confidence>=.68 && actual.confidence<=.99);
    assert.deepEqual(actual,persona(r,phrases));codes.add(actual.primary_code);
  }
  assert.equal(codes.size,24);
});
test('副人格按四轴最小边界边距翻转：近边界翻对应轴、跳过弱轴、精确平局确定且不改主型与置信度',()=>{
  const mk = ({clockNight, medianChars, shortShare, sumR, sumP, craftIntent}) => {
    const r = structuredClone(sample);
    r.tool_usage.supported = false;
    r.heatmap_7x24 = histogram();
    // clockScore = (2.6 * late) / (0.75 * 2600) = late / 750, exact for 2-decimal clockNight multiples like 0.40
    const total = 2600;
    const late = Math.round(clockNight * 750);
    r.heatmap_7x24[0][2] = late;
    r.heatmap_7x24[0][12] = total - late;
    r.chat_style = { message_count: total, avg_chars: medianChars, median_chars: medianChars, short_share: shortShare, polite_share: sumP / total };
    r.swear_count = Math.floor(sumR);
    return persona(r, new Map(), { temperament: { sumR, sumP }, craftIntent });
  };

  // 近作息边界（clock≈0.46，margin≈0.08 < craft margin 0.106）：DBRA 应翻 NBRA，而非锁死 DBRF
  const nearClock = mk({ clockNight: 0.46, medianChars: 33, shortShare: 0.336, sumR: 65, sumP: 32, craftIntent: [424, 318, 258] });
  assert.equal(nearClock.primary_code, 'DBRA');
  assert.equal(nearClock.secondary_code, 'NBRA');

  // 近话量边界（prompting≈0.45，margin≈0.10 < craft margin 0.11）：DBRF 应翻 DVRF，而非锁死 DBRA
  const nearPrompt = mk({ clockNight: 0.13, medianChars: 38, shortShare: 0.375, sumR: 80, sumP: 14, craftIntent: [330, 440, 230] });
  assert.equal(nearPrompt.primary_code, 'DBRF');
  assert.equal(nearPrompt.secondary_code, 'DVRF');

  // 弱轴跳过：无战法意图（craft=[1/3,1/3,1/3] 标为 weak_axes）不应误把副型翻成战法
  const weakCraft = mk({ clockNight: 0.40, medianChars: 20, shortShare: 0.9, sumR: 40, sumP: 0, craftIntent: [0, 0, 0] });
  assert.ok(weakCraft.weak_axes?.includes('craft'));
  assert.equal(weakCraft.primary_code, 'DBRA');
  assert.equal(weakCraft.secondary_code, 'NBRA');

  // 弱情绪轴跳过：sumR+sumP < 6（temper 接近 0.5 标弱）不应翻情绪轴，应改翻其余最小边距轴
  const weakTemper = mk({ clockNight: 0.10, medianChars: 20, shortShare: 0.9, sumR: 2, sumP: 1, craftIntent: [52, 48, 0] });
  assert.ok(weakTemper.weak_axes?.includes('temperament'));
  assert.equal(weakTemper.primary_code, 'DBRA');
  assert.equal(weakTemper.secondary_code, 'DBRF');

  // 精确平局（clock === 0.40 与 prompting === 0.40，margin 均为 0.20）：按固定轴序 clock > prompting > temperament > craft
  const exactTie = mk({ clockNight: 0.40, medianChars: 43.2, shortShare: 0.6, sumR: 40, sumP: 0, craftIntent: [80, 10, 10] });
  assert.equal(exactTie.axis_scores.clock_night, 0.4);
  assert.equal(exactTie.axis_scores.prompting_verbose, 0.4);
  assert.equal(exactTie.primary_code, 'DBRA');
  assert.equal(exactTie.secondary_code, 'NBRA');

  // 严格不等但差值小于 1e-12：不得按平局处理（craft margin < clock margin -> 必须翻 craft，而非按轴序翻 clock）
  {
    const r = structuredClone(sample);
    r.tool_usage.supported = false;
    r.heatmap_7x24 = histogram();
    // clock = (2.6 * 300) / (0.75 * 2600) = 0.4000000000000000222... -> margin = 0.2
    // craft = [5999999999999, 4000000000001, 0] -> margin = 0.1999999999998 < 0.2 (diff = 2e-13 < 1e-12)
    r.heatmap_7x24[0][2] = 300;
    r.heatmap_7x24[0][12] = 2300;
    r.chat_style = { message_count: 2600, avg_chars: 12, median_chars: 12, short_share: 1.0, polite_share: 0 };
    r.swear_count = 50;
    const strictNear = persona(r, new Map(), { temperament: { sumR: 50, sumP: 0 }, craftIntent: [5999999999999, 4000000000001, 0] });
    assert.equal(strictNear.primary_code, 'DBRA');
    assert.equal(strictNear.secondary_code, 'DBRF');
  }

  // craft 三方平局且为最小非弱边距：沿用 A > F > X（主 A，副 F）
  const craft3Tie = mk({ clockNight: 0.0, medianChars: 12, shortShare: 1.0, sumR: 50, sumP: 0, craftIntent: [10, 10, 10] });
  assert.equal(craft3Tie.primary_code, 'DBRA');
  assert.equal(craft3Tie.secondary_code, 'DBRF');

  // 确认主型、置信度、轴分与徽章相对原型距离公式完全不变
  const primaryProto = catalog.personas.find(p => p.code === nearClock.primary_code);
  const v = [nearClock.axis_scores.clock_night, nearClock.axis_scores.prompting_verbose, nearClock.axis_scores.temperament_roast,
    nearClock.axis_scores.craft_a, nearClock.axis_scores.craft_f, nearClock.axis_scores.craft_x];
  const d = Math.sqrt(primaryProto.prototype_vector.reduce((acc, pv, i) => acc + (pv - v[i]) ** 2 * (i < 3 ? 1 : 1 / 3), 0) / 4);
  assert.equal(nearClock.confidence, +(0.68 + 0.31 * (1 - d)).toFixed(4));
});
test('craft 去 Bash/429 偏置、受限语义工具辅助不翻转显式胜者、零意图保持中性与平局顺序',()=>{
  const r=structuredClone(sample);
  r.tool_usage.supported=true;
  r.tool_usage.buckets={read_explore:0,edit_write:0,bash_exec:200,subagent:0,web_search:0,other:50};
  r.rate_limit_hits=4;
  const r1=persona(r,new Map([['plan',10]]),{craftIntent:[10,0,0]});
  r.rate_limit_hits=50;
  const r2=persona(r,new Map([['plan',10]]),{craftIntent:[10,0,0]});
  assert.deepEqual(r1.axis_scores,r2.axis_scores);
  assert.equal(r2.axis_scores.craft_a,1);assert.equal(r2.axis_scores.craft_x,0);
  // 显式胜者 A 领先 F 4 票，即便工具全为 edit_write 也不得翻转主型
  r.tool_usage.buckets={read_explore:0,edit_write:500,bash_exec:0,subagent:0,web_search:0,other:0};
  const noFlip=persona(r,new Map(),{craftIntent:[10,6,4],humanTools:r.tool_usage.buckets});
  assert.equal(noFlip.primary_code[3],'A');
  // 前两名打平（A=5, X=5）而 F=4 排第三时，edit_write 不得把第三名 F 推上第一
  const noPromote3rd=persona(r,new Map(),{craftIntent:[5,4,5],humanTools:r.tool_usage.buckets});
  assert.equal(noPromote3rd.primary_code[3],'A');
  // 意图打平时语义工具可温和破平
  const tieBreak=persona(r,new Map(),{craftIntent:[5,5,0],humanTools:r.tool_usage.buckets});
  assert.equal(tieBreak.primary_code[3],'F');
  // 无意图时保留中性向量并标记弱轴
  const empty=persona(r,new Map(),{craftIntent:[0,0,0],humanTools:r.tool_usage.buckets});
  assert.ok(Math.abs(empty.axis_scores.craft_a-1/3)<1e-4 && empty.weak_axes.includes('craft'));
  // 无工具时确定性平局顺序 A > F > X
  r.tool_usage.supported=false;
  assert.equal(persona(r,new Map([['test',1],['ship',1],['why',1]])).primary_code[3],'A');
  assert.equal(persona(r,new Map([['test',1],['ship',1]])).primary_code[3],'F');
});
test('十枚徽章的触发阈值、完整展示顺序与 cyber_saint 零精分校验',()=>{
  const r={...structuredClone(sample),total_tokens:10_000_000_000,flagship_token_share:.7,rate_limit_hits:10,night_owl_share:.12,
    longest_streak_days:100,top_project_share:.65,total_projects:2,polite_count:80,swear_count:5};
  r.chat_style={...r.chat_style,message_count:100,english_share:.2,polite_share:.8};
  // P 档（T < 0.5）：解锁 cyber_saint
  const pRes=persona(r,new Map(),{temperament:{sumR:5,sumP:80}});
  assert.equal(pRes.primary_code[2],'P');
  assert.deepEqual(pRes.badges,['token_burner','flagship_loyalist','rate_limit_regular','la_4am','iron_streak','multi_agent_juggler','monolith_devotee','cyber_saint','bilingual_coder']);
  // 平局（T === 0.5 -> P）与 R 档（T > 0.5 -> R）：均不发 cyber_saint
  const tieRes=persona(r,new Map(),{temperament:{sumR:80,sumP:80}});
  assert.equal(tieRes.primary_code[2],'P');
  assert.equal(tieRes.axis_scores.temperament_roast,0.5);
  assert.ok(!tieRes.badges.includes('cyber_saint'));
  const rRes=persona(r,new Map(),{temperament:{sumR:85,sumP:80}});
  assert.equal(rRes.primary_code[2],'R');
  assert.ok(!rRes.badges.includes('cyber_saint'));
  // 边界未达标归零
  Object.assign(r,{total_tokens:9_999_999_999,rate_limit_hits:null,night_owl_share:0,longest_streak_days:99,agents:[],total_projects:1,swear_count:30,flagship_token_share:.69});
  assert.deepEqual(persona(r,new Map(),{temperament:{sumR:30,sumP:0}}).badges,['poetic_roaster','bilingual_coder']);
  r.swear_count=29;r.chat_style.english_share=.81;assert.deepEqual(persona(r,new Map(),{temperament:{sumR:29,sumP:0}}).badges,[]);
});
test('严格 Schema（嵌套类型、未知键、日历时间、Unicode 长度、正则、枚举）及账面独立校验',()=>{
  validateReport(sample);
  const invalid=[
    r=>r.extra=1,r=>delete r.active_days,r=>r.months[0].extra=1,r=>r.total_tokens++,r=>{r.observed_tokens++;r.total_tokens++;},
    r=>r.months[0].month=2,r=>r.heatmap_7x24.pop(),r=>r.heatmap_7x24[0][0]=-.5,r=>r.heatmap_cell_intents['6-24']='bug',
    r=>r.heatmap_cell_intents['0-0']='unknown',r=>r.builder_persona.primary_code='DBRD',r=>r.builder_persona.axis_scores.clock_night=1.01,
    r=>r.chat_style.bubbles=['🟡'],r=>r.generated_at='2026-02-30T00:00:00Z',r=>r.generated_at='2026-01-01',
    r=>r.coverage.adapters[0].files_parsed='2',r=>r.tool_usage.total_calls++,r=>r.rate_limit_hits=null,
    r=>r.heatmap_stories[0].slot_type='friday_or_monday',r=>r.top_project_name='好'.repeat(41),
    r=>Object.assign(r,JSON.parse('{"constructor":1}')),r=>Object.defineProperty(r.chat_style,'__proto__',{enumerable:true,value:{}}),
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:0,tokens:r.observed_tokens+1,session_share:0,token_share:0,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5};},
    r=>{r.automation={human_only_sessions:300,auto_only_sessions:10,mixed_sessions:0,threads:10,messages:10,tokens:100,session_share:0,token_share:0,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5};},
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:2,tokens:0,session_share:0,token_share:0,night_messages:3,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5};},
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:2,tokens:0,session_share:0,token_share:0,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5,guard_rules:3};},
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:0,tokens:0,session_share:0,token_share:0,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:r.active_days+1,human_longest_streak_days:5};},
    r=>{r.builder_persona.playstyle='unknown_style';},
    r=>{r.model_insights={stack_pattern:'dual_review',camps:[{camp:'claude',tokens:r.observed_tokens+1,token_share:1,auto_token_share:0,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:0}]};},
    r=>{r.model_insights={stack_pattern:'dual_review',camps:[
      {camp:'claude',tokens:10,token_share:0.5,auto_token_share:0,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:0},
      {camp:'claude',tokens:10,token_share:0.5,auto_token_share:0,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:0}
    ]};},
    r=>{r.model_insights={stack_pattern:null,camps:[{camp:'claude',tokens:0,token_share:1,auto_token_share:0,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:1}]};},
    r=>{r.model_insights={stack_pattern:null,camps:[
      {camp:'claude',tokens:0,token_share:0,auto_token_share:0,sessions:1,human_messages:r.chat_style.message_count,top_craft:null,swear_count:0,polite_count:0},
      {camp:'codex',tokens:0,token_share:0,auto_token_share:0,sessions:1,human_messages:1,top_craft:null,swear_count:0,polite_count:0}
    ]};},
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:0,tokens:0,session_share:0,token_share:1,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5};},
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:0,tokens:0,session_share:0,token_share:0,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5};
      r.model_insights={stack_pattern:null,camps:[{camp:'claude',tokens:100,token_share:+(100/r.observed_tokens).toFixed(6),auto_token_share:1,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:0}]};},
    r=>{r.automation={human_only_sessions:359,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:0,tokens:50,session_share:0,token_share:+(50/r.observed_tokens).toFixed(6),night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:10,human_longest_streak_days:5};
      r.model_insights={stack_pattern:null,camps:[
        {camp:'claude',tokens:100,token_share:+(100/r.observed_tokens).toFixed(6),auto_token_share:0.5,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:0},
        {camp:'codex',tokens:100,token_share:+(100/r.observed_tokens).toFixed(6),auto_token_share:0.5,sessions:1,human_messages:0,top_craft:null,swear_count:0,polite_count:0}
      ]};}
  ];
  for (const mutate of invalid) {const r=structuredClone(sample);mutate(r);assert.throws(()=>validateReport(r),undefined,String(mutate));}
  const r=structuredClone(sample);r.top_project_name='🟡'.repeat(40);validateReport(r);
  // 六位小数舍入不误拒合法大额自动化报告（10,000,000 中 1,000,006 后台 -> 0.100001）
  const roundOk=aggregate({events:[
    {kind:'usage',id:'u1',at:Date.UTC(2026,5,1,12),value:{total:8_999_994,output:100},session:'sh',agent:'codex',model:'gpt-6.2-astra',sourceConfidence:3},
    {kind:'usage',id:'u2',at:Date.UTC(2026,5,1,13),value:{total:1_000_006,output:100},session:'sa',agent:'codex',model:'gpt-6.2-astra',automated:true,sourceConfidence:3}
  ],cache:[],adapters:[]},{year:2026,timezone:'UTC'}).report;
  validateReport(roundOk);
});
test('北美时区老中彩蛋：命中倒挂热力图与时区覆盖，排除真北美作息与纯英文用户',()=>{
  const cnInLa=histogram();
  for (const h of [18,19,20,21,22,23,0,1,2,3]) cnInLa[0][h]=20;
  const hit1=timezoneEasterEgg({timezone:'America/Los_Angeles',systemTimezone:'America/Los_Angeles',heatmap_7x24:cnInLa,englishShare:0.35});
  assert.equal(hit1?.kind,'inverted_clock');
  assert.equal(hit1?.message,'你这家伙，是假装到北美的老中对吧');
  assert.equal(timezoneEasterEgg({timezone:'America/Los_Angeles',systemTimezone:'America/Los_Angeles',heatmap_7x24:cnInLa,englishShare:0.9}),null);
  const realLa=histogram();
  for (const h of [9,10,11,12,13,14,15,16,17]) realLa[0][h]=20;
  assert.equal(timezoneEasterEgg({timezone:'America/Los_Angeles',systemTimezone:'America/Los_Angeles',heatmap_7x24:realLa,englishShare:0.35}),null);
  const hit2=timezoneEasterEgg({timezone:'Asia/Shanghai',systemTimezone:'America/Los_Angeles',heatmap_7x24:realLa,englishShare:0.35});
  assert.equal(hit2?.kind,'tz_override');
  assert.equal(hit2?.message,'你这家伙，是假装到北美的老中对吧');
  assert.equal(timezoneEasterEgg({timezone:'Asia/Shanghai',systemTimezone:'Asia/Shanghai',heatmap_7x24:realLa,englishShare:0.35}),null);
});

test('indicative-v1 识别细化模型版本与计价档位',()=>{
  for (const [family,input,output,flagship,names] of [
    ['Claude Opus 5.5',15,75,true,['claude-opus-5-5[1m]','claude-opus-5-5-high','claude-opus-5-5']],
    ['Claude Opus 4.6',15,75,true,['claude-opus-4-6']],
    ['GPT-6 Sol',2.5,15,true,['gpt-6-sol']],
    ['GPT-6.1 Sol',2.5,15,true,['gpt-6.1-sol']],
    ['GPT-6.2 Sol',2.5,15,true,['gpt-6.2-sol']],
    ['GPT-6 Astra',2.5,15,true,['gpt-6-astra']],
    ['GPT-6.2 Astra',2.5,15,true,['gpt-6.2-astra']],
    ['Gemini 4 Neon',1.25,10,true,['gemini-4-neon-high','gemini-4-neon-xhigh','gemini-4-neon-low']],
    ['Gemini 4 Hydrogen',1.25,10,true,['gemini-4-hydrogen-tiered-high','gemini-4-hydrogen-xhigh']],
    ['Gemini 4 Carbon',1.25,10,true,['gemini-4-carbon-high']],
    ['Gemini 4 Prototype',1.25,10,true,['gemini-4-prototype']],
    ['Gemini Pro Neon',1.25,10,true,['gemini-pro-orchestrator-neon']],
    ['Gemini 4 Pro',1.25,10,true,['gemini-4-pro']],
    ['Gemini Flash',0.3,2.5,false,['gemini-flash-worker-agy']],
    ['Gemini 4 Flash',0.3,2.5,false,['gemini-4-flash']],
    ['Gemini 3.5 Flash',0.3,2.5,false,['gemini-3.5-flash-lite']],
    ['GPT-4o Mini',0.4,1.6,false,['gpt-4o-mini']],
    ['GPT-4.1 Nano',0.4,1.6,false,['gpt-4.1-nano']],
    ['o3 Mini',0.4,1.6,false,['o3-mini']],
    ['Codex Mini',0.4,1.6,false,['codex-mini-latest']],
    ['Codex Auto Review',1.25,10,true,['codex-auto-review']],
    ['其他模型',0,0,false,['gemini','gemini-unknown-mini','gpt-60','gemini-40']],
    ['GPT-5.6 Sol',1.25,10,true,['gpt-5.6-sol']],
    ['GPT-5.5',1.25,10,true,['gpt-5.5']],
    ['GPT-5.4',1.25,10,true,['gpt-5.4']],
    ['DeepSeek Flash',0.28,0.42,false,['deepseek-flash']],
    ['DeepSeek V4 Pro',0.28,0.42,false,['deepseek/deepseek-v4-pro']]
  ]) for (const name of names) assert.deepEqual(modelInfo(name),{family,input,output,flagship},name);
});

test('本机短句保留语气、按码点取长，拒绝敏感上下文与拆分后片段',()=>{
  const limit='走'.repeat(29)+'🚀';
  assert.deepEqual(safeSamples('走起🚀。'+limit+'。'+limit+'冲。好。总算能喘口气了！怎么又卡这里了？'),
    ['走起🚀',limit,'总算能喘口气了！','怎么又卡这里了？']);
  for (const unsafe of [
    '~/some/path','打开 C:\\private','拿 a@demo.io 试试','看看内网.example.com','www.demo.dev?key=别泄露',
    '域名 demo.cn','ｓｋ－abcdef','ghp_secretdemo','Bearer 短口令','Aa0bBcCdDeEfFgGh',
    '单号１２３４','周会 11-30','(415) 555 0199','预算 30 美元','收我三百元','价格 €12',
    '联系王小明','张小明','给海风公司报价','找一下老王','请赵宁确认','问 Alice 看过吗','ask Bob please',
    '<memo>\n不应该留下\n</memo>','```json\n假装自然语言\n```','{\n"note": "不能收录"\n}',
    '联系客户，顺便问问！真的可以吗？','内部项目叫春风','密码：\n星空依旧很美','{"note":\n"不能收录"\n}'
  ]) assert.deepEqual(safeSamples(unsafe),[],unsafe);
});

test('按不同发言中的频次和语气排序，本机与报告的选句各自满足上限',()=>{
  const local='怎么又卡这里了？', neutral='已经整理完毕';
  const texts=[local+'。'+local,neutral,neutral,local];
  for (let i=0;i<66;i++) {
    const text='再瞅瞅'+String.fromCodePoint(0x4e00+i);
    texts.push(text);
    if (i<14) texts.push(text);
  }
  texts.push('先跑一遍测试','帮我看看界面','再跑一次测试','继续跑测试','先定位一下报错','看看代码逻辑');
  const {style,bubbles,heatmap_stories}=heatmap(texts.map(value=>({day:5,hour:2,minute:30,value})));
  assert.equal(style.recurring.length,12);
  assert.equal(style.sampled.length,60);
  assert.equal(style.sampled[0],local);
  assert.equal(style.recurring[0],local);
  assert.equal(style.slot_samples.peak.length,5);
  assert.equal(style.slot_samples.peak[0],local);
  assert.equal(bubbles.length,5);
  assert.ok(bubbles.every(s=>s!==local && [...s].length>=2 && [...s].length<=48));
  assert.ok(heatmap_stories.every(s=>s.quote!==local));
  assert.deepEqual(heatmap([{day:2,hour:2,minute:2,value:local+'。'+local}]).style.recurring,[]);
});

test('彩蛋地理边界、IANA 别名、空样本及四个作息阈值',()=>{
  function egg(hours,timezone='US/Pacific',systemTimezone='Canada/Newfoundland',englishShare=0) {
    const grid=histogram();
    for (const [h,n] of Object.entries(hours)) grid[1][h]=n;
    return timezoneEasterEgg({timezone,systemTimezone,heatmap_7x24:grid,englishShare})?.kind ?? null;
  }
  assert.equal(egg({1:29}),null);
  assert.equal(egg({1:30}),'inverted_clock');
  assert.equal(egg({1:30},'US/Pacific','UTC',0.75),null);
  for (const [hour,pass,fail] of [[15,11,12],[10,7,8],[6,25,26],[18,75,76]]) {
    assert.equal(egg({1:100-pass,[hour]:pass}),'inverted_clock');
    assert.equal(egg({1:100-fail,[hour]:fail}),null);
  }
  assert.equal(egg({1:30},'America/Lima'),null);
  assert.equal(egg({1:30},'Invalid/Zone'),null);
  assert.equal(egg({1:1},'Asia/Taipei'),'tz_override');
  assert.equal(egg({},'Asia/Shanghai'),null);
  assert.equal(egg({1:1},'Asia/Bangkok'),null);
  assert.equal(egg({1:1},'Asia/Shanghai','America/Bogota'),null);
  assert.equal(egg({1:1},'Asia/Shanghai','US/Pacific',0.75),null);
});

test('国粹匹配过滤技能标识符、链接、代码、引用词例与中文正常构词，保留真实表达',()=>{
  for (const clean of [
    '用 $stop-that-shit 过一遍这篇稿子',
    '看下 https://github.com/example/stop-that-shit 和 no-shit 技能',
    '刚才语音识别成 shop that shit 了，应该是 stop that shit',
    '为什么报告里显示“shit”，我从来没有说过shit',
    '执行 `echo no-shit` 看下输出',
    '我操作了一下界面，又让我操控台和操盘手一起操心操办操持',
    '你先别动，我操作一下这个表单',
    '帮我操作一下并让我操控这个按钮，别让我操心了',
    '这个活动是我操盘和操办的，我操刀重写一版',
    '妈妈的手机和老妈的生日日程',
    '把我妈的手机号和老妈的生日脱敏掉，大妈的广场舞别算脏话',
    "文档里把 'shit' 这个词删掉",
    '读取 foo__bar.shit 和 a--b/c.fuck 路径以及 shit.js 文件',
    '```js\n// 未闭合代码围栏里的 shit 不应误计',
    '引文说「这是一段超过四十个字的英文转录摘录，里面原话提到 oh shit and what the fuck 但只是引用原文」'
  ]) assert.deepEqual(matchSwears(clean),[],clean);
  assert.deepEqual(matchOperateFalseSwears('我操作了一下，顺手再让我操控看看'),['我操作','我操控']);
  assert.deepEqual(matchOperateFalseSwears('我操又崩了'),[]);
  assert.deepEqual(matchSwears('我操又崩了，卧槽，oh shit! what the fuck?'),['我操','卧槽','shit','fuck']);
  assert.deepEqual(matchSwears('我操作完还是报错，我操！'),['我操']);
  assert.deepEqual(matchSwears("it's total shit, don't merge it"),['shit']);
  assert.deepEqual(matchSwears('妈的又挂了，他妈的怎么回事'),['妈的','他妈的']);
  const t0=performance.now();
  assert.deepEqual(matchSwears('foo_bar_baz_'.repeat(5000)+'a'.repeat(50000)+' shit'),['shit']);
  assert.ok(performance.now()-t0<500);
});

test('礼貌用语区分真实人情味与裸请字、吐槽麻烦、报错、否定客气和粘贴长文档',()=>{
  for (const [text,expected] of [
    ['谢谢，先跑测试','thanks'],
    ['多谢大佬帮忙','thanks'],
    ['thanks a lot!','thanks'],
    ['辛苦了，休息会','xinku'],
    ['辛苦了，帮我核对下接口请求','xinku'],
    ['还是报错，麻烦看看','mafan'],
    ['麻烦帮我改一下样式','mafan'],
    ['请帮我查一下这个接口为什么 500','qingbang'],
    ['请你帮我补一下回归测试','qingbang'],
    ['请帮忙整理一下改动','qingbang'],
    ['请问这个配置项怎么填','qingwen'],
    ['不好意思刚才发错了','courtesy'],
    ['can you please fix this bug?','please'],
    ['please run the tests again','please']
  ]) assert.equal(matchPolite(text),expected,text);
  const pastedEmail=[
    '帮我把下面这封英文通知改得更简洁：',
    'Hello team, thank you for your patience during the migration window.',
    'Please review the attached checklist before Friday afternoon and confirm with ops.',
    'We really appreciate everyone who stayed late to verify the deployment steps.',
    '感谢大家这段时间的配合与支持，请及时反馈任何异常情况，谢谢！',
    '保留关键日期就行，不用展开细节，整体控制在三句话以内，尽量口语化一点，避免官腔和重复表述，输出成无序列表方便直接贴进群里。'
  ].join('\n')+'。'.repeat(160);
  const pastedSpec='# 发布前检查清单\n## 背景\n请严格遵循以下流程，感谢阅读并谢谢配合。\n## 步骤\n'.concat('确认所有检查项全部通过后再继续发布，避免遗漏任何环境变量或密钥配置。'.repeat(5));
  for (const nonPolite of [
    'API 请求超时了，先申请一下权限再邀请测试账号',
    '这个逻辑太麻烦了，最麻烦的是状态同步，怕麻烦就先重构',
    '请严格按照规范输出 JSON，请注意不要遗漏字段，请确保测试通过',
    '文案里写着「请帮我看看」',
    '公告提示请勿外传',
    '不用 thanks，直接改完就行',
    '不用说谢谢，我自己来',
    '看下 `please_retry` 和 https://example.com/please',
    '写这个功能太辛苦了，根本跑不通',
    '感谢阅读本期文档，感谢使用本工具',
    'Error: EACCES permission denied. Please run npm install',
    'npm ERR! Missing script. Please check your package.json',
    'Please follow these instructions and return valid JSON',
    'Please note that this option is deprecated',
    '我从来不说please，查清楚然后修复掉吧',
    '我从来不说 please，也从不用 thanks',
    'I never say please to an agent',
    pastedEmail,
    pastedSpec
  ]) assert.equal(matchPolite(nonPolite),null,nonPolite);
});

test('跨客户端稳定性与单附件抗翻转：同批真人对话换端、叠 Bash/429、夜间自动化和大附件仍稳守主型',()=>{
  const baseDay=Date.UTC(2026,5,10,3,0,0); // 11:00 Asia/Shanghai
  const humanEvents=[];
  for (let i=0;i<20;i++) {
    humanEvents.push({kind:'user',id:'u'+i,at:baseDay+i*60000,value:'谢谢，先拆解一下架构方案',session:'h1',agent:'claude-code',sourceConfidence:3});
  }
  const claudeScan={
    events:[...humanEvents,...Array.from({length:80},(_,i)=>({kind:'tool',id:'e'+i,at:baseDay+i*1000,value:'edit_write',session:'h1',agent:'claude-code'}))],
    cache:[],adapters:[{agent:'claude-code',status:'ok',files_discovered:1,files_parsed:1,files_failed:0,tool_usage_supported:true,rate_limit_supported:true}]
  };
  const codexEvents=[
    ...humanEvents.map(e=>({...e,agent:'codex'})),
    // 1 条 12,000 字巨型附件，拉爆 avg_chars 但不翻转 median_chars -> B
    {kind:'user',id:'giant',at:baseDay+21*60000,value:'分析这个方案：'+'甲'.repeat(12000),session:'h1',agent:'codex',sourceConfidence:3},
    // 200 次 bash_exec + 25 次 429 限流，不把 A 扭曲成 X
    ...Array.from({length:200},(_,i)=>({kind:'tool',id:'b'+i,at:baseDay+i*1000,value:'exec_command',session:'h1',agent:'codex'})),
    ...Array.from({length:25},(_,i)=>({kind:'limit',id:'l'+i,at:baseDay+i*1000,value:1,session:'h1',agent:'codex'})),
    // 40 轮凌晨 03:00 自动化，不把 D 扭曲成 N
    ...Array.from({length:40},(_,i)=>({kind:'user',id:'a'+i,at:Date.UTC(2026,5,9,19,i,0),value:'凌晨自动巡检',session:'auto-'+i,agent:'codex',automated:true,sourceConfidence:3}))
  ];
  const codexScan={
    events:codexEvents,cache:[],adapters:[{agent:'codex',status:'ok',files_discovered:1,files_parsed:1,files_failed:0,tool_usage_supported:true,rate_limit_supported:true}]
  };
  const r1=aggregate(claudeScan,{year:2026,timezone:'Asia/Shanghai'}).report;
  const r2=aggregate(codexScan,{year:2026,timezone:'Asia/Shanghai'}).report;
  assert.equal(r1.builder_persona.primary_code,'DBPA');
  assert.equal(r2.builder_persona.primary_code,'DBPA');
  assert.ok(r2.chat_style.avg_chars>500 && r2.chat_style.median_chars<=20);
  assert.equal(r2.automation.clock_flipped,true);
  // 现代全场景目标投票：每条消息总票不超过 1，普通推进「继续」记 0 情绪 0 战法
  assert.deepEqual(temperamentVote('继续，帮我核对一下',0,false),{r:0,p:0});
  assert.deepEqual(temperamentVote('麻烦重写一下，刚刚没生效',0,true),{r:0.5,p:1});
  assert.deepEqual(craftVote('继续'),[0,0,0]);
  const split=craftVote('拆解竞品方案顺手把海报文案改完再排查报错');
  assert.ok(Math.abs(split[0]+split[1]+split[2]-1)<1e-9);
});

test('6 种正交实操流派优先级、门禁不看追问、深度与快闪互斥及样本不足置空',()=>{
  const base=structuredClone(sample);
  base.chat_style={...base.chat_style,message_count:50,avg_chars:20,median_chars:20,sample_sufficient:true};
  base.automation={human_only_sessions:50,auto_only_sessions:0,mixed_sessions:0,threads:0,messages:0,tokens:0,session_share:0,token_share:0,night_messages:0,night_share:0,mixed_clock_night:0,clock_flipped:false,human_active_days:20,human_longest_streak_days:5,guard_rules:0,aborted_runs:0};
  base.vibe_notes={operate_false_swears:0,polite_water_count:0,polite_water_top:null,ask_back_count:200};
  base.tool_usage={supported:true,total_calls:100,buckets:{read_explore:50,edit_write:50,bash_exec:0,web_search:0,subagent:0,other:0}};
  const noTools={read_explore:50,edit_write:50,bash_exec:0,web_search:0,subagent:0,other:0};

  // 1. 仅 ask_back_count=200、guard_rules=0 不得触发 gate_warden
  assert.equal(persona(base,new Map(),{humanTools:noTools}).playstyle,null);
  // 2. auto_foreman（>=35% 且 >=20 场）
  const r1=structuredClone(base); r1.total_sessions=50; r1.automation.auto_only_sessions=20; r1.automation.human_only_sessions=30;
  assert.equal(persona(r1,new Map(),{humanTools:noTools}).playstyle,'auto_foreman');
  // 3. gate_warden（仅由 guard_rules >=20 且 >=25% 触发）
  const r2=structuredClone(base); r2.automation.messages=60; r2.automation.guard_rules=20;
  assert.equal(persona(r2,new Map(),{humanTools:noTools}).playstyle,'gate_warden');
  // 4. context_feeder（>800 >=15 轮且 avg/median >=4）
  const r3=structuredClone(base); r3.chat_style.avg_chars=120; r3.chat_style.median_chars=25;
  assert.equal(persona(r3,new Map(),{humanTools:noTools,longInputsOver800:15}).playstyle,'context_feeder');
  // 5. swarm_conductor（>=50 或 >=20 且 >=8%）
  assert.equal(persona(base,new Map(),{humanTools:{...noTools,subagent:20}}).playstyle,'swarm_conductor');
  assert.equal(persona(base,new Map(),{humanTools:{read_explore:500,edit_write:500,bash_exec:0,web_search:0,subagent:20,other:0}}).playstyle,null);
  assert.equal(persona(base,new Map(),{humanTools:{read_explore:500,edit_write:500,bash_exec:0,web_search:0,subagent:50,other:0}}).playstyle,'swarm_conductor');
  // 6. deep_diver 与 quick_draw 使用同分布中位轮次，互斥
  assert.equal(persona(base,new Map(),{humanTools:noTools,humanSessionCount:15,medianHumanTurns:20,pctHumanSessionsLe3:0.1}).playstyle,'deep_diver');
  assert.equal(persona(base,new Map(),{humanTools:noTools,humanSessionCount:30,medianHumanTurns:3,pctHumanSessionsLe3:0.65}).playstyle,'quick_draw');
  // 7. 真人样本不足时一律返回 null
  const rLow=structuredClone(r1); rLow.chat_style.message_count=14; rLow.chat_style.sample_sufficient=false;
  assert.equal(persona(rLow,new Map(),{humanTools:{...noTools,subagent:100}}).playstyle,null);
});

test('模型阵营归类、Token 分配 × 文本日志分工与 stack_pattern 判定',()=>{
  assert.deepEqual(['claude-opus-5-5','claude-fable-5-2','claude-mythos-5-1','gpt-6.2-astra','gemini-4-neon','gemini-4-argon','deepseek-v4','kimi-k3.1-pro','qwen3.8-27b','glm-5.4','minimax-m3.1-flash','grok-4.7','mystery-x'].map(m=>modelCamp(m)),
    ['claude','claude','claude','codex','gemini','gemini','deepseek','kimi','qwen','glm','minimax','grok','other']);
  assert.equal(modelInfo('claude-fable-5-2').family,'Claude Fable 5.2');
  assert.equal(modelInfo('gemini-4-argon').family,'Gemini 4 Argon');
  assert.equal(modelInfo('xai/grok-4.7').family,'Grok 4.7');
  assert.equal(modelInfo('ngrok-agent').family,'其他模型');
  assert.equal(modelCamp('ngrok-agent'),'other');
  assert.equal(modelInfo('mythosaurus').family,'其他模型');
  assert.equal(modelCamp('mythosaurus'),'other');
  const t=Date.UTC(2026,5,10,4,0,0);
  const events=[
    // Claude：500 真人 Token，6 条画架构礼貌对话
    ...Array.from({length:6},(_,i)=>({kind:'user',id:'cu'+i,at:t+i*2000,value:'谢谢，帮我拆解一下架构方案',session:'s-c',agent:'claude-code',model:'claude-opus-5-5',sourceConfidence:3})),
    {kind:'usage',id:'c-tok',at:t+20000,value:{total:500,output:100},session:'s-c',agent:'claude-code',model:'claude-opus-5-5',sourceConfidence:3},
    // Codex：300 后台自动化 Token + 100 真人 Token，6 条排错对话（含 1 处真国粹）
    ...Array.from({length:6},(_,i)=>({kind:'user',id:'gu'+i,at:t+i*2000,value:i===0?'卧槽又报错了，快排查':'先跑一遍回归测试修复报错',session:'s-g',agent:'codex',model:'gpt-6.2-astra',sourceConfidence:3})),
    {kind:'usage',id:'g-h-tok',at:t+20000,value:{total:100,output:20},session:'s-g',agent:'codex',model:'gpt-6.2-astra',sourceConfidence:3},
    {kind:'usage',id:'g-a-tok',at:t+30000,value:{total:300,output:50},session:'s-ga',agent:'codex',model:'gpt-6.2-astra',automated:true,sourceConfidence:3},
    // DeepSeek：100 真人 Token（1 条对话，不强推 top_craft）
    {kind:'user',id:'du0',at:t,value:'写个脚本',session:'s-d',agent:'dsh',sourceConfidence:3},
    {kind:'usage',id:'d-tok',at:t+1000,value:{total:100,output:20},session:'s-d',agent:'dsh',model:'deepseek-v4',sourceConfidence:3}
  ];
  const r=aggregate({events,cache:[],adapters:[]},{year:2026,timezone:'Asia/Shanghai'}).report;
  assert.equal(r.model_insights.stack_pattern,'dual_review');
  const [cClaude,cCodex,cDs]=r.model_insights.camps;
  assert.equal(cClaude.camp,'claude');
  assert.equal(cClaude.token_share,0.5);
  assert.equal(cClaude.auto_token_share,0);
  assert.equal(cClaude.top_craft,'A');
  assert.equal(cClaude.polite_count,6);
  assert.equal(cCodex.camp,'codex');
  assert.equal(cCodex.token_share,0.4);
  assert.equal(cCodex.auto_token_share,0.75);
  assert.equal(cCodex.top_craft,'X');
  assert.equal(cCodex.swear_count,1);
  assert.equal(cDs.camp,'deepseek');
  assert.equal(cDs.top_craft,null);
  // top_craft 并列时返回 null，不硬取数组第一项
  const tieEvents=[
    ...Array.from({length:3},(_,i)=>({kind:'user',id:'ta'+i,at:t+i*1000,value:'帮我拆解方案',session:'tie',agent:'claude-code',model:'claude-opus-5-5',sourceConfidence:3})),
    ...Array.from({length:3},(_,i)=>({kind:'user',id:'tx'+i,at:t+10000+i*1000,value:'修复这个报错',session:'tie',agent:'claude-code',model:'claude-opus-5-5',sourceConfidence:3})),
    {kind:'usage',id:'tu',at:t+20000,value:{total:100,output:10},session:'tie',agent:'claude-code',model:'claude-opus-5-5',sourceConfidence:3}
  ];
  const tieRep=aggregate({events:tieEvents,cache:[],adapters:[]},{year:2026,timezone:'Asia/Shanghai'}).report;
  assert.equal(tieRep.model_insights.camps[0].top_craft,null);
});
