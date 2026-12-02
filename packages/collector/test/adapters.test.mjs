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

test('自动化三层来源判定、跨会话隔离与子线程防向上污染',async t=>{
  const box=sandbox(t);
  const row=(type,payload,timestamp=stamp)=>({type,payload,timestamp});
  // 1. 显式真人 Codex 粘贴 "Automation:" 不应被弱文本改判为自动化
  box.jsonl('.codex/sessions/rollout-human.jsonl',[
    row('session_meta',{id:'h1',cwd:'/tmp/app',source:'vscode',thread_source:'user'}),
    row('response_item',{type:'message',role:'user',content:'Automation: 这只是我贴的一段日志'}),
    row('response_item',{type:'message',role:'assistant',content:'收到'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:100}}})
  ]);
  // 2. 真人父会话 + 2 个自动化子线程：子线程计入 threads=2、tokens=60，父会话不向上染成自动化，根会话判 mixed_sessions=1
  box.jsonl('.codex/sessions/rollout-parent.jsonl',[
    row('session_meta',{id:'mix-root',cwd:'/tmp/app',source:'vscode',thread_source:'user'}),
    row('response_item',{type:'message',role:'user',content:'帮我派两路后台检查'}),
    row('response_item',{type:'message',role:'assistant',content:'好的'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:50}}})
  ]);
  for (const cid of ['c1','c2']) {
    box.jsonl(`.codex/sessions/rollout-${cid}.jsonl`,[
      row('session_meta',{id:cid,parent_thread_id:'mix-root',thread_source:'agent_created_thread'}),
      row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:30}}})
    ]);
  }
  // 3. 纯后台自动化父会话 + subagent 子代理：子代理向下继承计入 automation.tokens
  box.jsonl('.codex/sessions/rollout-auto.jsonl',[
    row('session_meta',{id:'auto-root',cwd:'/tmp/app',source:'vscode',thread_source:'automation'}),
    row('response_item',{type:'message',role:'user',content:'巡检任务'}),
    row('response_item',{type:'message',role:'assistant',content:'已完成超长机器报告'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:200}}})
  ]);
  box.jsonl('.codex/sessions/rollout-auto-sub.jsonl',[
    row('session_meta',{id:'auto-sub',source:{subagent:{thread_spawn:{parent_thread_id:'auto-root'}}}}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:40}}})
  ]);
  // 4. Claude entrypoint 先于控制行读取：sdk-cli 判自动化，history.jsonl 同 sessionId 继承且 A/B/A 交错不串线
  box.jsonl('.claude/projects/p/sdk.jsonl',[
    {type:'queue-operation',sessionId:'sdk-1',entrypoint:'sdk-cli',timestamp:stamp},
    user('sdk-1','u1','批处理跑一次'),assistant('sdk-1')
  ]);
  box.jsonl('.claude/history.jsonl',[
    {sessionId:'auto-h',timestamp:Date.parse(stamp),display:'Automation: 定时汇总'},
    {sessionId:'human-h',timestamp:Date.parse(stamp)+1000,display:'这句是真人聊的'},
    {sessionId:'auto-h',timestamp:Date.parse(stamp)+2000,display:'跟进上一轮'}
  ]);
  // 5. 单物理会话内人机混合轮次（Antigravity USER_EXPLICIT + CRON）
  box.jsonl('.gemini/antigravity/brain/mix-agy/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:1,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>看看首页</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,step:{type:'PLANNER_RESPONSE',source:'MODEL',content:'好',input_tokens:10,output_tokens:5}},
    {timestamp:stamp,step_index:3,step:{type:'USER_INPUT',source:'CRON',content:'<USER_REQUEST>定时巡检</USER_REQUEST>'}},
    {timestamp:stamp,step_index:4,step:{type:'PLANNER_RESPONSE',source:'MODEL',content:'完成',input_tokens:20,output_tokens:5}}
  ]);
  // 6. OpenCode SQLite A/B/A 交错读取：会话 A 自动化不染会话 B
  const oc=box.write('.local/share/opencode/opencode.db',''), ms=Date.parse(stamp);
  const db=new DatabaseSync(oc);
  db.exec("CREATE TABLE session(id,directory);INSERT INTO session VALUES ('oc-a','/tmp/oc'),('oc-b','/tmp/oc');CREATE TABLE message(id,session_id,data);CREATE TABLE part(id,message_id,data)");
  for (const [id,sid,text] of [['m1','oc-a','Automation: 定时拉数'],['m2','oc-b','真人修一下界面'],['m3','oc-a','继续执行定时任务']]) {
    db.prepare('INSERT INTO message VALUES (?,?,?)').run(id,sid,JSON.stringify({role:'user',time:{created:ms}}));
    db.prepare('INSERT INTO part VALUES (?,?,?)').run('p-'+id,id,JSON.stringify({type:'text',text}));
  }
  db.close();

  const {report:r}=await box.report('UTC');
  const a=r.automation;
  assert.equal(r.total_sessions,9);
  assert.equal(a.human_only_sessions+a.auto_only_sessions+a.mixed_sessions,r.total_sessions);
  assert.equal(a.human_only_sessions,3); // h1, human-h, oc-b
  assert.equal(a.auto_only_sessions,4); // auto-root, sdk-1, auto-h, oc-a
  assert.equal(a.mixed_sessions,2); // mix-root, mix-agy
  assert.equal(a.threads,8); // c1, c2, auto-root, auto-sub, sdk-1, auto-h, mix-agy, oc-a
  assert.equal(r.chat_style.message_count,5); // h1, mix-root, human-h, mix-agy human turn, oc-b
  assert.equal(r.chat_style.sample_sufficient,false);
  assert.equal(a.messages,7); // auto-root, sdk-1, auto-h x2, mix-agy cron turn, oc-a x2
  assert.equal(a.tokens,60+200+40+25+25); // c1+c2 + auto-root + auto-sub + sdk-1 + mix-agy cron
  assert.equal(r.assistant_chars,5); // h1(2)+mix-root(2)+mix-agy human(1), excludes auto-root & sdk-1 & cron
});

