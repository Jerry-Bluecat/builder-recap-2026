import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scan } from '../packages/collector/src/adapters/index.mjs';
import { aggregate } from '../packages/collector/src/aggregate.mjs';
import { privateFile, save } from '../packages/collector/src/save.mjs';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const webDir = path.join(root, 'packages/web');

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 15)) {
    console.error(`需要 Node.js >= 22.15.0（当前为 v${process.versions.node}），请先升级 Node.js。`);
    process.exit(1);
  }
}

function parseArgs(argv) {
  let year = 2026;
  let timezone;
  let home;
  let noOpen = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--year' && argv[i + 1]) year = Number(argv[++i]);
    else if (argv[i] === '--timezone' && argv[i + 1]) timezone = argv[++i];
    else if (argv[i] === '--home' && argv[i + 1]) home = argv[++i];
    else if (argv[i] === '--no-open') noOpen = true;
  }
  return { year, timezone, home, noOpen };
}

function findFreePort(start = 5173) {
  return new Promise((resolve, reject) => {
    const tryPort = port => {
      const server = net.createServer();
      server.unref();
      server.on('error', () => tryPort(port + 1));
      server.listen(port, '127.0.0.1', () => {
        server.close(err => (err ? reject(err) : resolve(port)));
      });
    };
    tryPort(start);
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch { /* waiting for vite */ }
    await new Promise(r => setTimeout(r, 250));
  }
  return false;
}

function openTarget(target) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', target] : [target];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.unref();
}

async function main() {
  checkNodeVersion();
  const { year, timezone, home, noOpen } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(path.join(webDir, 'node_modules'))) {
    console.log('首次运行，正在安装前端依赖...');
    const install = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--prefix', webDir, 'ci'], { stdio: 'inherit' });
    if (install.status !== 0) process.exit(install.status ?? 1);
  }

  console.log(`正在本机只读扫描 ${year} 年 AI 会话记录...`);
  const systemTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const resolvedTz = new Intl.DateTimeFormat('en', { timeZone: timezone }).resolvedOptions().timeZone;
  const outDir = path.join(home ? path.resolve(home) : os.homedir(), '.builder-recap-2026', 'local-run');
  const { report, style, diagnostics } = aggregate(await scan({ home }), { year, timezone: resolvedTz, systemTimezone });
  for (const [name, data] of [['report', report], ['style-sample', style], ['diagnostics', diagnostics]]) {
    privateFile(outDir, `${name}.json`, JSON.stringify(data) + '\n');
  }

  const egg = diagnostics.easter_eggs?.[0];
  console.log(`扫描完成：共 ${report.total_sessions} 次会话 · 活跃 ${report.active_days} 天 · 人格 ${report.builder_persona.primary_code}`);
  if (egg) console.log(`彩蛋：${egg.message}`);

  const port = await findFreePort(5173);
  const origin = `http://127.0.0.1:${port}`;
  const htmlPath = save(origin, { dir: outDir, confirmed: true, noOpen: true });

  console.log(`正在启动本地预览页 (${origin})，所有数据仅在浏览器本地渲染，零上传...`);
  const vite = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--prefix', webDir, 'run', 'dev', '--', '--port', String(port), '--strictPort', '--bypass-lock'], { stdio: 'inherit' });
  const stop = () => { vite.kill('SIGTERM'); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  if (await waitForHttp(origin)) {
    const target = report.total_sessions > 0 ? htmlPath : origin;
    if (report.total_sessions === 0) console.log('本机未扫描到 2026 会话记录，已打开首页（可先看示例报告或拖入 report.json）。');
    console.log(`\n预览已就绪：${origin}`);
    console.log(`如浏览器未自动弹出，请手动打开：${target}`);
    console.log('按 Ctrl+C 结束本地预览。');
    if (!noOpen) openTarget(target);
  }
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
