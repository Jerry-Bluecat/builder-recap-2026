import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { context } from './io.mjs';
import { chatLog, claudeHistory, claudeCache, codex, antigravity, dsh, kimi } from './transcripts.mjs';
import { gemini } from './gemini.mjs';
import { opencode, goose } from './sqlite.mjs';

export const agents = ['claude-code','codex','antigravity','gemini-cli','dsh','pi','kimi','opencode','goose','codebuddy','workbuddy','qoder'];

// An explicit --home isolates discovery from every host environment override.
export async function scan({home, env = home ? {} : process.env} = {}) {
  const base = path.resolve(home ?? os.homedir());
  const root = (key, fallback) => path.resolve(env[key] || path.join(base,fallback));
  const results = [];
  const events = [];
  const cache = [];
  const derived = [];
  const owners = [];
  const filtered = { child_session: 0, shell_or_meta: 0, a2a_or_automation: 0 };
  for (const agent of agents) {
    const details = {agent, status:'not_found',files_discovered:0,files_parsed:0,files_failed:0,
      rate_limit_supported:false,tool_usage_supported:false,missing_timestamps:0,errors:[]};
    const tasks = new Map();
    const note = (file, error) => details.errors.push({file:path.relative(base,file),reason:error.code ?? error.name});
    function stat(file) {
      try {
        const s = fs.lstatSync(file);
        if (s.isSymbolicLink()) return;
        if (home) {
          const real = fs.realpathSync(file);
          const rel = path.relative(fs.realpathSync(base),real);
          if (rel === '..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel)) return;
        }
        return s;
      } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') note(file,e); }
    }
    function entries(dir) {
      if (!stat(dir)?.isDirectory()) return [];
      try { return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en')); }
      catch (e) { note(dir,e); return []; }
    }
    function present(dir) {
      if (stat(dir)?.isDirectory()) details.status = 'empty';
      return dir;
    }
    function add(file, parse, options = {}) {
      if (stat(file)?.isFile()) tasks.set(file,{parse,...options});
    }
    function walk(dir, accept, parse) {
      for (const item of entries(dir)) {
        const file = path.join(dir,item.name);
        if (item.isDirectory()) walk(file,accept,parse);
        else if (item.isFile() && accept(file,item.name)) add(file,parse);
      }
    }
    function projectLogs(dir) {
      walk(path.join(present(dir),'projects'),(_f,n)=>n.endsWith('.jsonl') && n !== 'journal.jsonl' && !n.endsWith('.checkpoints.jsonl'),chatLog);
    }
    const xdg = root('XDG_DATA_HOME','.local/share');
    if (agent === 'claude-code') {
      const current = root('CLAUDE_CONFIG_DIR','.claude');
      const backups = entries(path.dirname(current)).filter(d=>d.isDirectory() && d.name.startsWith(path.basename(current)+'.before-reset-'));
      const archive = path.join(base,'ClaudeBackups');
      const archived = entries(archive).filter(d=>d.isDirectory()).map(d=>path.join(archive,d.name,'dot-claude'));
      for (const dir of [current,...backups.map(d=>path.join(path.dirname(current),d.name)),...archived]) {
        if (!stat(dir)?.isDirectory()) continue;
        walk(path.join(present(dir),'projects'),(_f,n)=>n.endsWith('.jsonl'),chatLog);
        add(path.join(dir,'history.jsonl'),claudeHistory,{aux:true});
        add(path.join(dir,'stats-cache.json'),claudeCache,{aux:true});
      }
    } else if (agent === 'codex') {
      const dir = present(root('CODEX_HOME','.codex'));
      for (const folder of ['sessions','archived_sessions']) walk(path.join(dir,folder),(_f,n)=>/^rollout-.*\.jsonl(?:\.zst)?$/.test(n),codex);
    } else if (agent === 'antigravity') {
      for (const name of ['antigravity','antigravity-cli']) {
        const brain = present(path.join(base,'.gemini',name,'brain'));
        for (const id of entries(brain).filter(d=>d.isDirectory())) {
          const logs = path.join(brain,id.name,'.system_generated/logs');
          const full = path.join(logs,'transcript_full.jsonl');
          add(stat(full)?.isFile() ? full : path.join(logs,'transcript.jsonl'),antigravity);
        }
      }
    } else if (agent === 'gemini-cli') {
      for (const temp of ['.gemini/tmp','.cache/.gemini/tmp']) {
        const dir = present(path.join(base,temp));
        for (const project of entries(dir).filter(d=>d.isDirectory())) {
          const folder = path.join(dir,project.name);
          const chats = path.join(folder,'chats');
          const files = entries(chats).filter(d=>d.isFile() && /^session-.*\.jsonl?$/.test(d.name));
          const names = new Set(files.map(f=>f.name));
          for (const f of files.filter(f=>!names.has(f.name+'l'))) add(path.join(chats,f.name),gemini,{projectFile:path.join(folder,'.project_root')});
        }
      }
    } else if (agent === 'dsh') walk(path.join(present(root('DSH_HOME','.dsh')),'sessions'),(_f,n)=>/^session\.v\d+\.jsonl(?:\.zstd?)?$/.test(n),dsh);
    else if (agent === 'pi') walk(path.join(present(root('PI_CODING_AGENT_DIR','.pi/agent')),'sessions'),(f,n)=>n.endsWith('.jsonl') && !f.endsWith(path.join('observation-pack','ledger.jsonl')),chatLog);
    else if (agent === 'kimi') walk(path.join(present(root('KIMI_CODE_HOME','.kimi-code')),'sessions'),(_f,n)=>n==='wire.jsonl',kimi);
    else if (agent === 'opencode') add(path.join(present(path.join(xdg,'opencode')),'opencode.db'),opencode);
    else if (agent === 'goose') {
      for (const dir of [path.join(xdg,'goose'),path.join(xdg,'Block/goose'),path.join(base,'Library/Application Support/Block/goose'),path.join(root('APPDATA','AppData/Roaming'),'Block/goose/data')])
        add(path.join(present(dir),'sessions/sessions.db'),goose);
    } else {
      const dirs = {codebuddy:['.codebuddy'],workbuddy:['.workbuddy','.workbuddy-ai'],qoder:['.qoder','.qoder-cn']}[agent];
      for (const dir of dirs) projectLogs(path.join(base,dir));
    }

    for (const [file,task] of tasks) {
      details.files_discovered++;
      const ctx = context(file);
      ctx.agent = agent;
      try {
        const sidecar = task.projectFile ?? (agent === 'kimi' ? path.join(path.dirname(file),'state.json') : null);
        if (sidecar && stat(sidecar)?.isFile()) {
          try {
            const raw = fs.readFileSync(sidecar,'utf8').trim();
            ctx.project = agent === 'kimi' ? JSON.parse(raw).workDir : raw;
          } catch(e) { note(sidecar,e); }
        }
        await task.parse(file,ctx);
        details.files_parsed++;
        if (!task.aux) {
          details.tool_usage_supported = true;
          details.rate_limit_supported ||= !['antigravity','goose'].includes(agent);
        }
        for (const e of ctx.events) events.push({...e,agent});
        for (const item of ctx.cache ?? []) cache.push(item);
        for (const pair of ctx.derived ?? []) derived.push(pair);
        if (ctx.owner && ctx.owner !== ctx.session) owners.push([agent, ctx.session, ctx.owner]);
        for (const triple of ctx.owners ?? []) owners.push(triple);
        for (const key of Object.keys(filtered)) filtered[key] += ctx.filtered[key] ?? 0;
        details.missing_timestamps += ctx.missingTime;
      } catch (e) {
        details.files_failed++;
        note(file,e);
      }
    }
    if (details.errors.length || details.missing_timestamps) details.status = 'partial_error';
    else if (details.files_parsed) details.status = 'ok';
    results.push(details);
  }
  return {events,cache,derived,owners,adapters:results,filtered};
}
