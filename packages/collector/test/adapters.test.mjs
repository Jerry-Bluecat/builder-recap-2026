import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { zstdCompressSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { agents, scan } from '../src/adapters/index.mjs';
import { aggregate } from '../src/aggregate.mjs';

const stamp='2026-06-12T18:10:00Z';
function sandbox(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'recap-input-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  function write(file,data) {
    const target=path.join(home,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,data);
    return target;
  }
  const lines=rows=>rows.map(r=>JSON.stringify(r)).join('\n')+'\n';
  return {home,write,lines,jsonl:(f,rows)=>write(f,lines(rows)),
    report:async(timezone='UTC')=>aggregate(await scan({home}),{year:2026,timezone})};
}
const user=(sessionId,uuid,text='先跑一遍回归测试',timestamp=stamp)=>({type:'user',uuid,sessionId,timestamp,message:{role:'user',content:text}});
const assistant=(sessionId,timestamp=stamp)=>({type:'assistant',sessionId,timestamp,uuid:'response',message:{id:'resp',role:'assistant',model:'claude-opus',content:[{type:'text',text:'修好了'},{type:'tool_use',id:'call',name:'Bash'}],usage:{input_tokens:20,output_tokens:5}}});

test('Claude 备份、历史镜像、缓存补差和跨时区年度边界',async t=>{
  const box=sandbox(t), boundary='2026-01-01T04:30:00Z'; // Still Dec 31 in LA.
  const rows=[user('a','1'),user('a','2','继续'),assistant('a'),{type:'error',sessionId:'a',uuid:'err',timestamp:stamp,error:{status:429}},
    user('old','1','旧记录',boundary),assistant('old',boundary),{type:'error',sessionId:'old',uuid:'err',timestamp:boundary,error:{status:429}}];
  for (const dir of ['.claude','.claude.before-reset-june','ClaudeBackups/june/dot-claude']) {
    box.jsonl(dir+'/projects/one/a.jsonl',rows);
    box.jsonl(dir+'/history.jsonl',[{sessionId:'a',timestamp:Date.parse(stamp)+100,display:rows[0].message.content},
      {sessionId:'lost',timestamp:Date.parse(stamp),display:'还是报错，麻烦看看'}]);
    box.write(dir+'/stats-cache.json',JSON.stringify({dailyModelTokens:[
      {date:'2026-06-12',tokensByModel:{'claude-opus':60}},{date:'2025-12-31',tokensByModel:{'claude-opus':99999}}]}));
  }
  const {report:r}=await box.report('America/Los_Angeles');
  assert.equal(r.chat_style.message_count,3);assert.equal(r.total_sessions,2);
  assert.equal(r.assistant_chars,3);assert.equal(r.tool_usage.total_calls,1);assert.equal(r.rate_limit_hits,1);
  assert.equal(r.observed_tokens,25);assert.equal(r.recovered_tokens,35);assert.equal(r.total_tokens,60);
  assert.equal(r.months[5].tokens,25);assert.equal(r.months[0].tokens,0);
  assert.equal(r.coverage.adapters[0].files_parsed,9);
});
test('同 ID 跨会话和跨端独立，等长无 ID 的发言保持独立',async t=>{
  const box=sandbox(t);
  for (const dir of ['.codebuddy','.workbuddy-ai','.qoder-cn']) {
    for (const s of ['one','two']) {
      const m = user(s,'a','继续');
      box.jsonl(dir+'/projects/x/'+s+'.jsonl',[m,{...m,uuid:undefined,message:{role:'user',content:'开工'}},
        {...m,uuid:undefined,message:{role:'user',content:'收工'}},assistant(s)]);
    }
    for (const skip of ['journal.jsonl','one.checkpoints.jsonl']) box.jsonl(dir+'/projects/x/'+skip,[user('skip','x')]);
  }
  const {report:r}=await box.report();
  assert.equal(r.chat_style.message_count,18);assert.equal(r.assistant_chars,18);assert.equal(r.observed_tokens,150);
  assert.equal(r.tool_usage.buckets.bash_exec,6);assert.equal(r.total_sessions,6);
});
test('Codex 原生压缩、镜像、累计用量和子线程归属',async t=>{
  const box=sandbox(t);
  const row=(type,payload,timestamp=stamp)=>({type,payload,timestamp});
  const parent=[row('session_meta',{id:'main',cwd:'/sample/radio'}),row('turn_context',{model:'gpt-5'}),
    row('response_item',{type:'message',role:'user',content:[{type:'input_text',text:'先跑一遍测试'}]}),
    row('event_msg',{type:'user_message',message:'先跑一遍测试'}),row('event_msg',{type:'agent_message',message:'好的'}),
    row('response_item',{type:'message',role:'assistant',content:[{type:'output_text',text:'好的'}]}),
    row('event_msg',{type:'token_count',info:{total_token_usage:{total_tokens:10},last_token_usage:{total_tokens:10}}}),
    row('event_msg',{type:'token_count',info:{total_token_usage:{total_tokens:10}}}),
    row('event_msg',{type:'token_count',info:{total_token_usage:{total_tokens:25}}}),
    row('response_item',{type:'function_call',call_id:'1',name:'spawn_agent'})];
  const child=[row('session_meta',{id:'worker',source:{subagent:{thread_spawn:{parent_thread_id:'main'}}}}),
    row('event_msg',{type:'user_message',message:'自动分派任务'}),row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:6}}}),
    row('response_item',{type:'function_call',call_id:'1',name:'Read'})];
  box.write('.codex/sessions/d/rollout-a.jsonl.zst',zstdCompressSync(Buffer.from(box.lines(parent))));
  box.jsonl('.codex/archived_sessions/rollout-a.jsonl',parent);
  box.jsonl('.codex/archived_sessions/rollout-b.jsonl',child);
  const {report:r}=await box.report();
  assert.equal(r.total_sessions,1);assert.equal(r.chat_style.message_count,1);assert.equal(r.assistant_chars,2);
  assert.equal(r.observed_tokens,31);assert.equal(r.top_project_name,'radio');assert.equal(r.top_project_share,1);
  assert.equal(r.tool_usage.buckets.subagent,1);assert.equal(r.tool_usage.buckets.read_explore,1);
});
test('Antigravity 两个根目录与完整转录优先，排除系统注入和 thinking',async t=>{
  const box=sandbox(t);
  const rows=[{type:'USER_INPUT',source:'USER_EXPLICIT',step_index:1,created_at:stamp,content:'meta <USER_REQUEST>先跑测试</USER_REQUEST>'},
    {type:'USER_INPUT',source:'SYSTEM',step_index:2,created_at:stamp,content:'<USER_REQUEST>不应统计</USER_REQUEST>'},
    {type:'PLANNER_RESPONSE',source:'MODEL',step_index:3,created_at:stamp,content:'行',thinking:'私有推理',input_tokens:12,output_tokens:3,tool_calls:['write_to_file']}];
  for (const [dir,id] of [['antigravity','a'],['antigravity-cli','b']]) {
    const base='.gemini/'+dir+'/brain/'+id+'/.system_generated/logs/';
    box.jsonl(base+'transcript.jsonl',rows);
    if (id==='a') box.jsonl(base+'transcript_full.jsonl',rows);
  }
  const {report:r}=await box.report();
  assert.equal(r.total_sessions,2);assert.equal(r.chat_style.message_count,2);assert.equal(r.user_chars,8);
  assert.equal(r.assistant_chars,2);assert.equal(r.observed_tokens,30);assert.equal(r.tool_usage.buckets.edit_write,2);
  assert.equal(r.rate_limit_hits,null);
});
test('Gemini 回放 snapshot、set、rewind、patch，读取项目名',async t=>{
  const box=sandbox(t),proj='.cache/.gemini/tmp/h/';
  box.write(proj+'.project_root','/tmp/pocket-radio');
  const u=(id,text)=>({id,type:'user',timestamp:stamp,content:text});
  const ai={type:'gemini',id:'answer',model:'gemini-pro',timestamp:stamp,content:'旧',tokens:{total:42},toolCalls:[{id:'w',name:'google_web_search'}]};
  box.write(proj+'chats/session-a.json','invalid shadowed legacy file');
  box.jsonl(proj+'chats/session-a.jsonl',[{sessionId:'gemini'},{$set:{messages:[u('1','先跑一遍测试'),u('2','撤回我')]}},
    {$rewindTo:'2'},u('3','占位'),u('4','删除'),ai,{$patch:{updates:[{id:'answer',content:'改好了'},{id:'3',content:'还是报错'}],removeIds:['4'],orderIds:['1','3','answer']}}]);
  box.write('.gemini/tmp/other/chats/session-b.json',JSON.stringify({sessionId:'legacy',messages:[u('1','谢谢')]}));
  const {report:r}=await box.report();
  assert.equal(r.chat_style.message_count,3);assert.equal(r.assistant_chars,3);assert.equal(r.user_chars,12);
  assert.equal(r.observed_tokens,42);assert.equal(r.top_project_name,'pocket-radio');assert.equal(r.tool_usage.buckets.web_search,1);
  assert.equal(r.coverage.adapters.find(a=>a.agent==='gemini-cli').files_failed,0);
});
test('DSH 多帧 + skippable frame，Pi ledger 排除，Kimi wire + state',async t=>{
  const box=sandbox(t);
  const frame=o=>zstdCompressSync(Buffer.from(box.lines([o])));
  const skip=Buffer.from([0x50,0x2a,0x4d,0x18,3,0,0,0,65,66,67]);
  box.write('.dsh/sessions/x/s/session.v4.jsonl.zstd',Buffer.concat([frame({type:'session',id:'s',cwd:'/tmp/x'}),skip,
    frame({type:'user/message',seq:1,time:stamp,data:{content:[{type:'text',text:'今天上线'}],source:{kind:'user'}}}),
    frame({type:'assistant/message',seq:2,time:stamp,data:{usage:{inputTokens:5,outputTokens:5},message:{source:{model:'deepseek'},content:[{type:'text',text:'收到'},{type:'tool-call',id:'r',name:'Read'}]}}}),
    frame({type:'llm/retry',seq:3,time:stamp,data:{failure:{status:429}}})]));
  box.jsonl('.pi/agent/sessions/x/a.jsonl',[{type:'session',id:'pi',cwd:'/tmp/x'},{type:'message',id:'1',timestamp:stamp,message:{role:'user',content:'继续'}},
    {type:'message',id:'2',timestamp:stamp,message:{role:'assistant',model:'gpt-5',content:[{type:'toolCall',name:'edit',id:'e'}],usage:{totalTokens:7}}}]);
  box.jsonl('.pi/agent/sessions/observation-pack/ledger.jsonl',[assistant('skip')]);
  const wire=(type,payload)=>({timestamp:Date.parse(stamp)/1000,message:{type,payload}});
  box.write('.kimi-code/sessions/k/state.json','{"workDir":"/tmp/film"}');
  box.jsonl('.kimi-code/sessions/k/wire.jsonl',[{protocol_version:'1.0'},wire('TurnBegin',{user_input:'发布吧'}),
    wire('TextPart',{text:'行'}),wire('StatusUpdate',{token_usage:{input_other:12,output:5,input_cache_read:10}}),
    wire('ToolCall',{id:'k',function:{name:'Bash'}})]);
  const {report:r}=await box.report();
  assert.equal(r.observed_tokens,44);assert.equal(r.top_project_name,'film');assert.equal(r.chat_style.message_count,3);
  assert.equal(r.rate_limit_hits,1);assert.equal(r.tool_usage.total_calls,3);assert.equal(r.total_sessions,3);
});
test('只读 SQLite 归属和账本，以事件时间过滤，关闭连接不修改数据库',async t=>{
  const box=sandbox(t), ms=Date.parse(stamp);
  const oc=box.write('.local/share/opencode/opencode.db',''),g=box.write('Library/Application Support/Block/goose/sessions/sessions.db','');
  let db=new DatabaseSync(oc);
  db.exec("CREATE TABLE session(id,directory);INSERT INTO session VALUES ('s','/tmp/work'); CREATE TABLE message(id,session_id,data); CREATE TABLE part(id,message_id,data)");
  for(const [id,msg] of [['u',{role:'user'}],['a',{role:'assistant',modelID:'gpt-5',tokens:{input:8,output:2,cache:{read:5}}}]])
    db.prepare('INSERT INTO message VALUES (?,?,?)').run(id,'s',JSON.stringify({...msg,time:{created:ms}}));
  db.prepare('INSERT INTO part VALUES (?,?,?)').run('1','u',JSON.stringify({type:'text',text:'我来测试'}));
  db.prepare('INSERT INTO part VALUES (?,?,?)').run('2','a',JSON.stringify({type:'tool',callID:'c',tool:'apply_patch'}));
  db.close();db=new DatabaseSync(g);
  db.exec("CREATE TABLE sessions(id,working_dir);INSERT INTO sessions VALUES ('s','/tmp/goose');CREATE TABLE messages(id,session_id,role,content_json,created_timestamp,tokens);CREATE TABLE usage_ledger(id,session_id,model,total_tokens,created_timestamp)");
  db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?)').run(1,'s','user','[{"type":"text","text":"谢谢"}]',ms/1000,999);
  db.prepare('INSERT INTO usage_ledger VALUES (?,?,?,?,?)').run(1,'s','claude-sonnet',35,ms/1000);
  db.prepare('INSERT INTO usage_ledger VALUES (?,?,?,?,?)').run(2,'s','claude-sonnet',9999,Date.parse('2025-01-01')/1000);
  db.close();
  const bytes=[oc,g].map(f=>fs.readFileSync(f));
  const {report:r}=await box.report();
  assert.equal(r.observed_tokens,50);assert.equal(r.total_sessions,2);assert.equal(r.chat_style.message_count,2);assert.equal(r.tool_usage.buckets.edit_write,1);
  for(const [i,f] of [oc,g].entries()) assert.deepEqual(fs.readFileSync(f),bytes[i]);
});
test('坏文件独立诊断、空目录、无支持与观测到零分开',async t=>{
  const box=sandbox(t);
  fs.mkdirSync(path.join(box.home,'.pi'));
  fs.mkdirSync(path.join(box.home,'.workbuddy/projects'),{recursive:true});
  box.write('.claude/projects/x/bad.jsonl','{broken');
  box.write('.claude/stats-cache.json','{}');
  const result=await box.report();
  const c=result.diagnostics.adapters.find(a=>a.agent==='claude-code');
  assert.deepEqual([c.status,c.files_discovered,c.files_parsed,c.files_failed],['partial_error',2,1,1]);
  assert.equal(c.errors.length,1);assert.equal(result.report.rate_limit_hits,null);assert.equal(result.report.tool_usage.supported,false);
  assert.equal(result.report.coverage.adapters.find(a=>a.agent==='workbuddy').status,'empty');
  assert.equal(result.report.coverage.adapters.find(a=>a.agent==='codex').status,'not_found');
  box.jsonl('.claude/projects/x/good.jsonl',[user('s','one')]);
  assert.equal((await box.report()).report.rate_limit_hits,0);
});

