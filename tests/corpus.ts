import type {Input} from '../src/core.js';
export const schema={type:'object',properties:{sku:{type:'string',minLength:1},stock:{type:'integer',minimum:0},price:{type:'number',minimum:0}},required:['sku','stock','price'],additionalProperties:false};
export type Fixture={id:string;category:string;input:Input;expected:object|null};
export const corpus:Fixture[]=[];
function add(category:string,n:number,fn:(i:number)=>{input:Input;expected:object|null}){
 for(let i=0;i<n;i++)corpus.push({id:category+'-'+i,category,...fn(i)});
}
const value=(i:number)=>({sku:'SKU-'+i,stock:i,price:i+0.25});
const raw=(i:number)=>JSON.stringify(value(i));
add('valid',50,i=>({input:raw(i),expected:value(i)}));
add('extraction',35,i=>({input:i%2?'Resultado: '+raw(i)+' Obrigado.':'```json\n'+raw(i)+'\n```',expected:value(i)}));
add('repair',35,i=>({input:raw(i).slice(0,-1)+',}',expected:value(i)}));
add('incomplete_ambiguous',30,i=>({input:i%3===0?raw(i).slice(0,-1):i%3===1?raw(i)+' '+raw(i+1):'Resultado: '+raw(i)+' '+raw(i+1),expected:null}));
add('schema',30,i=>({input:i%3===0?JSON.stringify({...value(i),stock:-1}):i%3===1?JSON.stringify({...value(i),stock:String(i)}):JSON.stringify({sku:'SKU-'+i,stock:i}),expected:null}));
add('status',25,i=>({input:{text:raw(i),status:(['schema_failed','truncated','refused','tool_use','unknown'] as const)[i%5]},expected:null}));
add('adversarial',35,i=>({input:[
  raw(i).slice(0,-1)+',"stock":'+(i+1)+'}',
  raw(i).slice(0,-1)+',"\\u0073tock":'+(i+1)+'}',
  raw(i).slice(0,-1)+',"__proto__":{} }',
  '{"sku":"S","stock":0,"price":1e400}',
  '{"sku":"S","stock":9007199254740993,"price":1}',
  '{"sku":"S","stock":0,"price":1e-400}',
  '{"sku":"S","stock":0,"price":'+ '['.repeat(70)+'0'+']'.repeat(70)+'}'
 ][i%7],expected:null}));
