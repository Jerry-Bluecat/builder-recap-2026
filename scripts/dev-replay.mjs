import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { scan } from '../packages/collector/src/adapters/index.mjs';
import { aggregate } from '../packages/collector/src/aggregate.mjs';
import { cleanUserWithReason } from '../packages/collector/src/clean.mjs';
import { privateFile } from '../packages/collector/src/save.mjs';

const defaultCache = path.join(os.homedir(), '.builder-recap-2026', '.dev-cache', 'scan.json.zst');

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) throw new Error('未知参数 ' + arg);
    const key = arg.slice(2);
    const next = rest[i + 1];
    if (!next || next.startsWith('--')) opts[key] = true;
    else { opts[key] = next; i++; }
  }
  return { command, opts };
}

function writePrivateBytes(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.chmodSync(path.dirname(file), 0o700);
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, bytes, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function reapplyClean(snapshot) {
  const filtered = {
    child_session: snapshot.filtered?.child_session ?? 0,
    shell_or_meta: snapshot.filtered?.shell_or_meta ?? 0,
    a2a_or_automation: snapshot.filtered?.a2a_or_automation ?? 0
  };
  const events = [];
  for (const e of snapshot.events) {
    if (e.kind !== 'user') { events.push(e); continue; }
    const cleaned = cleanUserWithReason(e.value, e.agent);
    if (!cleaned.value) {
      if (cleaned.reason) filtered[cleaned.reason] = (filtered[cleaned.reason] ?? 0) + 1;
      continue;
    }
    events.push(cleaned.value === e.value ? e : { ...e, value: cleaned.value });
  }
  return { ...snapshot, events, filtered };
}

function runReplay(snapshot, opts) {
  const year = Number(opts.year ?? 2026);
  const systemTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timezone = new Intl.DateTimeFormat('en', { timeZone: opts.timezone }).resolvedOptions().timeZone;
  const result = aggregate(reapplyClean(snapshot), { year, timezone, systemTimezone });
  if (opts['out-dir']) {
    const dir = path.resolve(opts['out-dir']);
    for (const [name, obj] of [['report', result.report], ['style-sample', result.style], ['diagnostics', result.diagnostics]]) {
      privateFile(dir, name + '.json', JSON.stringify(obj) + '\n');
    }
  }
  const r = result.report, d = result.diagnostics;
  console.log(JSON.stringify({
    年份: year, 时区: timezone, 会话: r.total_sessions, 活跃天数: r.active_days,
    发言条数: r.chat_style.message_count, 均字数: r.chat_style.avg_chars,
    实测Token: r.observed_tokens, 恢复Token: r.recovered_tokens,
    国粹: r.swear_count, 国粹高频词: r.swear_top_word, 礼貌: r.polite_count,
    礼貌占比: +(r.chat_style.polite_share * 100).toFixed(1) + '%',
    人格: r.builder_persona.primary_code, 徽章: r.builder_persona.badges,
    过滤统计: d.filtered_user_messages, 礼貌分布: d.polite_breakdown, 国粹分布: d.swear_breakdown
  }, null, 2));
}

async function main() {
  const { command, opts } = parseArgs(process.argv.slice(2));
  const cacheFile = path.resolve(opts.cache ?? defaultCache);
  if (command === 'capture') {
    const t0 = Date.now();
    const snapshot = await scan({ home: opts.home });
    writePrivateBytes(cacheFile, zstdCompressSync(Buffer.from(JSON.stringify(snapshot))));
    console.log(JSON.stringify({ cached: cacheFile, events: snapshot.events.length, elapsed_ms: Date.now() - t0 }));
    if (opts.replay) runReplay(snapshot, opts);
  } else if (command === 'replay') {
    if (!fs.existsSync(cacheFile)) throw new Error('尚未生成本地调试缓存，请先运行: node scripts/dev-replay.mjs capture');
    const t0 = Date.now();
    const snapshot = JSON.parse(zstdDecompressSync(fs.readFileSync(cacheFile)).toString('utf8'));
    runReplay(snapshot, opts);
    console.error('replay_ms:', Date.now() - t0);
  } else if (command === 'clear') {
    fs.rmSync(path.dirname(cacheFile), { recursive: true, force: true });
    console.log('已清理调试缓存:', path.dirname(cacheFile));
  } else {
    throw new Error('用法: node scripts/dev-replay.mjs <capture|replay|clear> [--timezone Asia/Shanghai] [--year 2026] [--out-dir <目录>] [--cache <文件>]');
  }
}

try { await main(); }
catch (e) { console.error(e.message); process.exitCode = 1; }