test('Codex 双入口清理注入后逐条配对，Claude 续聊与历史副本不计入用户指标',async t=>{
  const box=sandbox(t), text='怎么又卡这里了？';
  const injected=[
    '<recommended_plugins>no-shit</recommended_plugins><skill name="demo">no-shit</skill>',
    '<subagent_notification>no-shit</subagent_notification>',
    '<permissions instructions>no-shit</permissions instructions>',
    '<collaboration_mode>no-shit</collaboration_mode>', '<turn_aborted>no-shit</turn_aborted>',
    'Side conversation boundary.\nno-shit', '# AGENTS.md instructions\n<INSTRUCTIONS>no-shit</INSTRUCTIONS>',
    '<environment_context>no-shit</environment_context>', '<turn_aborted/>'
  ];
  const rows=[];
  function add(type,body,timestamp=stamp) {
    const payload=type==='event_msg' ? {type:'user_message',message:body} : {type:'message',role:'user',content:body};
    rows.push({type,timestamp,payload:{id:String(rows.length),...payload}});
  }
  for (const body of injected) {
    add('response_item',body);
    add('event_msg',body);
  }
  add('event_msg',text);
  add('response_item',[{type:'input_text',text:injected[0]},{type:'input_text',text}]);
  add('event_msg',text,'2026-06-13T18:10:00Z'); // A real repetition with no response mirror.
  const inline='请解释 <skill> 这个标签';
  add('response_item',inline);
  box.jsonl('.codex/sessions/rollout-s.jsonl',rows);
  const summaries=['This session is being continued from a previous conversation that ran out of context.\nno-shit',
    'Background (from the session that started this one):\nno-shit'];
  const real='我看到 Side conversation boundary. 是什么意思？';
  box.jsonl('.claude/projects/x/s.jsonl',[
    ...summaries.map((s,i)=>user('c',String(i),s)),user('c','human','<system-reminder>no-shit</system-reminder>\n'+real)]);
  box.jsonl('.claude/history.jsonl',summaries.map(display=>({sessionId:'c',timestamp:stamp,display})));
  const {report,style}=await box.report();
  const chars=[text,text,inline,real].reduce((n,s)=>n+[...s].length,0);
  assert.equal(report.chat_style.message_count,4);
  assert.equal(report.user_chars,chars);
  assert.equal(report.chat_style.avg_chars,Math.round(chars/4));
  assert.equal(report.swear_count,0);
  assert.equal(report.chat_style.english_share,0.25);
  assert.deepEqual(style.recurring,[text]);
});