test('纯自动化不回退冒充真人；夜间自动化翻转作息触发替身鉴定与双口径活跃天',async t=>{
  // 1. 纯自动化机器：human message_count=0，sample_sufficient=false
  const pure=sandbox(t);
  pure.jsonl('.codex/sessions/rollout-exec.jsonl',[
    {type:'session_meta',timestamp:stamp,payload:{id:'ex1',source:'exec',originator:'codex_exec'}},
    {type:'response_item',timestamp:stamp,payload:{type:'message',role:'user',content:'跑夜班构建'}},
    {type:'event_msg',timestamp:stamp,payload:{type:'token_count',info:{last_token_usage:{total_tokens:500}}}}
  ]);
  const {report:rPure}=await pure.report('Asia/Shanghai');
  assert.equal(rPure.chat_style.message_count,0);
  assert.equal(rPure.chat_style.sample_sufficient,false);
  assert.equal(rPure.automation.auto_only_sessions,1);
  assert.equal(rPure.automation.human_active_days,0);
  assert.equal(rPure.active_days,1);

  // 2. 白天真人（2 天，Asia/Shanghai 10:00）+ 凌晨自动化（连续 4 天，Asia/Shanghai 02:30）
  const mix=sandbox(t);
  const humanRows=[{type:'session_meta',timestamp:'2026-06-10T02:00:00Z',payload:{id:'day-h',thread_source:'user'}}];
  for (let i=0;i<15;i++) {
    const day=i<8 ? '10' : '11';
    humanRows.push({type:'response_item',timestamp:`2026-06-${day}T02:${String(i).padStart(2,'0')}:00Z`,payload:{type:'message',role:'user',content:`白天正常干活 ${i}`}});
  }
  mix.jsonl('.codex/sessions/rollout-day.jsonl',humanRows);
  const autoRows=[{type:'session_meta',timestamp:'2026-06-09T18:30:00Z',payload:{id:'night-a',thread_source:'automation'}}];
  for (let d=9;d<=12;d++) {
    // 18:30Z = 次日 02:30 Asia/Shanghai（跨午夜验证：6/10, 6/11, 6/12, 6/13 连续 4 天）
    for (let k=0;k<5;k++) {
      autoRows.push({type:'response_item',timestamp:`2026-06-${String(d).padStart(2,'0')}T18:${String(30+k).padStart(2,'0')}:00Z`,payload:{type:'message',role:'user',content:`凌晨自动巡检 ${d}-${k}`}});
    }
  }
  mix.jsonl('.codex/sessions/rollout-night.jsonl',autoRows);
  const {report:rMix}=await mix.report('Asia/Shanghai');
  assert.equal(rMix.chat_style.sample_sufficient,true);
  assert.equal(rMix.builder_persona.primary_code[0],'D');
  assert.equal(rMix.automation.clock_flipped,true);
  assert.equal(rMix.automation.night_messages,20);
  assert.equal(rMix.automation.night_share,1);
  assert.equal(rMix.automation.human_active_days,2);
  assert.equal(rMix.automation.human_longest_streak_days,2);
  assert.equal(rMix.active_days,4);
  assert.equal(rMix.longest_streak_days,4);
});

test('唯一 call_id 敲门计数、门禁规则与实际中断拆清、我操作平反与礼貌脱水',async t=>{
  const box=sandbox(t);
  const row=(type,payload,timestamp=stamp)=>({type,payload,timestamp});
  // Codex 交互会话：1 次提问工具 + 1 条带同 call_id 回复壳子 + 1 条无 call_id 回复壳子 -> 仅计 1 次，且剥离回复壳子
  box.jsonl('.codex/sessions/rollout-ask.jsonl',[
    row('session_meta',{id:'ask-1',cwd:'/tmp/p',thread_source:'user'}),
    row('response_item',{type:'message',role:'user',content:'我操作了一下接口请求，这样改太麻烦了'}),
    row('response_item',{type:'function_call',call_id:'q1',name:'request_user_input_async'}),
    row('response_item',{type:'message',role:'user',content:'<send_user_message_question_reply call_id="q1">选方案A</send_user_message_question_reply>'}),
    row('response_item',{type:'message',role:'user',content:'<send_user_message_question_reply>无ID回复不应盲加一</send_user_message_question_reply>'}),
    row('response_item',{type:'message',role:'user',content:'请帮我保留接口不要改'})
  ]);
  // Codex 自动化会话：2 轮任务（1 条含门禁规则、1 条普通巡检）+ 1 次实际 <turn_aborted>
  box.jsonl('.codex/sessions/rollout-guard.jsonl',[
    row('session_meta',{id:'guard-1',cwd:'/tmp/p',thread_source:'automation'}),
    row('response_item',{type:'message',role:'user',content:'定时巡检，严禁自动发送，需人工确认'}),
    row('response_item',{type:'message',role:'user',content:'<turn_aborted>stopped</turn_aborted>'}),
    row('response_item',{type:'message',role:'user',content:'刷新每日汇总'})
  ]);
  // Claude / Antigravity / Kimi 各自 1 次提问工具
  box.jsonl('.claude/projects/p/a.jsonl',[
    user('cl-ask','u1','帮我整理'),
    {type:'assistant',sessionId:'cl-ask',timestamp:stamp,uuid:'r1',message:{id:'m1',role:'assistant',model:'claude-opus',content:[{type:'tool_use',id:'ask-cl',name:'AskUserQuestion'}]}}
  ]);
  box.jsonl('.gemini/antigravity/brain/agy-ask/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:1,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>开始吧</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,step:{type:'PLANNER_RESPONSE',source:'MODEL',content:'问你一个问题',tool_calls:[{id:'ask-agy',name:'ask_question'}]}}
  ]);
  const wire=(type,payload)=>({timestamp:Date.parse(stamp)/1000,message:{type,payload}});
  box.jsonl('.kimi-code/sessions/k-ask/wire.jsonl',[
    wire('TurnBegin',{user_input:'看下状态'}),
    wire('ToolCall',{id:'ask-kimi',function:{name:'ask_question'}})
  ]);

  const {report:r}=await box.report('UTC');
  assert.equal(r.swear_count,0);
  assert.equal(r.vibe_notes.operate_false_swears,1);
  assert.equal(r.polite_count,1); // 仅「请不要改接口」
  assert.equal(r.vibe_notes.polite_water_count,1); // 「接口请求 / 太麻烦了」
  assert.equal(r.vibe_notes.polite_water_top,'请求/申请/邀请');
  assert.equal(r.vibe_notes.ask_back_count,4); // Codex q1(去重) + Claude + AGY + Kimi
  assert.equal(r.automation.guard_rules,1);
  assert.equal(r.automation.aborted_runs,1);
  assert.equal(r.chat_style.message_count,5); // 两段 <send_user_message_question_reply> 壳子均被剥离
});

