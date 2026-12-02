import fs from 'node:fs';
import path from 'node:path';
import { fingerprint, plainText, parseShells } from '../clean.mjs';
import { modelName } from '../pricing.mjs';
import { records, event, message, limitError, instant, sessionState, markSessionSource } from './io.mjs';

const claudeControlRows = new Set(['last-prompt','custom-title','agent-name','api-request-shape','api-request-blob',
  'api-request','queue-operation','attachment','file-history-snapshot','file-history-delta','atis-latch',
  'mode','tools-used','derived-from','data-flow-records','relocated','bridge-session','frame-link',
  'artifact-comment-monitor','artifact-autoreact-ledger','ai-title','permission-mode','session-owner']);
const childOrigin = /^(?:subagent|sub_agent|teammate|swarm|worker|hook|mcp|system)$/i;
const autoOrigin = /^(?:automation|automated|cron|scheduled|timer|background|exec|headless|sdk)$/i;

function codexMetaKind(p) {
  const src = p.source;
  const ts = p.thread_source ?? p.threadSource;
  const sub = src?.subagent ?? src?.sub_agent;
  const owner = sub?.thread_spawn?.parent_thread_id ?? sub?.parent_thread_id ?? p.parent_thread_id;
  const isChild = Boolean(
    sub || owner ||
    (typeof src === 'string' && /^(?:subagent|sub_agent|mcp|review)$/i.test(src)) ||
    (src && typeof src === 'object' && Object.keys(src).some(k => /^(?:subagent|sub_agent|mcp|review)$/i.test(k))) ||
    (typeof p.originator === 'string' && /(?:^|[_-])(?:mcp|subagent|worker)(?:$|[_-])/i.test(p.originator))
  );
  const strongAuto = Boolean(
    ts === 'automation' || ts === 'agent_created_thread' ||
    (typeof src === 'string' && /^(?:automation|cron|scheduled|background)$/i.test(src)) ||
    (src && typeof src === 'object' && Object.keys(src).some(k => /^(?:automation|cron|scheduled|background)$/i.test(k))) ||
    (typeof p.originator === 'string' && /(?:^|[_-])(?:automation|cron|scheduled)(?:$|[_-])/i.test(p.originator)) ||
    p.automation_id || p.automationId || p.schedule_id || p.scheduleId || p.is_automation || p.isAutomation
  );
  const weakAuto = Boolean(
    (typeof src === 'string' && /^(?:exec|sdk)$/i.test(src)) ||
    (src && typeof src === 'object' && Object.keys(src).some(k => /^(?:exec|sdk)$/i.test(k))) ||
    (typeof p.originator === 'string' && /(?:^|[_-])(?:exec|headless)(?:$|[_-])/i.test(p.originator))
  );
  return { owner, isChild, strongAuto, weakAuto, ts };
}