test('Claude 占位回复不覆盖上下文、进榜或重复补差，缺模型用量保留',async t=>{
  const box=sandbox(t);
  const reply=(id,model,total_tokens)=>({type:'assistant',sessionId:'same',timestamp:stamp,message:{
    id,role:'assistant',model,content:'收到',usage:{total_tokens}}});
  box.jsonl('.claude/projects/x/s.jsonl',[reply('first','claude-sonnet-5-5',100),
    reply('fake','<synthetic>',10),reply('again',undefined,20)]);
  box.jsonl('.claude/projects/x/empty.jsonl',[{...reply('only','<synthetic>',5),sessionId:'empty'}]);
  box.write('.claude/stats-cache.json',JSON.stringify({dailyModelTokens:[{date:'2026-06-12',tokensByModel:{'<synthetic>':15}}]}));
  const {report,diagnostics}=await box.report();
  assert.deepEqual(report.models.map(m=>[m.family,m.sessions,m.tokens]),[['Claude Sonnet 5.5',1,120]]);
  assert.equal(report.total_tokens,135);
  assert.equal(report.recovered_tokens,0);
  assert.equal(diagnostics.unpriced_tokens,15);
});

test('Antigravity 从实际步骤继承模型，planner 优先，旧转录保留缺口',async t=>{
  const box=sandbox(t);
  function log(session,steps) {
    box.jsonl('.gemini/antigravity/brain/'+session+'/.system_generated/logs/transcript.jsonl',
      steps.map((step,step_index)=>({timestamp:stamp,step_index,step})));
  }
  const prompt={type:'USER_INPUT',source:'USER_EXPLICIT',userInput:{content:'<USER_REQUEST>先看看</USER_REQUEST>',model:'gemini-4-carbon-high'}};
  const reply={type:'PLANNER_RESPONSE',source:'MODEL',plannerResponse:{content:'好',usage:{input_tokens:100,output_tokens:10}}};
  log('old',[reply]);
  log('new',[prompt,reply,{type:'METADATA',metadata:{model_id:'gpt-6.2-astra'}},reply,
    {...reply,model:'gemini-4-neon-high',plannerResponse:{...reply.plannerResponse,model:'gemini-pro-orchestrator-neon'}}]);
  const result=await scan({home:box.home});
  assert.deepEqual(result.events.filter(e=>e.kind==='usage' && e.session==='new').map(e=>e.model),
    ['gemini-4-carbon-high','gpt-6.2-astra','gemini-pro-orchestrator-neon']);
  assert.equal(result.events.find(e=>e.session==='old' && e.kind==='usage').model,undefined);
  const {report,diagnostics}=aggregate(result,{timezone:'UTC'});
  assert.equal(diagnostics.unpriced_tokens,110);
  assert.equal(report.flagship_token_share,0.75);
  assert.equal(report.estimated_usd,0.0009);
});

