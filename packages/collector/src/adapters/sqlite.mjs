import { DatabaseSync } from 'node:sqlite';
import { message, event, limitError, markSessionSource } from './io.mjs';
import { modelName } from '../pricing.mjs';

function snapshot(file, read) {
  const db = new DatabaseSync(file,{readOnly:true,allowExtension:false});
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN');
    read(db);
  } finally { db.close(); }
}

export function opencode(file,ctx) {
  snapshot(file, db => {
    const sessions = new Map(db.prepare('SELECT * FROM session').all().map(s=>[s.id,s]));
    const parts = db.prepare('SELECT * FROM part WHERE message_id=? ORDER BY id');
    for (const row of db.prepare('SELECT * FROM message ORDER BY id').iterate()) {
      const msg = JSON.parse(row.data);
      const s = sessions.get(row.session_id);
      ctx.session = row.session_id;
      ctx.project = s?.directory ?? msg.path?.cwd;
      ctx.model = modelName(msg.modelID,msg.model?.modelID);
      ctx.child = !!s?.parent_id;
      ctx.owner = s?.parent_id;
      const time = msg.time?.created ?? row.time_created;
      const chunks = [];
      for (const p of parts.iterate(row.id)) {
        const part = JSON.parse(p.data);
        if (part.type === 'text' && !part.synthetic && !part.ignored) chunks.push(part);
        if (msg.role === 'assistant' && part.type === 'tool') {
          const callId = typeof part.callID === 'string' && part.callID.trim() ? part.callID : undefined;
          event(ctx,'tool',callId ?? p.id,part.state?.time?.start ?? p.time_created ?? time,part.tool,callId ? {callId} : {});
        }
      }
      const t = msg.tokens;
      message(ctx,{role:msg.role,content:chunks,usage:t && {...t,cacheRead:t.cache?.read,cacheWrite:t.cache?.write,
        output:(t.output ?? 0)+(t.reasoning ?? 0)}},row.id,time);
      if (msg.error && limitError(msg.error)) event(ctx,'limit',row.id,time,1);
    }
  });
}

export function goose(file,ctx) {
  snapshot(file, db => {
    const sessions = new Map(db.prepare('SELECT * FROM sessions').all().map(s=>[s.id,s]));
    function select(id) {
      const s = sessions.get(id);
      ctx.session = id;
      ctx.project = s?.working_dir;
      ctx.owner = s?.parent_id ?? s?.parent_session_id;
      const stype = String(s?.session_type ?? '');
      ctx.child = Boolean(ctx.owner || /^subagent$/i.test(stype));
      if (!ctx.child && /^(?:scheduled|automation|cron|background)$/i.test(stype)) {
        markSessionSource(ctx, { automated: true, confidence: 3, source: stype });
      }
      ctx.model = modelName(s?.model_config_json && JSON.parse(s.model_config_json)?.model_name,s?.model);
    }
    const ledger = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='usage_ledger'").get();
    for (const row of db.prepare('SELECT * FROM messages ORDER BY id').iterate()) {
      select(row.session_id);
      const content = JSON.parse(row.content_json);
      const parts = content.content ?? content;
      const calls = (Array.isArray(parts) ? parts : []).filter(p=>p.type === 'toolRequest' || p.type === 'tool_request')
        .map(p=>({id:p.id,name:p.toolCall?.value?.name ?? p.tool_call?.value?.name ?? p.toolCall?.name ?? p.name}));
      message(ctx,{role:row.role,content:parts,toolCalls:calls,usage:!ledger && {total_tokens:row.tokens}},row.message_id ?? row.id,row.created_timestamp);
    }
    if (ledger) for (const row of db.prepare('SELECT * FROM usage_ledger ORDER BY id').iterate()) {
      select(row.session_id);
      ctx.model = modelName(row.model,ctx.model);
      event(ctx,'usage',row.id,row.created_timestamp,row);
    }
  });
}
