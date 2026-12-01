import fs from 'node:fs';
import path from 'node:path';
import { scan } from './adapters/index.mjs';
import { aggregate } from './aggregate.mjs';
import { validateReport } from './validate.mjs';
import { privateFile, save, siteOrigin } from './save.mjs';

function options(args,names,flags=[]) {
  const result={};
  for (let i=0;i<args.length;i++) {
    const key=args[i].slice(2);
    if (!args[i].startsWith('--') || !names.includes(key) || Object.hasOwn(result,key)) throw new Error('未知或重复参数 '+args[i]);
    if (flags.includes(key)) result[key]=true;
    else {
      const value=args[++i];
      if (!value || value.startsWith('--')) throw new Error('缺少参数 --'+key);
      result[key]=value;
    }
  }
  return result;
}

async function main([command,...args]) {
  if (command==='preview') {
    const opts=options(args,['year','timezone','out-dir','home','site']);
    const year=Number(opts.year ?? 2026);
    if (!Number.isInteger(year) || year<2024 || year>2035) throw new Error('年份须在 2024–2035');
    const systemTimezone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const timezone=new Intl.DateTimeFormat('en',{timeZone:opts.timezone}).resolvedOptions().timeZone;
    if (opts.site) siteOrigin(opts.site);
    const dir=path.resolve(opts['out-dir'] ?? '.');
    const {report,style,diagnostics}=aggregate(await scan({home:opts.home}),{year,timezone,systemTimezone});
    for (const [file,obj] of [['report',report],['style-sample',style],['diagnostics',diagnostics]]) privateFile(dir,file+'.json',JSON.stringify(obj)+'\n');
    const egg=diagnostics.easter_eggs?.[0];
    console.log(JSON.stringify({年份:year,会话:report.total_sessions,活跃天数:report.active_days,实测Token:report.observed_tokens,恢复Token:report.recovered_tokens,人格:report.builder_persona.primary_code,目录:dir,...(egg ? {彩蛋:egg.message} : {})}));
  } else if (command==='validate' && args.length===1) {
    validateReport(JSON.parse(fs.readFileSync(args[0],'utf8')));
    console.log('报告校验通过');
  } else if (command==='save') {
    const [site,...rest]=args;
    const opts=options(rest,['confirmed','dir','no-open'],['confirmed','no-open']);
    console.log(save(site,{dir:opts.dir,confirmed:opts.confirmed,noOpen:opts['no-open']}));
  } else throw new Error('用法：preview [选项] / validate <report.json> / save <site> --confirmed --dir <目录>');
}

try { await main(process.argv.slice(2)); }
catch (e) { console.error(e.message); process.exitCode=1; }
