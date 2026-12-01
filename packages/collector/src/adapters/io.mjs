import fs from 'node:fs';
import path from 'node:path';
import { createZstdDecompress } from 'node:zlib';
import { fingerprint, plainText, cleanUserWithReason, isAutomationPrompt } from '../clean.mjs';
import { modelName, tokens } from '../pricing.mjs';

// Node versions differ on concatenated frames. Walk RFC 8878 block headers
// to delimit frames, then stream each standard frame through native Zstd.
async function* compressedChunks(file) {
  const fd = fs.openSync(file,'r');
  try {
    const size = fs.fstatSync(fd).size;
    const scratch = Buffer.alloc(4);
    let offset = 0;
    function read(n) {
      if (fs.readSync(fd,scratch,0,n,offset) !== n) throw new Error('截断的 Zstd 帧');
      offset += n;
      return scratch.readUIntLE(0,n);
    }
    function skip(n) {
      offset += n;
      if (offset > size) throw new Error('截断的 Zstd 帧');
    }
    while (offset < size) {
      const start = offset;
      const magic = read(4);
      if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
        skip(read(4));
        continue;
      }
      if (magic !== 0xfd2fb528) throw new Error('无效的 Zstd 魔数');
      const descriptor = read(1);
      const single = Boolean(descriptor & 32);
      const contentSize = [single ? 1 : 0, 2, 4, 8][descriptor >>> 6];
      skip((single ? 0 : 1) + [0,1,2,4][descriptor & 3] + contentSize);
      let block;
      do {
        block = read(3);
        const type = (block >>> 1) & 3;
        if (type === 3) throw new Error('无效的 Zstd 块');
        skip(type === 1 ? 1 : block >>> 3);
      } while (!(block & 1));
      if (descriptor & 4) skip(4);
      const input = fs.createReadStream(file,{start,end:offset-1});
      const stream = input.pipe(createZstdDecompress());
      input.on('error',error=>stream.destroy(error));
      try { yield* stream; } finally { stream.destroy(); input.destroy(); }
    }
  } finally { fs.closeSync(fd); }
}

export async function* records(file) {
  const chunks = /\.zs(?:t|td)$/.test(file) ? compressedChunks(file) : fs.createReadStream(file);
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let pending = '';
  for await (const chunk of chunks) {
    const lines = (pending + decoder.decode(chunk,{stream:true})).split('\n');
    pending = lines.pop();
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
  }
  pending += decoder.decode();
  if (pending.trim()) yield JSON.parse(pending);
}

export function instant(value) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) value = Number(value);
  if (typeof value === 'number' && value < 1e11) value *= 1000;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

export function context(file) {
  return { session: path.basename(file).replace(/\.jsonl(?:\.zst[d]?)?$/, ''), events: [], missingTime: 0, sessions: new Map(),
    filtered: { child_session: 0, shell_or_meta: 0, a2a_or_automation: 0 } };
}

export function sessionState(ctx, id = ctx.session) {
  if (!ctx.sessions) ctx.sessions = new Map();
  if (!ctx.sessions.has(id)) ctx.sessions.set(id, { confidence: 0, automated: false, seenUser: false, source: null, lastTurnAuto: undefined });
  return ctx.sessions.get(id);
}

export function markSessionSource(ctx, { automated, confidence, source }, id = ctx.session) {
  const st = sessionState(ctx, id);
  if (confidence > st.confidence) {
    st.confidence = confidence;
    st.automated = Boolean(automated);
    st.source = source ?? st.source;
  }
  return st;
}

