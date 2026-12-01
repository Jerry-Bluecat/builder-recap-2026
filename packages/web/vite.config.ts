import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('../..', import.meta.url));
const buildCollectorScript = path.join(root, 'scripts/build-collector.mjs');
const startDoc = path.join(root, 'docs/start.md');
const distCollector = path.join(root, 'dist');
const PUBLIC_SITE = 'https://simonlau4.github.io/builder-recap-2026';

function ensureCollector(outDir: string) {
  execFileSync(process.execPath, [buildCollectorScript, outDir], { stdio: 'pipe' });
}

function collectorStatic(): Plugin {
  const serve = (reqUrl: string | undefined, host: string | undefined, base: string) => {
    if (!reqUrl) return null;
    const clean = reqUrl.split('?')[0];
    const prefix = base.replace(/\/+$/, '') + '/collector/';
    if (!clean.startsWith(prefix)) return null;
    const name = clean.slice(prefix.length);
    if (name === 'start.md') {
      let md = fs.readFileSync(startDoc, 'utf8');
      if (host && /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host)) {
        md = md.replaceAll(PUBLIC_SITE, `http://${host}${base.replace(/\/+$/, '')}`);
      }
      return { type: 'text/markdown; charset=utf-8', body: md };
    }
    if (name === 'manifest.json' || name === 'builder-recap-2026.mjs') {
      const target = path.join(distCollector, name);
      if (!fs.existsSync(target)) ensureCollector(distCollector);
      const type = name.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/javascript; charset=utf-8';
      return { type, body: fs.readFileSync(target, 'utf8') };
    }
    return null;
  };
  let base = '/';
  let outDir = '';
  return {
    name: 'collector-static',
    configResolved(cfg) {
      base = cfg.base;
      outDir = path.resolve(cfg.root, cfg.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const hit = serve(req.url, req.headers.host, base);
        if (!hit) return next();
        res.setHeader('Content-Type', hit.type);
        res.end(hit.body);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const hit = serve(req.url, req.headers.host, base);
        if (!hit) return next();
        res.setHeader('Content-Type', hit.type);
        res.end(hit.body);
      });
    },
    closeBundle() {
      const collectorOut = path.join(outDir, 'collector');
      ensureCollector(collectorOut);
      fs.copyFileSync(startDoc, path.join(collectorOut, 'start.md'));
      const indexHtml = path.join(outDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        fs.copyFileSync(indexHtml, path.join(outDir, '2026.html'));
        fs.copyFileSync(indexHtml, path.join(outDir, '404.html'));
      }
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    },
  };
}

const api = { '/api': { target: process.env.RECAP_API ?? 'http://127.0.0.1:3000', changeOrigin: false } };

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), collectorStatic()],
  server: { port: 5173, host: '127.0.0.1', proxy: api, fs: { allow: [root] } },
  preview: { port: 4173, host: '127.0.0.1', proxy: api },
});
