import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuard,jsonSchema,zodValidator,validate} from '../src/index.js';
import {z} from 'zod';
const guard=createGuard({validator:jsonSchema(true),extraction:'single',repair:'safe'});
const code=(input:Parameters<typeof guard.validate>[0])=>{const r=guard.validate(input);return r.ok?'OK':r.errors[0].code};
test('valid JSON containing fence markers is preserved',()=>{assert.equal(code('{"message":"```json"}'),'OK');assert.equal(code('```json\n{"message":"```"}\n```'),'OK')});
test('ambiguous scalar suffix or prefix is rejected',()=>{for(const input of ['Result: {"x":1} null','Result true: {"x":1}','Result: {"x":1} false'])assert.equal(code(input),'AMBIGUOUS_JSON')});
test('rounded fractional numbers are not silently accepted as integers',()=>{for(const input of ['1.0000000000000001','9007199254740991.1','-0.99999999999999999'])assert.equal(code(input),'UNSAFE_NUMBER');for(const input of ['1.0','100e-2','0.25','0e-500'])assert.equal(code(input),'OK')});
test('configuration limits and invalid options',()=>{assert.throws(()=>createGuard({validator:jsonSchema(true),limits:{maxDepth:129}}));assert.throws(()=>createGuard({validator:jsonSchema(true),limits:{maxBytes:0}}));const g=createGuard({validator:jsonSchema(true),limits:{maxBytes:3}});assert.equal(g.validate('null').ok,false)});
test('limits enforce depth, tokens and edits',()=>{const g=createGuard({validator:jsonSchema(true),repair:'safe',limits:{maxDepth:2,maxTokens:5,maxChanges:1}});for(const input of ['[[[1]]]','[1,2,3,4,5,6]','[[1,],]'])assert.equal(g.validate(input).ok,false)});
test('validator and rules do not leak raw data',()=>{const g=createGuard({validator:jsonSchema({type:'object',additionalProperties:false})});const r=g.validate('{"PRIVATE_FIELD_NAME":1}');assert.equal(r.ok,false);assert.ok(!JSON.stringify(r).includes('PRIVATE_FIELD_NAME'));const rule=createGuard({validator:jsonSchema(true),rules:[()=>{throw Error('PRIVATE_SECRET')}]});assert.equal(rule.validate('1').ok,false);assert.ok(!JSON.stringify(rule.validate('1')).includes('PRIVATE_SECRET'))});
test('validators returning no diagnostics fail closed',()=>{const g=createGuard({validator:()=>({ok:false,issues:[]})});const r=g.validate('1');assert.equal(r.ok,false);if(!r.ok)assert.equal(r.errors[0].code,'VALIDATOR_ERROR')});
test('transforms creating sparse arrays/accessors are rejected',()=>{const a=createGuard({validator:()=>({ok:true,data:new Array(1)})});assert.equal(a.validate('[]').ok,false);let accessed=false;const b=createGuard({validator:()=>({ok:true,data:Object.defineProperty({},'a',{enumerable:true,get(){accessed=true;return 1}})})});assert.equal(b.validate('{"a":1}').ok,false);assert.equal(accessed,false)});
test('malformed runtime envelopes fail closed without getter execution',()=>{let accessed=false;const envelope=Object.defineProperty({text:'null'},'status',{get(){accessed=true;return 'complete'}});assert.equal(guard.validate(envelope as never).ok,false);assert.equal(accessed,false);assert.equal(guard.validate(null as never).ok,false)});
test('attempt history and retry exhaustion',async()=>{const g=createGuard({validator:zodValidator(z.number())});const r=await g.execute(async()=>'"not a number"',{maxRetries:2});assert.equal(r.attempts,3);assert.equal(r.history?.length,3);assert.equal(r.ok,false);if(!r.ok)assert.equal(r.errors.at(-1)?.code,'ATTEMPTS_EXHAUSTED')});
test('one-shot public validate',()=>assert.equal(validate('null',{validator:jsonSchema(true)}).ok,true));
test('deterministic differential fuzz: 1000 valid and truncated documents',()=>{
 let state=41791;const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state};
 const val=(d:number):unknown=>{switch(rnd()%(d<3?6:4)){case 0:return null;case 1:return !!(rnd()%2);case 2:return (rnd()%100000)/100;case 3:return ['','a","b','x\\y','\n','😀','```'][rnd()%6];case 4:return [val(d+1),val(d+1)];default:return {['k'+rnd()%100]:val(d+1),x:val(d+1)}}};
 for(let i=0;i<1000;i++){const v={value:val(0)};const raw=JSON.stringify(v);const result=guard.validate(raw);assert.equal(result.ok,true,raw);if(result.ok)assert.deepEqual(result.data,v);assert.equal(guard.validate(raw.slice(0,-1)).ok,false);}
});