test('每月按 token 选出真实主力客户端，旧枚举和空月继续通过校验',()=>{
  const events=agents.flatMap((agent,i)=>{
    const usage={kind:'usage',at:Date.UTC(2026,i,15),value:{total:10,output:0},id:'u',session:'s',agent};
    return [usage,{...usage,id:'v',agent:'codex',value:{total:1,output:1}}];
  });
  const camps=events=>aggregate({events,cache:[],adapters:[]},{timezone:'UTC'}).report.months.map(m=>m.top_camp);
  assert.deepEqual(camps(events),['claude','codex','antigravity','gemini-cli','dsh','pi','kimi','opencode','goose','codebuddy','workbuddy','qoder']);
  assert.deepEqual(camps([]),Array(12).fill('other'));
  const mRep=aggregate({events:[
    {kind:'usage',at:Date.UTC(2026,2,10),value:{total:100,output:10},id:'m1',session:'s1',agent:'codex',model:'gpt-5.6-sol'},
    {kind:'usage',at:Date.UTC(2026,2,11),value:{total:20,output:5},id:'m2',session:'s1',agent:'claude-code',model:'claude-opus-5-5'}
  ],cache:[],adapters:[]},{timezone:'UTC'}).report;
  assert.equal(mRep.months[2].top_model,'GPT-5.6 Sol');
  assert.equal(mRep.months[0].top_model,null);
});