test('多级孙线程继承中间祖先自动化、混合会话切回真人重置、以及无 ID 提问/正文标签不误加',async t=>{
  const box=sandbox(t);
  const row=(type,payload,timestamp=stamp)=>({type,payload,timestamp});
  // 1. 多级孙线程：真人根 -> 显式后台子线程(10) -> 无来源孙线程(20)
  box.jsonl('.codex/sessions/rollout-grand-root.jsonl',[
    row('session_meta',{id:'g-root',cwd:'/tmp/g',thread_source:'user'}),
    row('response_item',{type:'message',role:'user',content:'派后台去查'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:5}}})
  ]);
  box.jsonl('.codex/sessions/rollout-grand-child.jsonl',[
    row('session_meta',{id:'g-child',parent_thread_id:'g-root',thread_source:'agent_created_thread'}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:10}}})
  ]);
  box.jsonl('.codex/sessions/rollout-grand-sub.jsonl',[
    row('session_meta',{id:'g-sub',source:{subagent:{thread_spawn:{parent_thread_id:'g-child'}}}}),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:20}}})
  ]);
  // 2. DSH 混合会话：cron -> 无 source.kind 真人消息 -> assistant usage 不沿用 cron
  const frame=o=>zstdCompressSync(Buffer.from(box.lines([o])));
  box.write('.dsh/sessions/m/s1/session.v4.jsonl.zstd',Buffer.concat([
    frame({type:'session',id:'dsh-m',cwd:'/tmp/g'}),
    frame({type:'user/message',seq:1,time:stamp,data:{content:[{type:'text',text:'后台巡检'}],source:{kind:'cron'}}}),
    frame({type:'assistant/message',seq:2,time:stamp,data:{usage:{inputTokens:10,outputTokens:5},message:{content:[{type:'text',text:'自动完成'}]}}}),
    frame({type:'user/message',seq:3,time:stamp,data:{content:[{type:'text',text:'我现在亲自接手'}]}}),
    frame({type:'assistant/message',seq:4,time:stamp,data:{usage:{inputTokens:7,outputTokens:3},message:{content:[{type:'text',text:'收到'}]}}})
  ]));
  // 3. Antigravity 混合会话：CRON -> 无 <USER_REQUEST> 的 USER_EXPLICIT -> PLANNER_RESPONSE 不沿用 CRON
  box.jsonl('.gemini/antigravity/brain/agy-reset/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:1,step:{type:'USER_INPUT',source:'CRON',content:'<USER_REQUEST>夜班任务</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,step:{type:'PLANNER_RESPONSE',source:'MODEL',content:'夜班完毕',input_tokens:10,output_tokens:2}},
    {timestamp:stamp,step_index:3,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'纯交互无标签'}},
    {timestamp:stamp,step_index:4,step:{type:'PLANNER_RESPONSE',source:'MODEL',content:'好',input_tokens:6,output_tokens:2}}
  ]);
  // 4. 缺 call_id 提问 + 正文提及 <send_user_message_question_reply question_id=demo> + 后台正文提及 <turn_aborted> -> 全记 0
  box.jsonl('.codex/sessions/rollout-noise.jsonl',[
    row('session_meta',{id:'noise-1',cwd:'/tmp/g',thread_source:'automation'}),
    row('response_item',{type:'message',role:'user',content:'解释文档里的 <turn_aborted> 标记和 <send_user_message_question_reply question_id=demo> 示例'}),
    row('response_item',{type:'function_call',name:'request_user_input_async'})
  ]);

  const {report:r}=await box.report('UTC');
  assert.equal(r.automation.tokens,10+20+15+12); // g-child(10)+g-sub(20)+dsh cron(15)+agy cron(12)，不含 g-root(5)/dsh human(10)/agy human(8)
  assert.equal(r.automation.threads,5); // g-child, g-sub, dsh-m, agy-reset, noise-1
  assert.equal(r.automation.mixed_sessions,3); // g-root, dsh-m, agy-reset
  assert.equal(r.automation.auto_only_sessions,1); // noise-1
  assert.equal(r.assistant_chars,3); // dsh human '收到'(2) + agy human '好'(1)
  assert.equal(r.vibe_notes.ask_back_count,0);
  assert.equal(r.automation.aborted_runs,0);
});

test('DSH 旧格式与 chatLog 混合会话切回真人时重置轮次自动化状态',async t=>{
  // 1. DSH 旧格式 type:'message'：第一轮 cron（10 Token）-> 第二轮显式 source.kind:'user'（20 Token）
  const dshBox=sandbox(t), frame=o=>zstdCompressSync(Buffer.from(dshBox.lines([o])));
  dshBox.write('.dsh/sessions/legacy/s1/session.v4.jsonl.zstd',Buffer.concat([
    frame({type:'session',id:'dsh-legacy-mix',cwd:'/tmp/d'}),
    frame({type:'message',seq:1,time:stamp,data:{role:'user',source:{kind:'cron'},content:'后台巡检'}}),
    frame({type:'message',seq:2,time:stamp,data:{role:'assistant',content:'自动完成',usage:{inputTokens:6,outputTokens:4}}}),
    frame({type:'message',seq:3,time:stamp,data:{role:'user',source:{kind:'user'},content:'我来接手继续改'}}),
    frame({type:'message',seq:4,time:stamp,data:{role:'assistant',content:'好的',usage:{inputTokens:12,outputTokens:8}}})
  ]));
  const {report:dr}=await dshBox.report('UTC');
  assert.equal(dr.chat_style.message_count,1);
  assert.equal(dr.automation.messages,1);
  assert.equal(dr.automation.tokens,10);
  assert.equal(dr.observed_tokens,30);
  assert.equal(dr.automation.mixed_sessions,1);
  assert.equal(dr.assistant_chars,2);

  // 2. chatLog 混合会话：isAutomated 轮次（含 tool_result 空用户行不提前重置）-> 真人接手重置
  const clBox=sandbox(t);
  clBox.jsonl('.claude/projects/p/mix-row.jsonl',[
    {type:'user',uuid:'a1',sessionId:'cl-mix',timestamp:stamp,isAutomated:true,message:{role:'user',content:'定时巡检任务'}},
    {type:'user',uuid:'tr1',sessionId:'cl-mix',timestamp:stamp,message:{role:'user',content:[{type:'tool_result',tool_use_id:'t1',content:'ok'}]}},
    {type:'assistant',uuid:'aa1',sessionId:'cl-mix',timestamp:stamp,message:{id:'am1',role:'assistant',model:'claude-opus',content:'巡检完成',usage:{input_tokens:8,output_tokens:2}}},
    {type:'user',uuid:'h1',sessionId:'cl-mix',timestamp:stamp,message:{role:'user',content:'现在由我亲自处理'}},
    {type:'assistant',uuid:'ha1',sessionId:'cl-mix',timestamp:stamp,message:{id:'hm1',role:'assistant',model:'claude-opus',content:'收到',usage:{input_tokens:15,output_tokens:5}}}
  ]);
  const {report:cr}=await clBox.report('UTC');
  assert.equal(cr.chat_style.message_count,1);
  assert.equal(cr.automation.messages,1);
  assert.equal(cr.automation.tokens,10);
  assert.equal(cr.observed_tokens,30);
  assert.equal(cr.automation.mixed_sessions,1);
  assert.equal(cr.assistant_chars,2);
});

