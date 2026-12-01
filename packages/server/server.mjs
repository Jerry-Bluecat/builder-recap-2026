import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import catalog from '../../data/builder-personas.json' with { type:'json' };
import schema from '../../schemas/report-v1.schema.json' with { type:'json' };
import { validateReport } from '../collector/src/validate.mjs';

const table=`CREATE TABLE IF NOT EXISTS reports (
  report_id TEXT PRIMARY KEY, report TEXT NOT NULL CHECK(json_valid(report)),
  display_name TEXT, visibility TEXT NOT NULL CHECK(visibility IN ('unlisted','public','private')),
  manage_token_hash TEXT NOT NULL, idempotency_key TEXT UNIQUE, payload_hash TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT`;
const hash=s=>createHash('sha256').update(s).digest('hex');
const limit=65536;
class RequestError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function reject(status,message) { throw new RequestError(status,message); }
function fields(obj,allowed) {
  if (!obj || typeof obj!=='object' || Array.isArray(obj) || Object.keys(obj).some(k=>!allowed.includes(k))) reject(400,'请求含无效字段');
}
function metadata(obj) {
  if ('display_name' in obj && obj.display_name!==null && (typeof obj.display_name!=='string' || [...obj.display_name].length>64)) reject(400,'昵称最长 64 字');
  if ('visibility' in obj && !['public','unlisted','private'].includes(obj.visibility)) reject(400,'无效的可见性');
}
function valid(report) {
  try { validateReport(report); } catch(e) { reject(400,e.message); }
}
function canonical(obj) {
  if (Array.isArray(obj)) return obj.map(canonical);
  if (obj && typeof obj==='object') return Object.fromEntries(Object.keys(obj).sort().map(k=>[k,canonical(obj[k])]));
  return obj;
}
function body(req) {
  if (Number(req.headers['content-length'])>limit) {req.resume();reject(413,'请求体超过 64 KiB');}
  return new Promise((resolve,rejectPromise)=>{
    let bytes=0;
    const chunks=[];
    req.on('data',chunk=>{
      bytes+=chunk.length;
      if (bytes<=limit) chunks.push(chunk);
      else rejectPromise(new RequestError(413,'请求体超过 64 KiB'));
    });
    req.on('error',rejectPromise);
    req.on('end',()=>{
      if (bytes>limit) return;
      try {resolve(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))));}
      catch {rejectPromise(new RequestError(400,'无效的 JSON'));}
    });
  });
}
function authorize(req,row) {
  const match=/^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '');
  if (!match || !timingSafeEqual(Buffer.from(hash(match[1]),'hex'),Buffer.from(row.manage_token_hash,'hex'))) reject(403,'需要该报告的管理凭证');
}
function sanitizeTopProjects(report, changed = false) {
  if (typeof report.top_project_name === 'string' && !report.top_project_name.trim()) report.top_project_name = null;
  if (report.top_project_name === null) { delete report.top_projects; return; }
  if (typeof report.top_project_name !== 'string') return;
  if (!Array.isArray(report.top_projects) || !report.top_projects.length) return;
  if (changed || report.top_projects[0].name !== report.top_project_name) {
    report.top_projects = [{ ...report.top_projects[0], name: report.top_project_name }];
  }
}
function view(row) {
  const report=JSON.parse(row.report);
  sanitizeTopProjects(report, false);
  const p=report.builder_persona;
  return {report_id:row.report_id,display_name:row.display_name,visibility:row.visibility,
    created_at:row.created_at,updated_at:row.updated_at,report,persona_detail:{
      primary:catalog.personas.find(item=>item.code===p.primary_code),secondary:catalog.personas.find(item=>item.code===p.secondary_code),
      badges:p.badges.map(id=>catalog.badges.find(b=>b.id===id)).filter(Boolean)}};
}

