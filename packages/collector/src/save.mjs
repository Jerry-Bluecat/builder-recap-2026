import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateReport } from './validate.mjs';

export function privateFile(dir,name,content) {
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const temp=path.join(dir,'.recap-'+randomUUID());
  try {
    fs.writeFileSync(temp,content,{flag:'wx',mode:0o600});
    fs.renameSync(temp,path.join(dir,name));
  } finally { fs.rmSync(temp,{force:true}); }
}

export function siteOrigin(raw) {
  const site=new URL(raw);
  const pathname=site.pathname.replace(/\/+$/,'');
  if (!['http:','https:'].includes(site.protocol) || site.username || site.password || site.search || site.hash)
    throw new Error('站点必须是 HTTP(S) 源地址');
  if (pathname && !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(pathname))
    throw new Error('站点路径仅允许安全静态子路径');
  return site.origin+pathname;
}

export function save(site,{dir,confirmed,noOpen=false}) {
  if (confirmed!==true || !dir) throw new Error('save 需要 --confirmed 和 --dir');
  const origin=siteOrigin(site);
  const report=validateReport(JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8')));
  const encoded=Buffer.from(JSON.stringify(report)).toString('base64url');
  const target=origin+'/2026?import=1#'+encoded;
  const html='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>打开本地年报</title><script>location.replace('+JSON.stringify(target).replaceAll('<','\\u003c')+')</script></html>';
  privateFile(dir,'open-report.html',html);
  const file=path.resolve(dir,'open-report.html');
  if (!noOpen) {
    const executable=process.platform==='darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open';
    if (typeof process.execve==='function' && fs.existsSync(executable)) {
      try { process.execve(executable,[executable,file],process.env); }
      catch { /* The local file also works on headless machines. */ }
    }
    process.stderr.write('请用浏览器打开 '+file+'\n');
  }
  return file;
}