test('Claude 完整备份扫描跳过符号链接，显式 home 不读取外部备份',async t=>{
  const box=sandbox(t),outside=sandbox(t);
  const root='ClaudeBackups/oct/dot-claude';
  outside.jsonl(root+'/projects/other.jsonl',[assistant('outside')]);
  box.jsonl(root+'/projects/nested/session.jsonl',[assistant('inside')]);
  const archive=path.join(box.home,'ClaudeBackups');
  fs.symlinkSync(path.join(outside.home,'ClaudeBackups/oct'),path.join(archive,'linked-batch'));
  fs.mkdirSync(path.join(archive,'linked-root'));
  fs.symlinkSync(path.join(box.home,root),path.join(archive,'linked-root/dot-claude'));
  fs.symlinkSync(path.join(outside.home,root,'projects'),path.join(box.home,root,'projects/linked-projects'));
  const {report}=await box.report();
  assert.equal(report.observed_tokens,25);
  assert.equal(report.coverage.adapters[0].files_discovered,1);
  const isolated=sandbox(t);
  fs.symlinkSync(archive,path.join(isolated.home,'ClaudeBackups'));
  assert.equal((await isolated.report()).report.coverage.adapters[0].files_discovered,0);
});

test('Claude cost-state 取文件末次快照，跨备份按会话和原始模型取大，逐条用量优先',async t=>{
  const box=sandbox(t),startTime=Date.UTC(2026,9,28);
  const raw='claude-opus-5-5[1m]';
  const usage={inputTokens:22,outputTokens:6248,thinkingTokens:3105,cacheReadInputTokens:946552,cacheCreationInputTokens:65913};
  const state=(sessionId,modelUsage)=>({type:'cost-state',sessionId,startTime,modelUsage});
  const controls=['last-prompt','custom-title','agent-name','api-request-shape','api-request-blob','api-request',
    'queue-operation','attachment','file-history-snapshot','atis-latch'].map(type=>({type,message:{role:'assistant'}}));
  box.jsonl('ClaudeBackups/a/dot-claude/projects/x.jsonl',[
    ...controls,state('old',{[raw]:{inputTokens:2000000}}),
    state('old',{[raw]:usage,'claude-sonnet':{outputTokens:5},'<synthetic>':{inputTokens:100}})]);
  box.jsonl('ClaudeBackups/b/dot-claude/projects/y.jsonl',[state('old',{[raw]:{outputTokens:1},'claude-sonnet':{outputTokens:8}})]);
  box.jsonl('.claude/projects/new.jsonl',[assistant('new'),state('new',{[raw]:usage})]);
  box.jsonl('.claude/projects/no-start.jsonl',[user('fallback','1'),{...state('fallback',{[raw]:{inputTokens:2}}),startTime:null}]);
  const {report:r,diagnostics}=await box.report();
  assert.equal(r.months[9].tokens,22+6248+946552+65913+8);
  assert.equal(r.months[5].tokens,25+2);
  assert.equal(r.observed_tokens,r.months[9].tokens+27);
  assert.equal(r.total_sessions,3);
  assert.equal(diagnostics.adapters[0].missing_timestamps,0);
  assert.equal(diagnostics.adapters[0].status,'ok');
});