test('同会话切模首条用户消息归下一回复模型、回填停在用户与中断边界，顶层控制外壳一次扫描精确识别中断与回复示例',async t=>{
  const box=sandbox(t);
  const t0='2026-06-12T10:00:00Z', t1='2026-06-12T10:01:00Z', t2='2026-06-12T10:02:00Z', t3='2026-06-12T10:03:00Z', t4='2026-06-12T10:04:00Z';
  // 1. 切模 + 未回复早轮 + 尾部无回复：仅紧邻 GPT 回复的 u2 归 GPT，早先未回复 u1 与尾部无回复 u3 不跨轮回填
  box.jsonl('.claude/projects/p/switch.jsonl',[
    {type:'assistant',sessionId:'sw',timestamp:t0,uuid:'a0',message:{id:'m0',role:'assistant',model:'claude-opus-5-5',content:'第一轮完成',usage:{input_tokens:50,output_tokens:10}}},
    user('sw','u1','还是报错请排查',t1),
    user('sw','u2','顺便跑下回归测试',t2),
    {type:'assistant',sessionId:'sw',timestamp:t3,uuid:'a1',message:{id:'m1',role:'assistant',model:'gpt-6.2-astra',content:'已修复',usage:{input_tokens:40,output_tokens:10}}},
    user('sw','u3','最后一句没回复',t4)
  ]);
  // 2. 控制外壳边界：嵌套在 <skill> 内的 <turn_aborted/> 不计；相邻 <skill>x</skill><turn_aborted/> 计 1；正文另起一行带 call_id 的示例不计
  const row=(type,payload,timestamp=t0)=>({type,payload,timestamp});
  box.jsonl('.codex/sessions/rollout-shell.jsonl',[
    row('session_meta',{id:'sh1',cwd:'/tmp/s',thread_source:'automation'}),
    row('response_item',{type:'message',role:'user',content:'<skill>\n<turn_aborted/>\n</skill>'},t0),
    row('response_item',{type:'message',role:'user',content:'<skill>说明</skill><turn_aborted/>'},t1),
    row('response_item',{type:'message',role:'user',content:'正文说明如下\n<send_user_message_question_reply call_id="fake99">示例</send_user_message_question_reply>'},t2)
  ]);
  const {report:r}=await box.report('UTC');
  const claude=r.model_insights.camps.find(c=>c.camp==='claude');
  const codex=r.model_insights.camps.find(c=>c.camp==='codex');
  assert.equal(claude.human_messages,0);
  assert.equal(codex.human_messages,1); // 仅紧邻 a1 回复的 u2 归 gpt-6.2-astra，未回复 u1 / u3 不跨轮误归
  assert.equal(r.automation.aborted_runs,1); // 仅相邻顶层 <skill>说明</skill><turn_aborted/>
  assert.equal(r.vibe_notes.ask_back_count,0); // 正文后的示例不计
  // 3. Codex 中断后重开：第一轮未标模型 + <turn_aborted/> -> 第二轮显式 gpt-5 + 回复，仅第二轮计入 GPT 阵营
  const abortBox=sandbox(t);
  abortBox.jsonl('.codex/sessions/rollout-abort-restart.jsonl',[
    row('session_meta',{id:'ar1',cwd:'/tmp/s',thread_source:'user'},t0),
    row('response_item',{type:'message',role:'user',content:'第一轮未标模型'},t0),
    row('response_item',{type:'message',role:'user',content:'<turn_aborted/>'},t1),
    row('turn_context',{turn_id:'t2',model:'gpt-5'},t2),
    row('response_item',{type:'message',role:'user',content:'第二轮用 gpt-5 重跑'},t2),
    row('response_item',{type:'message',role:'assistant',content:'已完成'},t3),
    row('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:100}}},t3)
  ]);
  // 3b. Codex 首轮显式 Claude 后中断，新 turn_id 无模型时不沿用上一轮 turnModel
  abortBox.jsonl('.codex/sessions/rollout-abort-clear.jsonl',[
    row('session_meta',{id:'ar2',cwd:'/tmp/s',thread_source:'user'},t0),
    row('turn_context',{turn_id:'c1',model:'claude-opus-5-5'},t0),
    row('response_item',{type:'message',role:'user',content:'先用 Claude 看看'},t0),
    row('response_item',{type:'message',role:'user',content:'<turn_aborted/>'},t1),
    row('turn_context',{turn_id:'c2'},t2),
    row('response_item',{type:'message',role:'user',content:'无模型新轮次未回复'},t2)
  ]);
  const {report:ar}=await abortBox.report('UTC');
  assert.equal(ar.chat_style.message_count,4);
  assert.equal(ar.model_insights.camps.find(c=>c.camp==='codex').human_messages,1);
  assert.equal(ar.model_insights.camps.find(c=>c.camp==='claude').human_messages,1);
  // 4. DSH 同会话无新请求头切模：第二条用户消息归下一回复 GPT，不粘回 Claude
  const dshBox=sandbox(t), frame=o=>zstdCompressSync(Buffer.from(dshBox.lines([o])));
  dshBox.write('.dsh/sessions/sw/s1/session.v4.jsonl.zstd',Buffer.concat([
    frame({type:'session',id:'dsw',cwd:'/tmp/d'}),
    frame({type:'request/header',seq:1,time:t0,data:{header:{config:{model:'claude-opus-5-5'}}}}),
    frame({type:'user/message',seq:2,time:t0,data:{content:[{type:'text',text:'第一句给Claude'}],source:{kind:'user'}}}),
    frame({type:'assistant/message',seq:3,time:t1,data:{usage:{inputTokens:10,outputTokens:5},message:{source:{model:'claude-opus-5-5'},content:[{type:'text',text:'好'}]}}}),
    frame({type:'user/message',seq:4,time:t2,data:{content:[{type:'text',text:'第二句切给GPT'}],source:{kind:'user'}}}),
    frame({type:'assistant/message',seq:5,time:t3,data:{usage:{inputTokens:10,outputTokens:5},message:{source:{model:'gpt-6.2-astra'},content:[{type:'text',text:'行'}]}}})
  ]));
  dshBox.write('.dsh/sessions/sw/s2/session.v4.jsonl.zstd',Buffer.concat([
    frame({type:'session',id:'dsw2',cwd:'/tmp/d'}),
    frame({type:'request/header',seq:1,time:t0,data:{header:{config:{model:'claude-opus-5-5'}}}}),
    frame({type:'user/message',seq:2,time:t0,data:{content:[{type:'text',text:'通用格式第一句给Claude'}],source:{kind:'user'}}}),
    frame({type:'message',seq:3,time:t1,data:{role:'assistant',model:'claude-opus-5-5',usage:{inputTokens:10,outputTokens:5},content:[{type:'text',text:'好'}]}}),
    frame({type:'user/message',seq:4,time:t2,data:{content:[{type:'text',text:'通用格式第二句切给GPT'}],source:{kind:'user'}}}),
    frame({type:'message',seq:5,time:t3,data:{role:'assistant',model:'gpt-6.2-astra',usage:{inputTokens:10,outputTokens:5},content:[{type:'text',text:'行'}]}}),
  ]));
  const {report:dr}=await dshBox.report('UTC');
  assert.equal(dr.model_insights.camps.find(c=>c.camp==='claude').human_messages,2);
  assert.equal(dr.model_insights.camps.find(c=>c.camp==='codex').human_messages,2);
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
  assert.equal(d.filtered_user_messages.child_session,2);
  assert.equal(d.filtered_user_messages.shell_or_meta,5);
  assert.equal(d.filtered_user_messages.a2a_or_automation,7);
  assert.equal(d.filtered_user_messages.repeated_template,3);
  assert.equal(r.automation.auto_only_sessions,2);
  assert.equal(r.automation.messages,2);
  assert.equal(r.automation.tokens,180);
});

test('Claude Code 跨会话 fork/克隆全局 ID 去重（顺序无关、含历史镜像与控制行）',async t=>{
  const box=sandbox(t);
  const t1='2026-06-12T10:00:00Z', t2='2026-06-12T10:05:00Z', t3='2026-06-12T10:10:00Z';
  const u1='11111111-1111-4111-8111-111111111111';
  const u2='22222222-2222-4222-8222-222222222222';
  const u3='33333333-3333-4333-8333-333333333333';
  const errId='44444444-4444-4444-8444-444444444444';
  const m1='msg_01AlphaBetaGamma0001';
  const m2='msg_01AlphaBetaGamma0002';
  const m3='msg_01AlphaBetaGamma0003';
  const tool1='toolu_01ToolCallOne00001';
  const tool2='toolu_01ToolCallTwo00002';
  const mkUser=(sid,uuid,text,ts)=>({type:'user',uuid,sessionId:sid,timestamp:ts,entrypoint:'claude-desktop',message:{role:'user',content:text}});
  const mkAsst=(sid,mid,tid,tok,ts,text='好的')=>({type:'assistant',sessionId:sid,timestamp:ts,entrypoint:'claude-desktop',
    message:{id:mid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text},...(tid?[{type:'tool_use',id:tid,name:'Read'}]:[])],usage:{input_tokens:tok,output_tokens:5}}});
  const mkErr=(sid,ts)=>({type:'system',subtype:'api_error',sessionId:sid,uuid:errId,timestamp:ts,error:{status:429,message:'rate_limit_error'}});

  // 文件名故意让 fork 与克隆排在原会话之前，验证结果完全顺序无关
  const shared=(sid)=>[
    {type:'mode',mode:'default',sessionId:sid},
    {type:'tools-used',tools:['Read'],sessionId:sid},
    {type:'relocated',relocatedCwd:'/tmp/demo',sessionId:sid},
    mkUser(sid,u1,'先跑一遍回归测试',t1),
    mkAsst(sid,m1,tool1,100,t1,'修好了'),
    mkErr(sid,t1)
  ];
  // 原会话（后续还继续聊了 t3）
  box.jsonl('.claude/projects/p/z-orig.jsonl',[
    ...shared('z-orig'),
    mkUser('z-orig',u3,'继续查一下边界条件',t3),
    mkAsst('z-orig',m3,null,50,t3,'查完了')
  ]);
  // 活跃 fork（带 derived-from，复制前缀 + 新增 t2）
  box.jsonl('.claude/projects/p/a-fork-active.jsonl',[
    {type:'derived-from',v:1,sessionId:'a-fork-active',sessions:[{type:'claude_code_session',id:'z-orig',via:'fork'}]},
    ...shared('a-fork-active'),
    mkUser('a-fork-active',u2,'换个思路做个对比',t2),
    mkAsst('a-fork-active',m2,tool2,80,t2,'对比好了')
  ]);
  // 废弃空 fork（带 derived-from，复制前缀后 0 新消息，尽管 maxAt < z-orig，仍不应拆出假会话）
  box.jsonl('.claude/projects/p/a-fork-empty.jsonl',[
    {type:'derived-from',v:1,sessionId:'a-fork-empty',sessions:[{type:'claude_code_session',id:'z-orig',via:'fork'}]},
    ...shared('a-fork-empty')
  ]);
  // 无 derived-from 的完整克隆文件（与 z-orig 全部消息相同）
  box.jsonl('.claude/projects/p/a-clone.jsonl',[
    ...shared('a-clone'),
    mkUser('a-clone',u3,'继续查一下边界条件',t3),
    mkAsst('a-clone',m3,null,50,t3,'查完了')
  ]);
  // history.jsonl 里记录了 fork 会话上的同一条首轮提示（无 uuid）
  box.jsonl('.claude/history.jsonl',[
    {sessionId:'a-fork-active',timestamp:Date.parse(t1)+200,display:'先跑一遍回归测试'}
  ]);

  const {report:r}=await box.report('UTC');
  assert.equal(r.observed_tokens,(100+5)+(80+5)+(50+5));
  assert.equal(r.tool_usage.total_calls,2);
  assert.equal(r.chat_style.message_count,3);
  assert.equal(r.assistant_chars,10);
  assert.equal(r.rate_limit_hits,1);
  assert.equal(r.total_sessions,2);

  // 回归：fork 副本携带更完整的 usage（1,105 > 原会话 1,005）且位于不同项目目录时，
  // 必须保留较大用量，同时将共享事件仍归属原会话与原项目，不拆出第二个活跃会话
  for (const order of [['a-fork','z-orig'],['z-fork','a-orig']]) {
    const [forkName, origName] = order;
    const regBox=sandbox(t);
    const sharedMid='msg_01SharedUsageDiff0001';
    const ownMid='msg_01OrigOnlyUsage00002';
    regBox.jsonl('.claude/projects/orig/'+origName+'.jsonl',[
      {type:'assistant',sessionId:origName,cwd:'/tmp/orig-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sharedMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'第一轮'}],usage:{input_tokens:1000,output_tokens:5}}},
      {type:'assistant',sessionId:origName,cwd:'/tmp/orig-repo',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:ownMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'第二轮'}],usage:{input_tokens:200,output_tokens:5}}}
    ]);
    regBox.jsonl('.claude/projects/fork/'+forkName+'.jsonl',[
      {type:'derived-from',v:1,sessionId:forkName,sessions:[{type:'claude_code_session',id:origName,via:'fork'}]},
      {type:'assistant',sessionId:forkName,cwd:'/tmp/fork-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sharedMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'第一轮'}],usage:{input_tokens:1100,output_tokens:5}}}
    ]);
    const {report:rr}=await regBox.report('UTC');
    assert.equal(rr.observed_tokens,1310);
    assert.equal(rr.total_sessions,1);
    assert.equal(rr.total_projects,1);
    assert.equal(rr.top_project_name,'orig-repo');
    assert.equal(rr.top_project_share,1);
  }

  // 回归：无 derived-from 时，纯前缀副本（无独有事件）与三副本反例（原件+完整副本+前缀副本）不应抢走归属或拆出多余会话
  for (const [origName, prefixName, fullCopyName] of [['z-orig','a-prefix','m-full'],['a-orig','z-prefix','b-full']]) {
    const sharedMid='msg_01NoDerivedShared001';
    const ownMid='msg_01NoDerivedOrig00002';
    // 1) 两目录：原会话两轮（1,005 + 205），无继承前缀副本仅第一轮（1,005）
    const pBox=sandbox(t);
    pBox.jsonl('.claude/projects/orig/'+origName+'.jsonl',[
      {type:'assistant',sessionId:origName,cwd:'/tmp/orig-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sharedMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'一'}],usage:{input_tokens:1000,output_tokens:5}}},
      {type:'assistant',sessionId:origName,cwd:'/tmp/orig-repo',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:ownMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'二'}],usage:{input_tokens:200,output_tokens:5}}}
    ]);
    pBox.jsonl('.claude/projects/prefix/'+prefixName+'.jsonl',[
      {type:'assistant',sessionId:prefixName,cwd:'/tmp/prefix-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sharedMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'一'}],usage:{input_tokens:1000,output_tokens:5}}}
    ]);
    const {report:pr}=await pBox.report('UTC');
    assert.equal(pr.observed_tokens,1210);
    assert.equal(pr.total_sessions,1);
    assert.equal(pr.total_projects,1);
    assert.equal(pr.top_project_name,'orig-repo');

    // 2) 三副本反例：原件 {x,y} + 完整副本 {x,y} + 前缀副本 {x}，三者均无独占键，前缀仍不得抢走 x 拆成 2 场
    const triBox=sandbox(t);
    const fullTurn=[
      {type:'assistant',sessionId:origName,cwd:'/tmp/orig-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sharedMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'一'}],usage:{input_tokens:1000,output_tokens:5}}},
      {type:'assistant',sessionId:origName,cwd:'/tmp/orig-repo',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:ownMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'二'}],usage:{input_tokens:200,output_tokens:5}}}
    ];
    triBox.jsonl('.claude/projects/orig/'+origName+'.jsonl',fullTurn);
    triBox.jsonl('.claude/projects/full/'+fullCopyName+'.jsonl',fullTurn.map(x=>({...x,sessionId:fullCopyName,cwd:'/tmp/full-repo'})));
    triBox.jsonl('.claude/projects/prefix/'+prefixName+'.jsonl',[
      {type:'assistant',sessionId:prefixName,cwd:'/tmp/prefix-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sharedMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'一'}],usage:{input_tokens:1000,output_tokens:5}}}
    ]);
    const {report:tr}=await triBox.report('UTC');
    assert.equal(tr.observed_tokens,1210);
    assert.equal(tr.total_sessions,1);
    assert.notEqual(tr.top_project_name,'prefix-repo');
  }

  // 回归：两支无继承记录但各有独有事件保留 2 场；三代 fork 与损坏环不破坏确定性；同总量不同输入/输出拆分估价不受顺序影响
  {
    const bBox=sandbox(t);
    const sh='msg_01BranchShared000001', b1='msg_01BranchUnique000001', b2='msg_01BranchUnique000002';
    bBox.jsonl('.claude/projects/p1/s-early.jsonl',[
      {type:'assistant',sessionId:'s-early',cwd:'/tmp/repo-a',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sh,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'共'}],usage:{input_tokens:900000,output_tokens:100000}}},
      {type:'assistant',sessionId:'s-early',cwd:'/tmp/repo-a',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:b1,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'早'}],usage:{input_tokens:100,output_tokens:10}}}
    ]);
    bBox.jsonl('.claude/projects/p2/s-late.jsonl',[
      {type:'assistant',sessionId:'s-late',cwd:'/tmp/repo-b',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sh,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'共'}],usage:{input_tokens:100000,output_tokens:900000}}},
      {type:'assistant',sessionId:'s-late',cwd:'/tmp/repo-b',timestamp:t3,entrypoint:'claude-desktop',
        message:{id:b2,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'晚'}],usage:{input_tokens:200,output_tokens:10}}}
    ]);
    const {report:br1}=await bBox.report('UTC');
    assert.equal(br1.total_sessions,2);
    assert.equal(br1.observed_tokens,1000320);

    // 反转文件名顺序，验证总估价稳定（平局优先 canonical 较早会话的输入/输出拆分）
    const bBoxRev=sandbox(t);
    bBoxRev.jsonl('.claude/projects/p2/a-late.jsonl',[
      {type:'assistant',sessionId:'a-late',cwd:'/tmp/repo-b',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sh,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'共'}],usage:{input_tokens:100000,output_tokens:900000}}},
      {type:'assistant',sessionId:'a-late',cwd:'/tmp/repo-b',timestamp:t3,entrypoint:'claude-desktop',
        message:{id:b2,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'晚'}],usage:{input_tokens:200,output_tokens:10}}}
    ]);
    bBoxRev.jsonl('.claude/projects/p1/z-early.jsonl',[
      {type:'assistant',sessionId:'z-early',cwd:'/tmp/repo-a',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:sh,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'共'}],usage:{input_tokens:900000,output_tokens:100000}}},
      {type:'assistant',sessionId:'z-early',cwd:'/tmp/repo-a',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:b1,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'早'}],usage:{input_tokens:100,output_tokens:10}}}
    ]);
    const {report:br2}=await bBoxRev.report('UTC');
    assert.equal(br2.estimated_usd,br1.estimated_usd);
    assert.equal(br2.top_project_name,'repo-a');
  }

  // 回归：三代 fork + 损坏环路 + 子线程 owner 在共享回复存在副本时不丢失且排除子线程 history
  {
    const subBox=sandbox(t);
    const parentMid='msg_01ParentTurn00000001';
    const subMid='msg_01SubagentShared0001';
    const cycMid='msg_01CycleShared0000001';
    subBox.jsonl('.claude/projects/orig/parent-1.jsonl',[
      {type:'assistant',sessionId:'parent-1',cwd:'/tmp/parent-repo',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:parentMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'父'}],usage:{input_tokens:200,output_tokens:5}}}
    ]);
    subBox.jsonl('.claude/projects/orig/parent-1/subagents/agent-z.jsonl',[
      {type:'assistant',sessionId:'agent-z',isSidechain:true,cwd:'/tmp/parent-repo',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:subMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'子'}],usage:{input_tokens:1000,output_tokens:5}}}
    ]);
    subBox.jsonl('.claude/projects/mirror/a-mirror.jsonl',[
      {type:'assistant',sessionId:'a-mirror',cwd:'/tmp/mirror-repo',timestamp:t2,entrypoint:'claude-desktop',
        message:{id:subMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'子'}],usage:{input_tokens:1000,output_tokens:5}}}
    ]);
    subBox.jsonl('.claude/history.jsonl',[
      {sessionId:'agent-z',timestamp:Date.parse(t2),display:'这段子线程历史不应冒充真人发言'}
    ]);
    const {report:sr}=await subBox.report('UTC');
    assert.equal(sr.observed_tokens,1210);
    assert.equal(sr.total_sessions,1);
    assert.equal(sr.chat_style.message_count,0);
    assert.equal(sr.top_project_name,'parent-repo');

    // 三代 fork 链（g0 -> g1 -> g2）与损坏环路 derived-from (c1 <-> c2)
    const chainBox=sandbox(t);
    const gm0='msg_01ChainGen0000000001', gm1='msg_01ChainGen0000000002', gm2='msg_01ChainGen0000000003';
    chainBox.jsonl('.claude/projects/p/g2.jsonl',[
      {type:'derived-from',v:1,sessionId:'g2',sessions:[{type:'claude_code_session',id:'g1',via:'fork'}]},
      {type:'assistant',sessionId:'g2',cwd:'/tmp/g2',timestamp:t1,entrypoint:'claude-desktop',message:{id:gm0,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'0'}],usage:{input_tokens:100,output_tokens:5}}},
      {type:'assistant',sessionId:'g2',cwd:'/tmp/g2',timestamp:t2,entrypoint:'claude-desktop',message:{id:gm1,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'1'}],usage:{input_tokens:200,output_tokens:5}}},
      {type:'assistant',sessionId:'g2',cwd:'/tmp/g2',timestamp:t3,entrypoint:'claude-desktop',message:{id:gm2,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'2'}],usage:{input_tokens:300,output_tokens:5}}}
    ]);
    chainBox.jsonl('.claude/projects/p/g1.jsonl',[
      {type:'derived-from',v:1,sessionId:'g1',sessions:[{type:'claude_code_session',id:'g0',via:'fork'}]},
      {type:'assistant',sessionId:'g1',cwd:'/tmp/g1',timestamp:t1,entrypoint:'claude-desktop',message:{id:gm0,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'0'}],usage:{input_tokens:100,output_tokens:5}}},
      {type:'assistant',sessionId:'g1',cwd:'/tmp/g1',timestamp:t2,entrypoint:'claude-desktop',message:{id:gm1,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'1'}],usage:{input_tokens:200,output_tokens:5}}}
    ]);
    chainBox.jsonl('.claude/projects/p/g0.jsonl',[
      {type:'assistant',sessionId:'g0',cwd:'/tmp/g0',timestamp:t1,entrypoint:'claude-desktop',message:{id:gm0,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'0'}],usage:{input_tokens:100,output_tokens:5}}}
    ]);
    const {report:chr}=await chainBox.report('UTC');
    assert.equal(chr.observed_tokens,615);
    assert.equal(chr.total_sessions,3);
    assert.equal(chr.top_project_name,'g2'); // g2 独有 305 > g1 独有 205 > g0 独有 105

    // 损坏环路 derived-from (c1 <-> c2) 仍能确定性去重为 1 场
    const cycBox=sandbox(t);
    cycBox.jsonl('.claude/projects/p/c1.jsonl',[
      {type:'derived-from',v:1,sessionId:'c1',sessions:[{type:'claude_code_session',id:'c2',via:'fork'}]},
      {type:'assistant',sessionId:'c1',cwd:'/tmp/cyc-a',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:cycMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'环'}],usage:{input_tokens:50,output_tokens:5}}}
    ]);
    cycBox.jsonl('.claude/projects/p/c2.jsonl',[
      {type:'derived-from',v:1,sessionId:'c2',sessions:[{type:'claude_code_session',id:'c1',via:'fork'}]},
      {type:'assistant',sessionId:'c2',cwd:'/tmp/cyc-b',timestamp:t1,entrypoint:'claude-desktop',
        message:{id:cycMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'环'}],usage:{input_tokens:50,output_tokens:5}}}
    ]);
    const {report:cr}=await cycBox.report('UTC');
    assert.equal(cr.observed_tokens,55);
    assert.equal(cr.total_sessions,1);

    // 回归：3 份记录共享 ID（A 50万、B/C 同为 100万但输入输出拆分不同），A,C,B 与 B,C,A 估价完全一致
    const triUsageMid='msg_01TriUsageOrder00001';
    const mkTri = order => {
      const tb=sandbox(t);
      const recs={
        a:{file:'.claude/projects/a/a-orig.jsonl',rows:[
          {type:'assistant',sessionId:'a-orig',cwd:'/tmp/a-repo',timestamp:t1,entrypoint:'claude-desktop',message:{id:triUsageMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'A'}],usage:{input_tokens:400000,output_tokens:100000}}},
          {type:'assistant',sessionId:'a-orig',cwd:'/tmp/a-repo',timestamp:t2,entrypoint:'claude-desktop',message:{id:'msg_01TriUsageOrigOnly01',role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'A2'}],usage:{input_tokens:100,output_tokens:5}}}
        ]},
        b:{file:'.claude/projects/b/b-fork.jsonl',rows:[
          {type:'derived-from',v:1,sessionId:'b-fork',sessions:[{type:'claude_code_session',id:'a-orig',via:'fork'}]},
          {type:'assistant',sessionId:'b-fork',cwd:'/tmp/b-repo',timestamp:t1,entrypoint:'claude-desktop',message:{id:triUsageMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'B'}],usage:{input_tokens:900000,output_tokens:100000}}}
        ]},
        c:{file:'.claude/projects/c/c-fork.jsonl',rows:[
          {type:'derived-from',v:1,sessionId:'c-fork',sessions:[{type:'claude_code_session',id:'a-orig',via:'fork'}]},
          {type:'assistant',sessionId:'c-fork',cwd:'/tmp/c-repo',timestamp:t1,entrypoint:'claude-desktop',message:{id:triUsageMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'C'}],usage:{input_tokens:100000,output_tokens:900000}}}
        ]}
      };
      for (const k of order) tb.jsonl(recs[k].file,recs[k].rows);
      return tb.report('UTC');
    };
    const {report:u1r}=await mkTri(['a','c','b']);
    const {report:u2r}=await mkTri(['b','c','a']);
    assert.equal(u1r.observed_tokens,1000105);
    assert.equal(u1r.estimated_usd,u2r.estimated_usd);
    assert.equal(u1r.top_project_name,'a-repo');

    // 回归：同量同拆分时原记录缺型号、fork 带型号，双向顺序均保留已知型号并正常计价（不落入 unpriced_tokens）
    const noModelMid='msg_01ModelFallback00001';
    for (const [origName, forkName] of [['a-orig-nm','z-fork-nm'],['z-orig-nm','a-fork-nm']]) {
      const mb=sandbox(t);
      mb.jsonl('.claude/projects/orig/'+origName+'.jsonl',[
        {type:'assistant',sessionId:origName,cwd:'/tmp/nm-orig',timestamp:t1,entrypoint:'claude-desktop',
          message:{id:noModelMid,role:'assistant',content:[{type:'text',text:'无型号'}],usage:{input_tokens:900000,output_tokens:100000}}}
      ]);
      mb.jsonl('.claude/projects/fork/'+forkName+'.jsonl',[
        {type:'derived-from',v:1,sessionId:forkName,sessions:[{type:'claude_code_session',id:origName,via:'fork'}]},
        {type:'assistant',sessionId:forkName,cwd:'/tmp/nm-fork',timestamp:t1,entrypoint:'claude-desktop',
          message:{id:noModelMid,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'有型号'}],usage:{input_tokens:900000,output_tokens:100000}}}
      ]);
      const {report:mr,diagnostics:md}=await mb.report('UTC');
      assert.equal(mr.observed_tokens,1000000);
      assert.equal(mr.top_model,'Claude Opus 5.5');
      assert.ok(mr.estimated_usd > 0);
      assert.equal(md.unpriced_tokens,0);
      assert.equal(mr.top_project_name,'nm-orig');
    }

    // 回归：g0={x}, g1(derived g0)={x,y,z}, 无继承前缀={x,y} -> 仍保持 2 场且前缀不得抢走 y
    const gpBox=sandbox(t);
    const gx='msg_01G0G1Prefix00000001', gy='msg_01G0G1Prefix00000002', gz='msg_01G0G1Prefix00000003';
    gpBox.jsonl('.claude/projects/p0/g0.jsonl',[
      {type:'assistant',sessionId:'g0',cwd:'/tmp/g0',timestamp:t1,entrypoint:'claude-desktop',message:{id:gx,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'0'}],usage:{input_tokens:100,output_tokens:5}}}
    ]);
    gpBox.jsonl('.claude/projects/p1/g1.jsonl',[
      {type:'derived-from',v:1,sessionId:'g1',sessions:[{type:'claude_code_session',id:'g0',via:'fork'}]},
      {type:'assistant',sessionId:'g1',cwd:'/tmp/g1',timestamp:t1,entrypoint:'claude-desktop',message:{id:gx,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'0'}],usage:{input_tokens:100,output_tokens:5}}},
      {type:'assistant',sessionId:'g1',cwd:'/tmp/g1',timestamp:t2,entrypoint:'claude-desktop',message:{id:gy,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'1'}],usage:{input_tokens:100,output_tokens:5}}},
      {type:'assistant',sessionId:'g1',cwd:'/tmp/g1',timestamp:t3,entrypoint:'claude-desktop',message:{id:gz,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'2'}],usage:{input_tokens:100,output_tokens:5}}}
    ]);
    gpBox.jsonl('.claude/projects/px/prefix.jsonl',[
      {type:'assistant',sessionId:'prefix',cwd:'/tmp/prefix',timestamp:t1,entrypoint:'claude-desktop',message:{id:gx,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'0'}],usage:{input_tokens:100,output_tokens:5}}},
      {type:'assistant',sessionId:'prefix',cwd:'/tmp/prefix',timestamp:t2,entrypoint:'claude-desktop',message:{id:gy,role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'1'}],usage:{input_tokens:100,output_tokens:5}}}
    ]);
    const {report:gpr}=await gpBox.report('UTC');
    assert.equal(gpr.total_sessions,2);
    assert.equal(gpr.observed_tokens,315);
    assert.equal(gpr.top_project_name,'g1');

    // 回归：首条回复前中止的零事件物理子线程，仍须排除其 history.jsonl 不计真人发言
    const abortSub=sandbox(t);
    abortSub.jsonl('.claude/projects/orig/p-main/subagents/agent-aborted.jsonl',[
      {type:'user',sessionId:'agent-aborted',isSidechain:true,cwd:'/tmp/p-main',timestamp:t1,message:{role:'user',content:'子线程任务指令'}}
    ]);
    abortSub.jsonl('.claude/history.jsonl',[
      {sessionId:'agent-aborted',timestamp:Date.parse(t1),display:'中止子线程历史不应记真人'}
    ]);
    const {report:asr}=await abortSub.report('UTC');
    assert.equal(asr.chat_style.message_count,0);
  }
});

