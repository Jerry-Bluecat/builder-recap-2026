import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root=fs.realpathSync(new URL('../',import.meta.url));
const destination=path.resolve(process.argv[2] ?? path.join(root,'dist'));
const modules=new Map(), builtins=new Map(), bodies=[];
const imported=/^import (.+?) from '([^']+)'(?: with \{ type: 'json' \})?;$/gm;

// Compile this project's static, acyclic ESM subset into lexical module scopes.
// Fail the build on unsupported syntax rather than publishing a partial collector.
function compile(file) {
  if (modules.has(file)) return modules.get(file);
  const name='module'+modules.size;
  modules.set(file,name);
  let source=fs.readFileSync(file,'utf8');
  if (file.endsWith('.json')) {
    bodies.push('const '+name+' = '+JSON.stringify(JSON.parse(source))+';');
    return name;
  }
  const exports=[];
  source=source.replace(imported,(_,binding,specifier)=>{
    let reference;
    if (specifier.startsWith('node:')) {
      if (!builtins.has(specifier)) builtins.set(specifier,'native'+builtins.size);
      reference=builtins.get(specifier);
      if (!binding.startsWith('{')) reference+='.default';
    } else reference=compile(path.resolve(path.dirname(file),specifier));
    return 'const '+binding+' = '+reference+';';
  }).replace(/^export ((?:async )?(?:function\*?|const) (\w+))/gm,(_,declaration,symbol)=>{
    exports.push(symbol);
    return declaration;
  });
  if (/^(?:import|export) /m.test(source)) throw new Error('不支持的模块声明 '+file);
  const entry=file.endsWith('/cli.mjs') || file.endsWith('\\cli.mjs');
  bodies.push('const '+name+' = '+(entry ? 'await (async ' : '(')+'() => {\n'+source+'\nreturn {'+exports.join(', ')+'};\n})();');
  return name;
}
compile(path.join(root,'packages/collector/src/cli.mjs'));
const imports=[...builtins].map(([specifier,name])=>'import * as '+name+' from '+JSON.stringify(specifier)+';');
const artifact=[...imports,...bodies,''].join('\n');
const filename='builder-recap-2026.mjs';
const sha256=createHash('sha256').update(artifact).digest('hex');
const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
fs.mkdirSync(destination,{recursive:true});
fs.writeFileSync(path.join(destination,filename),artifact);
fs.writeFileSync(path.join(destination,'manifest.json'),JSON.stringify({version,minNodeVersion:'22.15.0',sha256,url:'./'+filename,platforms:['darwin','linux','win32']},null,2)+'\n');
console.log(filename+'  sha256 '+sha256);
