import fs from 'node:fs';
import path from 'node:path';
import { fingerprint, plainText } from '../clean.mjs';
import { modelName } from '../pricing.mjs';
import { records, event, message, limitError, instant } from './io.mjs';

const claudeControlRows = new Set(['last-prompt','custom-title','agent-name','api-request-shape','api-request-blob',
  'api-request','queue-operation','attachment','file-history-snapshot','atis-latch']);

export async function chatLog(file, ctx) {
  let costState, fallbackTime;
  for await (const row of records(file)) {
    const msg = row.message ?? row.payload?.message ?? row.data?.message ?? row.payload ?? row;
    const time = row.timestamp ?? row.time ?? msg.timestamp ?? row.created_at;
    if (ctx.agent === 'claude-code') {
      fallbackTime ??= instant(time);
      if (row.type === 'cost-state') {
        costState = {modelUsage:row.modelUsage,startTime:row.startTime,session:row.sessionId ?? ctx.session};
        continue;
      }
      if (claudeControlRows.has(row.type)) continue;
    }
    if (row.type === 'session' || row.type === 'session_meta') {
      ctx.model = undefined;
      ctx.session = row.id ?? msg.id ?? ctx.session;
      ctx.project = row.cwd ?? msg.cwd ?? ctx.project;
      continue;
    }
    const session = row.sessionId ?? row.session_id ?? ctx.session;
    if (session !== ctx.session) ctx.model = undefined;
    ctx.session = session;
    ctx.project = row.cwd ?? msg.cwd ?? ctx.project;
    ctx.model = modelName(msg.model,row.model,ctx.model);
    const id = msg.id ?? row.uuid ?? row.id ?? fingerprint([time,msg]);
    if (!row.isMeta && !row.isSidechain) message(ctx, {...msg, role: msg.role ?? row.type}, id, time);
    else if (row.isSidechain && msg.role === 'assistant') message(ctx,msg,id,time);
    if ((row.isApiErrorMessage || row.error || msg.error || row.type === 'error' || msg.stopReason === 'error') && limitError(row.error ?? msg.error ?? msg.errorMessage ?? msg.content ?? row)) event(ctx,'limit',id,time,1);
  }
  if (costState && !ctx.events.some(e=>e.kind === 'usage')) {
    for (const [rawModel,usage] of Object.entries(costState.modelUsage ?? {})) {
      const model = modelName(rawModel);
      if (model) event(ctx,'usage','cost-state:'+rawModel,costState.startTime ?? fallbackTime,usage,{model,session:costState.session});
    }
  }
}

export async function claudeHistory(file,ctx) {
  for await (const row of records(file)) {
    if (!row.sessionId || typeof row.display !== 'string') continue;
    ctx.session = row.sessionId;
    ctx.project = row.project;
    event(ctx,'user',row.uuid ?? fingerprint([row.timestamp,row.display]),row.timestamp,row.display,{history:true});
  }
}

export function claudeCache(file,ctx) {
  const data = JSON.parse(fs.readFileSync(file,'utf8'));
  ctx.cache = [];
  for (const day of data.dailyModelTokens ?? []) {
    for (const [model, count] of Object.entries(day.tokensByModel ?? {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day.date) && Number.isSafeInteger(count) && count > 0) ctx.cache.push({date:day.date,model,count});
    }
  }
}

export async function codex(file,ctx) {
  let cumulative = 0;
  let turn;
  const available = new Map(), mirrors = new Map();
  function record(kind,id,time,text,isMirror,turnId) {
    const entry = event(ctx,kind,id,time,text);
    if (!entry) return;
    const key = fingerprint([turnId,kind,kind === 'user' ? entry.value : text]);
    if (isMirror) mirrors.set(entry,{key,turnId});
    else {
      if (!available.has(key)) available.set(key,[]);
      available.get(key).push(entry.at);
    }
  }
  for await (const row of records(file)) {
    const p = row.payload ?? {};
    const time = row.timestamp;
    const id = p.id ?? row.id ?? fingerprint([time,p]);
    if (row.type === 'session_meta') {
      ctx.session = p.id ?? ctx.session;
      const sub = p.source?.subagent ?? p.source?.sub_agent;
      ctx.owner = sub?.thread_spawn?.parent_thread_id ?? sub?.parent_thread_id ?? p.parent_thread_id;
      ctx.child = !!sub || !!ctx.owner;
      ctx.project = p.cwd;
    } else if (row.type === 'turn_context') {
      turn = p.turn_id;
      ctx.model = modelName(p.model,ctx.model);
      ctx.project = p.cwd ?? ctx.project;
    } else if (row.type === 'event_msg') {
      if (p.type === 'token_count' && p.info) {
        const total = p.info.total_token_usage?.total_tokens;
        if (total != null && total === cumulative) continue;
        let usage = p.info.last_token_usage;
        if (!usage && total != null) usage = {total_tokens: Math.max(0,total - cumulative)};
        if (total != null) cumulative = total;
        event(ctx,'usage',id,time,usage);
      } else if (['user_message','agent_message'].includes(p.type)) {
        const kind = p.type === 'user_message' ? 'user' : 'reply';
        record(kind,id,time,plainText(p.message),true,p.turn_id ?? turn);
      } else if (p.type === 'error' && limitError(p)) event(ctx,'limit',id,time,1);
    } else if (row.type === 'response_item') {
      if (p.type === 'message' && ['user','assistant'].includes(p.role)) {
        const kind = p.role === 'user' ? 'user' : 'reply';
        const value = plainText(p.content);
        record(kind,id,time,value,false,p.turn_id ?? turn);
      }
      if (['function_call','custom_tool_call','web_search_call'].includes(p.type)) event(ctx,'tool',p.call_id ?? id,time,p.name ?? 'web_search');
    }
  }
  // event_msg and response_item can describe the same turn at slightly different times.
  ctx.events = ctx.events.filter(entry=>{
    const mirror = mirrors.get(entry);
    if (!mirror) return true;
    const times = available.get(mirror.key);
    const index = times?.findIndex(at=>mirror.turnId != null || Math.abs(at-entry.at)<=5000) ?? -1;
    if (index < 0) return true;
    times.splice(index,1);
    return false;
  });
}