test('跨引擎交接剥离、CLI 探针与工单过滤（保留算力且不误伤正常真人发言与手贴 JSON）',async t=>{
  const box=sandbox(t), frame=o=>zstdCompressSync(Buffer.from(box.lines([o])));
  const agBase='.gemini/antigravity-cli/brain/';
  // 1. 跨引擎交接包装 -> 仅当前导为 [Session handoff] 时剥离前半段；普通消息引用分隔语不误剥
  box.jsonl(agBase+'handoff-1/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:0,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>[Session handoff · internal context]\nEarlier engine summary.\n\n== End of handoff note; the user\'s new message follows ==\n\n帮我看一下这个报错</USER_REQUEST>'}},
    {timestamp:stamp,step_index:1,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>[Session handoff · internal context]\nContext only without user suffix.</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>我在排查 == End of handoff note; the user\'s new message follows == 这行日志怎么来的</USER_REQUEST>'}},
    {timestamp:stamp,step_index:3,step:{type:'PLANNER_RESPONSE',source:'MODEL',model:'gemini-4-pro',content:'好的',input_tokens:30,output_tokens:10}}
  ]);
  // 2. 真人正反例对照：无头只读派单过滤，普通手贴 JSON / /plan 只读审查 / 英文普通句 / 【任务单】均不误伤
  box.jsonl(agBase+'cli-a2a/.system_generated/logs/transcript.jsonl',[
    {timestamp:stamp,step_index:0,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>{"context":{"config":{"mode":"audit","items":["a","b"]}}}</USER_REQUEST>'}},
    {timestamp:stamp,step_index:1,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>/plan 请独立出一份架构方案（只出方案，不写代码）</USER_REQUEST>'}},
    {timestamp:stamp,step_index:2,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>先读 work/demo/common.md，全部照做。再读本单。</USER_REQUEST>'}},
    {timestamp:stamp,step_index:3,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>Only reply with three reasons why this change helps</USER_REQUEST>'}},
    {timestamp:stamp,step_index:4,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>Only return CSV files changed yesterday</USER_REQUEST>'}},
    {timestamp:stamp,step_index:5,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>/plan 只读审查这个实现</USER_REQUEST>'}},
    {timestamp:stamp,step_index:6,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>【任务单】请检查我刚改的按钮</USER_REQUEST>'}},
    {timestamp:stamp,step_index:7,step:{type:'USER_INPUT',source:'USER_EXPLICIT',content:'<USER_REQUEST>请独立出一份方案看看</USER_REQUEST>'}},
    {timestamp:stamp,step_index:8,step:{type:'PLANNER_RESPONSE',source:'MODEL',model:'gemini-4-pro',content:'行',input_tokens:40,output_tokens:10}}
  ]);
  // 3. DSH CLI 前端工单 + 连通性探针 + 真人提问（保留全部 token，仅真人提问计入 chat_style）
  box.write('.dsh/sessions/p/s1/session.v4.jsonl.zstd',Buffer.concat([
    frame({type:'session',id:'dsh-a2a',cwd:'/tmp/demo'}),
    frame({type:'user/message',seq:1,time:stamp,data:{content:[{type:'text',text:'# 前端单：修复按钮置灰问题\n你负责前端，不修改后端。'}],source:{kind:'user'}}}),
    frame({type:'user/message',seq:2,time:stamp,data:{content:[{type:'text',text:'Only reply LOGIN_OK. Do not call tools or read or modify files.'}],source:{kind:'user'}}}),
    frame({type:'user/message',seq:3,time:stamp,data:{content:[{type:'text',text:'只回复 CLI_PING_OK。不要使用工具。'}],source:{kind:'user'}}}),
    frame({type:'user/message',seq:4,time:stamp,data:{content:[{type:'text',text:'今天可以上线了吗'}],source:{kind:'user'}}}),
    frame({type:'assistant/message',seq:5,time:stamp,data:{usage:{inputTokens:20,outputTokens:10},message:{source:{model:'deepseek-flash'},content:[{type:'text',text:'可以'}]}}})
  ]));

  const {report:r,diagnostics:d}=await box.report('UTC');
  assert.equal(r.chat_style.message_count,9); // 2 handoff-session human + 6 cli-a2a human + 1 dsh human
  assert.equal(r.observed_tokens,40+50+30);
  assert.equal(d.filtered_user_messages.shell_or_meta,1);
  assert.equal(d.filtered_user_messages.a2a_or_automation,5);
});