export function event(ctx, kind, id, time, value, extra = {}) {
  const targetSession = extra.session ?? ctx.session;
  const st = sessionState(ctx, targetSession);
  const preTurnAuto = extra.turnAutomated !== undefined ? Boolean(extra.turnAutomated) : st.lastTurnAuto;
  const preAuto = extra.automated !== undefined ? Boolean(extra.automated) : (preTurnAuto !== undefined ? preTurnAuto : st.automated);
  if (kind === 'user') {
    const raw = extra.cleaned ? String(value ?? '') : plainText(value).trim();
    if (ctx.child) {
      if (raw) ctx.filtered.child_session++;
      return;
    }
    if (extra.cleaned) {
      if (!raw) {
        if (extra.cleanReason) ctx.filtered[extra.cleanReason]++;
        return;
      }
      value = raw;
    } else {
      if (!raw) return;
      const cleaned = cleanUserWithReason(raw, ctx.agent, { automated: preAuto });
      if (!cleaned.value) {
        if (cleaned.reason) ctx.filtered[cleaned.reason]++;
        return;
      }
      value = cleaned.value;
    }
    if (!st.seenUser && st.confidence === 0 && extra.turnAutomated === undefined && extra.automated === undefined && isAutomationPrompt(value)) {
      markSessionSource(ctx, { automated: true, confidence: 1, source: 'prompt_prefix' }, targetSession);
    }
    st.seenUser = true;
    if (extra.turnAutomated !== undefined) st.lastTurnAuto = Boolean(extra.turnAutomated);
  }
  const at = instant(time);
  if (at === null) { ctx.missingTime++; return; }
  if (kind === 'reply') value = [...plainText(value)].length;
  if (kind === 'usage') value = tokens(value);
  if (!value && !['limit','abort','ask_reply'].includes(kind)) return;
  const turnAuto = extra.turnAutomated !== undefined ? Boolean(extra.turnAutomated) : st.lastTurnAuto;
  const automated = extra.automated !== undefined ? Boolean(extra.automated) : (turnAuto !== undefined ? turnAuto : st.automated);
  const { cleaned: _cleaned, cleanReason: _cleanReason, ...restExtra } = extra;
  const entry = { kind, id: id ?? fingerprint([at,kind,value]), at, value, session: targetSession,
    owner: ctx.owner, model: kind === 'user' ? ctx.turnModel : ctx.model, project: ctx.project,
    ...(ctx.child ? { child: true } : {}),
    ...(st.confidence ? { sourceConfidence: st.confidence } : {}),
    ...(automated ? { automated: true } : {}),
    ...(turnAuto !== undefined ? { turnAutomated: turnAuto } : {}),
    ...restExtra };
  ctx.events.push(entry);
  return entry;
}

export function message(ctx, msg, id, time) {
  const content = msg.content ?? msg.text ?? msg.parts;
  if (msg.role === 'user') event(ctx,'user',id,time,content);
  if (msg.role !== 'assistant' && msg.type !== 'gemini') return;
  const model = modelName(msg.model);
  ctx.model = model ?? ctx.model;
  const extra = msg.model != null && !model ? {model:undefined} : {};
  event(ctx,'reply',id,time,content,extra);
  event(ctx,'usage',id,time,msg.usage ?? msg.tokens,extra);
  const calls = [...(Array.isArray(content) ? content : []), ...(msg.toolCalls ?? msg.tool_calls ?? [])];
  for (const [i, part] of calls.entries()) {
    if (!part) continue;
    const name = typeof part === 'string' ? part : part.function?.name ?? part.toolName ?? part.tool_name ?? part.name;
    if (name && (['tool_use','tool-call','toolCall','tool_call','function','tool_request','toolRequest'].includes(part.type) || msg.toolCalls?.includes(part) || msg.tool_calls?.includes(part))) {
      const callId = typeof part === 'object' && typeof (part.id ?? part.call_id ?? part.callId) === 'string' && (part.id ?? part.call_id ?? part.callId).trim() ? (part.id ?? part.call_id ?? part.callId) : undefined;
      event(ctx,'tool',callId ?? fingerprint([id,time,i,name]),part.timestamp ?? time,name,{...extra,...(callId ? {callId} : {})});
    }
  }
}

export function limitError(value) {
  return /(?:\b429\b|rate[_ -]?limit(?:ed|_error| exceeded)?|usage_limit_reached|quota exceeded)/i.test(JSON.stringify(value));
}
