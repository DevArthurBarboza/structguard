import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
for (const [name, module, moduleResolution] of [['cjs','NodeNext','NodeNext'],['esm','ES2022','Bundler']]) {
  const out='dist/'+name;
  rmSync(out,{recursive:true,force:true});
  execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--project','tsconfig.build.json','--module',module,'--moduleResolution',moduleResolution,'--outDir',out],{stdio:'inherit'});
  mkdirSync(out,{recursive:true});
  writeFileSync(out+'/package.json',JSON.stringify({type:name==='esm'?'module':'commonjs'})+'\n');
}