function stepModel(part) {
  return modelName(part?.model,part?.modelId,part?.model_id,part?.modelName,part?.model_name);
}

export async function antigravity(file,ctx) {
  ctx.session = path.basename(path.resolve(file,'../../..'));
  for await (const row of records(file)) {
    const time = row.timestamp ?? row.created_at ?? row.createdAt;
    const step = row.step ?? row;
    const id = row.step_index ?? row.stepIndex ?? step.id ?? fingerprint(row);
    const source = step.source ?? step.origin;
    const type = step.type ?? step.step_type ?? row.type;
    const input = step.user_input ?? step.userInput;
    ctx.model = stepModel(input) ?? stepModel(step) ?? stepModel(step.metadata) ??
      stepModel(step.metadata?.modelUsage) ?? stepModel(row) ?? ctx.model;
    if (type === 'USER_INPUT' && source === 'USER_EXPLICIT') {
      const content = step.content ?? input ?? step.text;
      const value = plainText(content?.items ?? content?.content ?? content);
      const match = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(value);
      if (match) event(ctx,'user',id,time,match[1]);
    }
    if (type === 'PLANNER_RESPONSE' && source === 'MODEL') {
      const p = step.plannerResponse ?? step.planner_response ?? step;
      const usage = p.usage ?? p.token_usage ?? p.tokenUsage ?? p.tokens ?? step.metadata?.usage ?? step.metadata?.modelUsage ?? p;
      const model = stepModel(p) ?? stepModel(usage) ?? p.model;
      message(ctx,{role:'assistant',model,content:p.content ?? p.response ?? p.text,usage,toolCalls:p.tool_calls ?? p.toolCalls},id,time);
    }
  }
}

export async function kimi(file,ctx) {
  ctx.session = path.basename(path.dirname(file));
  let index = 0;
  for await (const row of records(file)) {
    const msg = row.message ?? row.event ?? row;
    const p = msg.payload ?? msg.data ?? msg;
    const time = row.timestamp ?? msg.timestamp;
    const id = row.id ?? fingerprint([index++,msg]);
    ctx.model = modelName(p.model,ctx.model);
    if (msg.type === 'TurnBegin') event(ctx,'user',id,time,p.user_input);
    if (msg.type === 'ContentPart' || msg.type === 'TextPart') event(ctx,'reply',id,time,p);
    if (msg.type === 'StatusUpdate') event(ctx,'usage',p.message_id ?? id,time,p.token_usage);
    if (msg.type === 'ToolCall') event(ctx,'tool',p.id ?? id,time,p.function?.name ?? p.name);
    if (/error/i.test(msg.type) && limitError(p)) event(ctx,'limit',id,time,1);
  }
}

export async function dsh(file,ctx) {
  ctx.session = path.basename(path.dirname(file));
  for await (const row of records(file)) {
    const d = row.data ?? row;
    const msg = d.message ?? d;
    const time = row.time ?? row.timestamp;
    const id = msg.id ?? row.seq ?? fingerprint(row);
    if (row.type === 'session') {
      ctx.session = row.id ?? ctx.session;
      ctx.project = row.cwd;
    } else if (row.type === 'request/header') ctx.model = modelName(d.header?.config?.model,ctx.model);
    else if (row.type === 'user/message' && (!msg.source || msg.source.kind === 'user')) event(ctx,'user',id,time,msg.content);
    else if (row.type === 'assistant/message') {
      ctx.model = modelName(msg.source?.model,msg.model,ctx.model);
      message(ctx,{...msg,role:'assistant',usage:d.usage ?? msg.usage},id,time);
    } else if (row.type === 'llm/retry' && limitError(d.failure)) event(ctx,'limit',d.retryId ?? id,time,1);
    else if (row.type === 'message' && msg.role) message(ctx,msg,id,time);
  }
}
