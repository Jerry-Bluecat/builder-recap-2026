import fs from 'node:fs';
import { records, message, event, limitError, markSessionSource } from './io.mjs';

export async function gemini(file,ctx) {
  let messages = new Map();
  function metadata(meta) {
    ctx.session = meta.sessionId ?? ctx.session;
    const kind = String(meta.kind ?? '');
    ctx.child = /^subagent$/i.test(kind);
    if (!ctx.child && /^(?:automation|scheduled|cron|headless|exec)$/i.test(kind)) {
      markSessionSource(ctx, { automated: true, confidence: 3, source: kind });
    }
    if (meta.messages) messages = new Map(meta.messages.map((m,i) => [m.id ?? i,m]));
  }
  if (file.endsWith('.json')) metadata(JSON.parse(fs.readFileSync(file,'utf8')));
  else for await (const row of records(file)) {
    if (row.$set) metadata(row.$set);
    else if ('$rewindTo' in row) {
      const ids = [...messages.keys()];
      const offset = ids.indexOf(row.$rewindTo);
      if (offset >= 0) for (const id of ids.slice(offset)) messages.delete(id);
    } else if (row.$patch) {
      const patch = row.$patch;
      for (const edit of patch.updates ?? [patch]) {
        const msg = messages.get(edit.id);
        if (!msg) continue;
        if (edit.content !== undefined) msg.content = edit.content;
        for (const call of edit.toolCalls ?? []) {
          const target = msg.toolCalls?.find(t => t.id === call.id);
          if (target) Object.assign(target,call);
        }
      }
      for (const id of patch.removeIds ?? []) messages.delete(id);
      if (patch.orderIds) messages = new Map([...new Set([...patch.orderIds,...messages.keys()])].filter(id=>messages.has(id)).map(id=>[id,messages.get(id)]));
    } else if (row.sessionId && !row.type) metadata(row);
    else if (row.id != null) messages.set(row.id,row);
  }
  for (const [id, msg] of messages) {
    message(ctx,{...msg,role:msg.role ?? msg.type},id,msg.timestamp);
    if (msg.type === 'error' && limitError(msg.content)) event(ctx,'limit',id,msg.timestamp,1);
  }
}
