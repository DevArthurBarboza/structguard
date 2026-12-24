import {performance} from 'node:perf_hooks';
import {writeFileSync,mkdirSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import Ajv from 'ajv';
import {jsonrepair} from 'jsonrepair';
import {repairJson} from 'llm-json-repair';
import {z} from 'zod';
import {createGuard,jsonSchema} from '../src/index.js';
import {corpus,schema,type Fixture} from './corpus.js';
const check=new Ajv({strict:true}).compile(schema);
const zSchema=z.strictObject({sku:z.string().min(1),stock:z.number().int().nonnegative(),price:z.number().nonnegative()});
const strict=createGuard({validator:jsonSchema(schema)});
const safe=createGuard({validator:jsonSchema(schema),extraction:'single',repair:'safe'});
type Outcome={ok:true;data:unknown}|{ok:false};
type Run=(f:Fixture)=>Outcome;
const raw=(f:Fixture)=>typeof f.input==='string'?f.input:f.input.text;
function parse(s:string):Outcome{try{const data=JSON.parse(s);return check(data)?{ok:true,data}:{ok:false}}catch{return {ok:false}}}
const methods:Record<string,Run>={
 'parse+ajv':f=>parse(raw(f)),
 'jsonrepair+ajv':f=>{try{return parse(jsonrepair(raw(f)))}catch{return {ok:false}}},
 'llm-json-repair+zod':f=>{const r=repairJson(raw(f),zSchema);return r.ok?{ok:true,data:r.value}:{ok:false}},
 'structguard-strict':f=>strict.validate(f.input),
 'structguard-safe':f=>safe.validate(f.input)
};
// Two comparisons: native text API and caller-side status filter for parity.
const results=[];const details=[];
for(const statusPolicy of ['native','external-status-filter'] as const){
 for(const [name,fn] of Object.entries(methods)){
  const run:Run=f=>statusPolicy==='external-status-filter'&&typeof f.input!=='string'&&f.input.status!=='complete'?{ok:false}:fn(f);
  const byCategory:Record<string,{n:number;correctAccept:number;correctReject:number;falseAccept:number;falseReject:number;wrongValue:number}>={};
  for(const f of corpus){
   const r=run(f);const x=byCategory[f.category]??={n:0,correctAccept:0,correctReject:0,falseAccept:0,falseReject:0,wrongValue:0};x.n++;
   let classification:string;
   if(f.expected===null){if(r.ok){x.falseAccept++;classification='falseAccept'}else{x.correctReject++;classification='correctReject'}}
   else if(!r.ok){x.falseReject++;classification='falseReject'}
   else if(isDeepStrictEqual(r.data,f.expected)){x.correctAccept++;classification='correctAccept'}
   else{x.wrongValue++;classification='wrongValue'}
   details.push({statusPolicy,name,id:f.id,category:f.category,classification});
  }
  const total=Object.values(byCategory).reduce((a,v)=>{for(const k of Object.keys(a) as (keyof typeof a)[])a[k]+=v[k];return a},{n:0,correctAccept:0,correctReject:0,falseAccept:0,falseReject:0,wrongValue:0});
  // Single-process, small corpus exploratory latency; not PRD hardware-target benchmark.
  for(let i=0;i<240;i++)run(corpus[i]);
  const durations:number[]=[];
  for(let i=0;i<2400;i++){const start=performance.now();run(corpus[i%240]);durations.push(performance.now()-start)}
  durations.sort((a,b)=>a-b);
  results.push({statusPolicy,name,...total,p50Ms:durations[Math.floor(durations.length*.5)],p95Ms:durations[Math.floor(durations.length*.95)],byCategory});
 }
}
mkdirSync('out',{recursive:true});writeFileSync('out/corpus.json',JSON.stringify(corpus,null,2));writeFileSync('out/bench.json',JSON.stringify({node:process.version,results,details},null,2));
console.table(results.map(({byCategory,...x})=>x));
