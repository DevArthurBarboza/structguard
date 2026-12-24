import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const npm=process.platform==='win32'?'npm.cmd':'npm';
const root=process.cwd(), consumer=mkdtempSync(join(tmpdir(),'structguard-consumer-'));
const run=(cmd,args,cwd=root)=>execFileSync(cmd,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','inherit']});
try{
 const result=JSON.parse(run(npm,['pack','--ignore-scripts','--json','--pack-destination',consumer]))[0];
 const tarball=join(consumer,result.filename);
 assert.ok(result.files.every(f=>/^(dist\/(cjs|esm)\/|README.md$|LICENSE$|CHANGELOG.md$|package.json$)/.test(f.path)));
 writeFileSync(join(consumer,'package.json'),JSON.stringify({name:'smoke-consumer',private:true}));
 run(npm,['install','--ignore-scripts','--no-audit','--no-fund',tarball],consumer);
 assert.ok(!readFileSync(join(consumer,'package-lock.json'),'utf8').includes('llm-json-repair'));
 assert.ok(!readFileSync(join(consumer,'package-lock.json'),'utf8').includes('jsonrepair'));
 run(process.execPath,['-e',"const {createGuard,jsonSchema}=require('structguard');const assert=require('node:assert/strict');assert.equal(createGuard({validator:jsonSchema(true)}).validate('null').ok,true)"],consumer);
 run(process.execPath,['--input-type=module','-e',"import { createGuard } from 'structguard/core';import {jsonSchema} from 'structguard/json-schema';import assert from 'node:assert/strict';assert.equal(createGuard({validator:jsonSchema(true)}).validate('null').ok,true)"],consumer);
 run(process.execPath,['--input-type=module','-e',"import {createGuard,jsonSchema} from 'structguard';if(!createGuard({validator:jsonSchema(true)}).validate('null').ok)throw Error('ESM failed')"],consumer);
 // Install optional Zod peer only in this consumer and validate its package export.
 const zodVersion=JSON.parse(readFileSync(join(root,'node_modules/zod/package.json'),'utf8')).version;
 run(npm,['install','--ignore-scripts','--no-audit','--no-fund','zod@'+zodVersion],consumer);
 const smoke=join(consumer,'smoke.mts');writeFileSync(smoke,"import {createGuard} from 'structguard/core';import {zodValidator} from 'structguard/zod';import {z} from 'zod';const r=createGuard({validator:zodValidator(z.object({sku:z.string()}))}).validate('{\"sku\":\"x\"}');if(r.ok){const v:string=r.data.sku;console.log(v)}");
 run(process.execPath,[resolve(root,'node_modules/typescript/bin/tsc'),'--noEmit','--strict','--skipLibCheck','--module','NodeNext','--moduleResolution','NodeNext',smoke],consumer);
 console.log('Package smoke checks passed:',result.filename,'packed bytes:',result.size,'files:',result.files.length);
}finally{rmSync(consumer,{recursive:true,force:true})}