export async function chatLog(file, ctx) {
  let costState, fallbackTime;
  const baseName = path.basename(file), dirName = path.basename(path.dirname(file));
  if (dirName === 'subagents' || /^agent-[\w-]+\.jsonl$/i.test(baseName)) {
    ctx.child = true;
    if (dirName === 'subagents') ctx.owner = path.basename(path.dirname(path.dirname(file)));
  }
  for await (const row of records(file)) {
    const msg = row.message ?? row.payload?.message ?? row.data?.message ?? row.payload ?? row;
    const time = row.timestamp ?? row.time ?? msg.timestamp ?? row.created_at;
    if (ctx.agent === 'claude-code') {
      fallbackTime ??= instant(time);
      const epSession = row.sessionId ?? row.session_id ?? row.id ?? ctx.session;
      if (ctx.owner && epSession && epSession !== ctx.owner) {
        if (!ctx.owners) ctx.owners = [];
        ctx.owners.push([ctx.agent, epSession, ctx.owner]);
      }
      if (typeof row.entrypoint === 'string') {
        if (/^(?:cron|auto|scheduled|background)/i.test(row.entrypoint)) markSessionSource(ctx, { automated: true, confidence: 3, source: row.entrypoint }, epSession);
        else if (/^(?:sdk|headless|batch)/i.test(row.entrypoint)) markSessionSource(ctx, { automated: true, confidence: 2, source: row.entrypoint }, epSession);
        else if (/^(?:cli|ide|claude-desktop|claude-vscode|desktop|vscode|web|interactive)$/i.test(row.entrypoint)) markSessionSource(ctx, { automated: false, confidence: 3, source: row.entrypoint }, epSession);
      }
      if (row.type === 'cost-state') {
        costState = {modelUsage:row.modelUsage,startTime:row.startTime,session:row.sessionId ?? ctx.session};
        continue;
      }
      if (row.type === 'derived-from' && Array.isArray(row.sessions)) {
        const child = row.sessionId ?? row.session_id ?? ctx.session;
        if (child) {
          if (!ctx.derived) ctx.derived = [];
          for (const s of row.sessions) {
            if (typeof s?.id === 'string' && s.id && s.id !== child) ctx.derived.push([child, s.id]);
          }
        }
        continue;
      }
      if (claudeControlRows.has(row.type)) continue;
    }
    if (row.type === 'session' || row.type === 'session_meta') {
      ctx.model = undefined;
      const nextSession = row.id ?? msg.id ?? ctx.session;
      if (!(ctx.child && ctx.owner && nextSession === ctx.owner)) ctx.session = nextSession;
      ctx.project = row.cwd ?? msg.cwd ?? ctx.project;
      const parent = row.parentSessionId ?? row.parent_session_id ?? msg.parentSessionId ?? msg.parent_session_id;
      if (parent && parent !== ctx.session) { ctx.owner = parent; ctx.child = true; }
      const origin = String(row.source ?? row.kind ?? msg.source ?? msg.kind ?? '');
      if (childOrigin.test(origin)) ctx.child = true;
      else if (autoOrigin.test(origin)) markSessionSource(ctx, { automated: true, confidence: 3, source: origin });
      continue;
    }
    const session = row.sessionId ?? row.session_id ?? ctx.session;
    if (!(ctx.child && ctx.owner && session === ctx.owner)) {
      if (session !== ctx.session) ctx.model = undefined;
      ctx.session = session;
    }
    ctx.project = row.cwd ?? msg.cwd ?? ctx.project;
    ctx.model = modelName(msg.model,row.model,ctx.model);
    const parent = row.parentSessionId ?? row.parent_session_id;
    if (parent && parent !== ctx.session) { ctx.owner = parent; ctx.child = true; }
    const id = msg.id ?? row.uuid ?? row.id ?? fingerprint([time,msg]);
    const role = msg.role ?? row.type;
    const rowOrigin = String(row.source ?? row.origin ?? '');
    const isChildRow = Boolean(
      row.isSidechain || row.isSubagent || row.is_subagent ||
      row.isSynthetic || row.is_synthetic || childOrigin.test(rowOrigin)
    );
    const isAutoRow = Boolean(row.isAutomated || row.is_automated || autoOrigin.test(rowOrigin));
    if (row.isMeta) {
      if (role === 'user' && plainText(msg.content ?? msg.text ?? msg.parts).trim()) ctx.filtered.shell_or_meta++;
    } else if (isChildRow) {
      if (role === 'assistant') message(ctx, msg, id, time);
      else if (role === 'user' && plainText(msg.content ?? msg.text ?? msg.parts).trim()) ctx.filtered.child_session++;
    } else if (isAutoRow) {
      if (role === 'user') event(ctx, 'user', id, time, msg.content ?? msg.text ?? msg.parts, { turnAutomated: true });
      else if (role === 'assistant') message(ctx, msg, id, time);
    } else if (role === 'user' && sessionState(ctx).lastTurnAuto !== undefined) {
      event(ctx, 'user', id, time, msg.content ?? msg.text ?? msg.parts, { turnAutomated: false });
    } else {
      message(ctx, {...msg, role}, id, time);
    }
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
    let payload = text, extra = {};
    if (kind === 'user' && typeof text === 'string' && !ctx.child) {
      const parsed = parseShells(text,'codex',{ automated: sessionState(ctx).automated });
      if (!parsed.text && parsed.topControls.length) {
        if (parsed.topControls.some(c=>c.tag === 'turn_aborted')) {
          ctx.turnModel = undefined;
          const at = instant(time);
          event(ctx,'abort','abort:'+(turnId ?? (at !== null ? Math.floor(at/5000) : id)),time,1);
        }
        for (const c of parsed.topControls) if (c.tag === 'send_user_message_question_reply') {
          const cid = /\b(?:call_id|tool_call_id)\s*=\s*["']([A-Za-z0-9_-]{2,128})["']/i.exec(c.attrs);
          if (cid) event(ctx,'ask_reply',cid[1],time,1,{callId:cid[1]});
        }
      }
      payload = parsed.text;
      extra = { cleaned: true, cleanReason: parsed.reason };
    }
    const entry = event(ctx,kind,id,time,payload,extra);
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
      const meta = codexMetaKind(p);
      ctx.owner = meta.owner;
      ctx.child = meta.isChild;
      ctx.project = p.cwd;
      if (meta.strongAuto) {
        markSessionSource(ctx, { automated: true, confidence: 3, source: meta.ts ?? 'automation' });
      } else if (meta.weakAuto) {
        markSessionSource(ctx, { automated: true, confidence: 2, source: 'exec' });
      } else if (meta.ts === 'user') {
        markSessionSource(ctx, { automated: false, confidence: 3, source: 'user' });
      }
    } else if (row.type === 'turn_context') {
      const nextTurn = p.turn_id;
      const explicit = modelName(p.model);
      ctx.model = explicit ?? ctx.model;
      ctx.turnModel = explicit ?? (nextTurn !== undefined && nextTurn !== turn ? undefined : ctx.turnModel);
      turn = nextTurn;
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
      if (['function_call','custom_tool_call','web_search_call'].includes(p.type)) {
        const callId = typeof p.call_id === 'string' && p.call_id.trim() ? p.call_id : undefined;
        event(ctx,'tool',callId ?? id,time,p.name ?? 'web_search',callId ? {callId} : {});
      }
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
    const parent = row.parent_conversation_id ?? row.parentConversationId ?? step.parent_conversation_id ?? step.parentConversationId ?? step.metadata?.parent_conversation_id ?? step.metadata?.parentConversationId;
    if (parent && parent !== ctx.session) { ctx.owner = parent; ctx.child = true; }
    const convKind = row.conversation_kind ?? row.conversationKind ?? step.conversation_kind ?? step.metadata?.conversation_kind ?? step.metadata?.trigger_type ?? step.metadata?.triggerType ?? input?.trigger_type ?? input?.triggerType;
    if (row.is_subagent || row.isSubagent || step.is_subagent || step.isSubagent || step.metadata?.is_subagent || step.metadata?.isSubagent || childOrigin.test(String(convKind ?? ''))) ctx.child = true;
    else if (autoOrigin.test(String(convKind ?? ''))) markSessionSource(ctx, { automated: true, confidence: 3, source: String(convKind) });
    ctx.model = stepModel(input) ?? stepModel(step) ?? stepModel(step.metadata) ??
      stepModel(step.metadata?.modelUsage) ?? stepModel(row) ?? ctx.model;
    if (type === 'USER_INPUT' && source === 'USER_EXPLICIT') {
      markSessionSource(ctx, { automated: false, confidence: 3, source: 'USER_EXPLICIT' });
      sessionState(ctx).lastTurnAuto = false;
      const content = step.content ?? input ?? step.text;
      const value = plainText(content?.items ?? content?.content ?? content);
      const match = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(value);
      const explicitModel = stepModel(input) ?? stepModel(step);
      if (match) event(ctx,'user',id,time,match[1],{ turnAutomated: false, ...(explicitModel ? { model: explicitModel } : {}) });
    } else if (type === 'USER_INPUT' && typeof source === 'string' && /cron|auto|sched/i.test(source)) {
      markSessionSource(ctx, { automated: true, confidence: 3, source });
      sessionState(ctx).lastTurnAuto = true;
      const content = step.content ?? input ?? step.text;
      const value = plainText(content?.items ?? content?.content ?? content);
      const match = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(value);
      const body = match ? match[1] : value;
      if (body) event(ctx,'user',id,time,body,{ turnAutomated: true });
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
    const parent = row.parent_session_id ?? p.parent_session_id;
    if (parent && parent !== ctx.session) { ctx.owner = parent; ctx.child = true; }
    const origin = String(p.source ?? msg.source ?? '');
    if (p.is_subagent || msg.is_subagent || childOrigin.test(origin)) ctx.child = true;
    else if (autoOrigin.test(origin)) markSessionSource(ctx, { automated: true, confidence: 3, source: origin });
    ctx.model = modelName(p.model,ctx.model);
    if (msg.type === 'TurnBegin') event(ctx,'user',id,time,p.user_input);
    if (msg.type === 'ContentPart' || msg.type === 'TextPart') event(ctx,'reply',id,time,p);
    if (msg.type === 'StatusUpdate') event(ctx,'usage',p.message_id ?? id,time,p.token_usage);
    if (msg.type === 'ToolCall') {
      const callId = typeof p.id === 'string' && p.id.trim() ? p.id : undefined;
      event(ctx,'tool',callId ?? id,time,p.function?.name ?? p.name,callId ? {callId} : {});
    }
    if (/error/i.test(msg.type) && limitError(p)) event(ctx,'limit',id,time,1);
  }
}

export async function dsh(file,ctx) {
  ctx.session = path.basename(path.dirname(file));
  function dshUser(id,time,content,kind) {
    const st = sessionState(ctx);
    if (!kind || kind === 'user') {
      if (kind === 'user') markSessionSource(ctx, { automated: false, confidence: 3, source: 'user' });
      if (kind === 'user' || st.seenUser || st.lastTurnAuto !== undefined) {
        st.lastTurnAuto = false;
        event(ctx,'user',id,time,content,{ turnAutomated: false });
      } else {
        event(ctx,'user',id,time,content);
      }
    } else if (/^(?:cron|automation|scheduled|background|timer)$/i.test(kind)) {
      markSessionSource(ctx, { automated: true, confidence: 3, source: kind });
      st.lastTurnAuto = true;
      event(ctx,'user',id,time,content,{ turnAutomated: true });
    } else if (plainText(content).trim()) {
      ctx.filtered.child_session++;
    }
  }
  for await (const row of records(file)) {
    const d = row.data ?? row;
    const msg = d.message ?? d;
    const time = row.time ?? row.timestamp;
    const id = msg.id ?? row.seq ?? fingerprint(row);
    if (row.type === 'session') {
      ctx.session = row.id ?? ctx.session;
      ctx.project = row.cwd;
      const parent = row.parentId ?? row.parent_id ?? row.parentSessionId;
      if (parent && parent !== ctx.session) { ctx.owner = parent; ctx.child = true; }
      const origin = String(row.kind ?? row.source ?? '');
      if (childOrigin.test(origin)) ctx.child = true;
      else if (row.automated || autoOrigin.test(origin)) markSessionSource(ctx, { automated: true, confidence: 3, source: origin || 'automated' });
    } else if (row.type === 'request/header') {
      ctx.model = modelName(d.header?.config?.model,ctx.model);
      ctx.turnModel = modelName(d.header?.config?.model) ?? ctx.turnModel;
    } else if (row.type === 'user/message') {
      dshUser(id,time,msg.content,msg.source?.kind);
    } else if (row.type === 'assistant/message') {
      ctx.model = modelName(msg.source?.model,msg.model,ctx.model);
      ctx.turnModel = undefined;
      message(ctx,{...msg,role:'assistant',usage:d.usage ?? msg.usage},id,time);
    } else if (row.type === 'llm/retry' && limitError(d.failure)) event(ctx,'limit',d.retryId ?? id,time,1);
    else if (row.type === 'message' && msg.role) {
      if (msg.role === 'assistant') {
        ctx.turnModel = undefined;
        message(ctx,msg,id,time);
      } else if (msg.role === 'user') {
        dshUser(id,time,msg.content ?? msg.text ?? msg.parts,msg.source?.kind);
      } else message(ctx,msg,id,time);
    }
  }
}