export function createApi({dbPath='data/recap.db',rateLimit=120,windowMs=60_000}={}) {
  if (dbPath!==':memory:') fs.mkdirSync(path.dirname(dbPath),{recursive:true});
  const db=new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;');
  db.exec(table);
  const clients=new Map();
  let sweep=0;
  const get=id=>db.prepare('SELECT * FROM reports WHERE report_id=?').get(id);
  const server=createServer(async(req,res)=>{
    function send(status,data) {
      res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
      res.end(data===undefined ? undefined : JSON.stringify(data));
    }
    try {
      const now=Date.now(),ip=req.socket.remoteAddress ?? '';
      if (now>=sweep) {
        for (const [k,c] of clients) if (c.until<=now) clients.delete(k);
        sweep=now+windowMs;
      }
      let client=clients.get(ip);
      if (!client || client.until<=now) {
        if (!client && clients.size>=10000) reject(429,'请求过于频繁');
        client={count:0,until:now+windowMs};clients.set(ip,client);
      }
      if (++client.count>rateLimit) {res.setHeader('Retry-After',String(Math.ceil((client.until-now)/1000)));reject(429,'请求过于频繁');}
      const url=req.url.split('?')[0];
      if (req.method==='GET') {
        if (url==='/api/health') return send(200,{ok:true});
        if (url==='/api/personas') return send(200,catalog);
        if (url==='/api/schema') return send(200,schema);
      }
      if (url==='/api/reports' && req.method==='POST') {
        const obj=await body(req);
        fields(obj,['report','display_name','visibility']);metadata(obj);valid(obj.report);
        const key=req.headers['idempotency-key'] ?? null;
        if (key!==null && !/^[\x21-\x7e]{1,128}$/.test(key)) reject(400,'无效的幂等键');
        const digest=hash(JSON.stringify(canonical(obj)));
        const stored=structuredClone(obj.report);
        sanitizeTopProjects(stored, false);
        valid(stored);
        const id=randomUUID(), token=randomBytes(32).toString('base64url'), at=new Date().toISOString();
        const inserted=db.prepare(`INSERT INTO reports(report_id,report,display_name,visibility,manage_token_hash,idempotency_key,payload_hash,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING`).run(id,JSON.stringify(stored),obj.display_name ?? null,obj.visibility ?? 'unlisted',hash(token),key,digest,at,at);
        if (inserted.changes) return send(201,{report_id:id,view_url:'/r/'+id,manage_token:token,created_at:at,deduplicated:false});
        const row=db.prepare('SELECT report_id,payload_hash,created_at FROM reports WHERE idempotency_key=?').get(key);
        if (row?.payload_hash!==digest) reject(409,'幂等键已用于其他载荷');
        return send(200,{report_id:row.report_id,view_url:'/r/'+row.report_id,created_at:row.created_at,deduplicated:true});
      }
      const match=/^\/api\/reports\/([0-9a-f-]{36})$/.exec(url);
      if (!match) reject(404,'资源不存在');
      const id=match[1];
      let row=get(id);
      if (!row) reject(404,'报告不存在');
      if (req.method==='GET') {
        if (row.visibility==='private') authorize(req,row);
        return send(200,view(row));
      }
      if (!['PATCH','DELETE'].includes(req.method)) reject(405,'不支持的方法');
      authorize(req,row);
      if (req.method==='DELETE') {
        db.prepare('DELETE FROM reports WHERE report_id=?').run(id);
        return send(204);
      }
      const edit=await body(req);
      fields(edit,['display_name','visibility','top_project_name','chat_style','heatmap_stories']);metadata(edit);
      if ('top_project_name' in edit && edit.top_project_name!==null && typeof edit.top_project_name!=='string') reject(400,'项目名必须为字符串或 null');
      // Read under the write lock after receiving the full payload. Concurrent edits compose.
      db.exec('BEGIN IMMEDIATE');
      let result;
      try {
        row=get(id);
        if (!row) reject(404,'报告不存在');
        const report=JSON.parse(row.report);
        const projectChanged = 'top_project_name' in edit && edit.top_project_name !== report.top_project_name;
        for (const k of ['top_project_name','heatmap_stories']) if (k in edit) report[k]=edit[k];
        if ('top_project_name' in edit) sanitizeTopProjects(report, projectChanged);
        if ('chat_style' in edit) {
          fields(edit.chat_style,['bubbles','summary']);
          for (const [k,v] of Object.entries(edit.chat_style)) {
            if (v===null) delete report.chat_style[k];
            else report.chat_style[k]=v;
          }
        }
        valid(report);
        db.prepare('UPDATE reports SET display_name=?,visibility=?,report=?,updated_at=? WHERE report_id=?')
          .run('display_name' in edit ? edit.display_name : row.display_name,edit.visibility ?? row.visibility,JSON.stringify(report),new Date().toISOString(),id);
        result=view(get(id));
        db.exec('COMMIT');
      } catch(e) { db.exec('ROLLBACK');throw e; }
      return send(200,result);
    } catch(e) { send(e.status ?? 500,{error:e.status ? e.message:'服务内部错误'}); }
  });
  server.once('close',()=>db.close());
  return server;
}