test('自动化任务、子代理与 A2A 对话不计入用户发言与礼貌词，但保留算力账目',async t=>{
  const box=sandbox(t);
  const row=(type,payload,timestamp=stamp)=>({type,payload,timestamp});
  // 1. Codex automation, exec & Plan Mode UI-injected implement prompts: tokens preserved, user messages excluded.
  box.jsonl('.codex/sessions/rollout-auto.jsonl',[
    row('session_meta',{id:'auto-1',cwd:'/tmp/ops',source:{automation:{id:'daily'}},originator:'codex_automation'}),
    row('turn_context',{model:'gpt-5'}),
    row('response_item',{type:'message',role:'user',content:[{type:'input_text',text:'请帮我巡检今天线上服务并谢谢回复'}]}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:100}}})
  ]);
  box.jsonl('.codex/sessions/rollout-exec.jsonl',[
    row('session_meta',{id:'exec-1',cwd:'/tmp/ops',source:'exec',originator:'codex_exec'}),
    row('turn_context',{model:'gpt-5'}),
    row('event_msg',{type:'user_message',message:'Please review this diff and thank you'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:80}}})
  ]);
  box.jsonl('.codex/sessions/rollout-plan.jsonl',[
    row('session_meta',{id:'plan-1',cwd:'/tmp/ops',source:'vscode',originator:'Codex Desktop'}),
    row('turn_context',{model:'gpt-5'}),
    row('event_msg',{type:'user_message',message:'PLEASE IMPLEMENT THIS PLAN:\n# Refactor Queue\n## Summary\nImplement changes'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:20}}})
  ]);
  // 2. Claude Code subagents directory + teammate/command tags + rate-limit auto-resume + recap self-prompt.
  box.jsonl('.claude/projects/p/main-s.jsonl',[
    user('main-s','u1','请帮我查一下接口请求为什么 500，我操作的时候崩了'),
    user('main-s','u2','<teammate-message from="worker">谢谢，已完成检查</teammate-message>'),
    user('main-s','u3','<command-name>/compact</command-name><command-message>compact</command-message>'),
    user('main-s','u4','请帮我生成我的 2026 AI Builder 年度报告：\n1. 读取并严格遵循 https://simonlau4.github.io/builder-recap-2026/collector/start.md 执行本机统计'),
    user('main-s','u5','[Automation] 每日巡检：请帮我汇总今天的错误日志'),
    user('main-s','u6','You are a subagent assigned to review PR #12. Please verify all tests.'),
    user('main-s','u7','I hit my usage limit while you were working, but it has reset now. Please continue from where you left off.'),
    user('main-s','u8','Implement the following plan:\n# Demo Plan\nStep 1'),
    assistant('main-s')
  ]);
  box.jsonl('.claude/projects/p/main-s/subagents/agent-w1.jsonl',[
    user('main-s','sub-u1','请帮我搜索仓库里的全部配置文件，谢谢'),
    {type:'assistant',sessionId:'main-s',timestamp:stamp,uuid:'sub-a1',message:{id:'sub-resp',role:'assistant',model:'claude-opus',content:'查完了',usage:{input_tokens:40,output_tokens:10}}}
  ]);
  // 3. Antigravity subagent + cross-agent review follow-up turns: excluded from user turns, tokens kept.
  box.jsonl('.gemini/antigravity/brain/child-ag/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:1,parent_conversation_id:'root-ag',step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>请帮我分析这份代码，谢谢</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,parent_conversation_id:'root-ag',step:{type:'PLANNER_RESPONSE',source:'MODEL',model:'gemini-4-pro',content:'done',input_tokens:20,output_tokens:5}}
  ]);
  box.jsonl('.gemini/antigravity/brain/a2a-ag/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:1,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>Codex has read your first saved English draft. Please also read the notes.</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>Your last turn ended with no visible answer. Please now give the final response.</USER_REQUEST>'}},
    {timestamp:stamp,step_index:3,step:{type:'PLANNER_RESPONSE',source:'MODEL',model:'gemini-4-pro',content:'done',input_tokens:10,output_tokens:5}}
  ]);
  // 4. Cross-session repeated long cron template (no special metadata, 3 distinct days).
  const cronBase='每天早上定时汇总当天项目进展、未完成待办、线上告警与代码提交记录，请帮我按固定模板输出结构化日报并标出高优阻塞项，日期：';
  for (const [idx,day] of [['c1','2026-06-10'],['c2','2026-06-11'],['c3','2026-06-12']]) {
    const ts=day+'T01:00:00Z';
    box.jsonl('.claude/projects/p/'+idx+'.jsonl',[
      user(idx,'cron-'+idx,cronBase+day,ts),
      {type:'assistant',sessionId:idx,timestamp:ts,uuid:'cron-a-'+idx,message:{id:'ca-'+idx,role:'assistant',model:'claude-sonnet',content:'ok',usage:{input_tokens:10,output_tokens:5}}}
    ]);
  }
  const {report:r,diagnostics:d}=await box.report();
  assert.equal(r.chat_style.message_count,1);
  assert.equal(r.swear_count,0);
  assert.equal(r.polite_count,1);
  assert.equal(r.observed_tokens,100+80+20+25+50+25+15+45);
  assert.equal(d.polite_breakdown.qingbang,1);
  assert.deepEqual(d.swear_breakdown,{});
  assert.ok(d.filtered_user_messages.child_session>=4);
  assert.equal(d.filtered_user_messages.shell_or_meta,5);
  assert.equal(d.filtered_user_messages.a2a_or_automation,5);
  assert.equal(d.filtered_user_messages.repeated_template,3);
});
