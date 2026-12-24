export type Json = null|boolean|number|string|Json[]|{[key:string]:Json};
export type Status = 'complete'|'truncated'|'schema_failed'|'refused'|'tool_use'|'unknown';
export type Input = string|{text:string;status:Status};
export type Code = 'EMPTY'|'STATUS_REQUIRED'|'INCOMPLETE_RESPONSE'|'PROVIDER_SCHEMA_FAILED'|'REFUSED'|'UNEXPECTED_TOOL_USE'|'UNKNOWN_STATUS'|'LIMIT'|'AMBIGUOUS_JSON'|'INVALID_JSON'|'DUPLICATE_KEY'|'UNSAFE_KEY'|'UNSAFE_NUMBER'|'SCHEMA_MISMATCH'|'RULE_VIOLATION'|'VALIDATOR_ERROR'|'PROVIDER_ERROR'|'TIMEOUT'|'ABORTED'|'ATTEMPTS_EXHAUSTED'|'TRANSFORM_NOT_ALLOWED'|'RULE_ERROR';
export type Issue = {code:Code;path?:string};
export type Change = {kind:'extract_fence'|'extract_prose'|'trailing_comma';start:number;end:number};
export type AttemptSummary = {attempt:number;codes:Code[];changes:Change[]};
export type Result<T> = ({ok:true;data:T}|{ok:false;errors:Issue[]}) & {changes:Change[];attempts:number;history?:AttemptSummary[]};
export type Limits = {maxBytes:number;maxDepth:number;maxTokens:number;maxChanges:number;maxIssues:number};
const defaults:Limits={maxBytes:262144,maxDepth:64,maxTokens:50000,maxChanges:32,maxIssues:20};
const ceilings:Limits={maxBytes:1048576,maxDepth:128,maxTokens:200000,maxChanges:128,maxIssues:50};
export type Validator<T> = (value:Json)=>{ok:true;data:T}|{ok:false;issues:Issue[]};
export type Options<T> = {validator:Validator<T>;extraction?:'strict'|'single';repair?:'off'|'safe';requireStatus?:boolean;rules?:readonly ((data:T)=>boolean)[];limits?:Partial<Limits>};
class Rejection extends Error { constructor(readonly code:Code){super(code)} }
const fail=(code:Code):never=>{throw new Rejection(code)};
const ws=(c:string|undefined)=>c!==undefined&&' \n\r\t'.includes(c);
const badKeys=new Set(['__proto__','constructor','prototype']);
const statusErrors:Record<string,Code>={truncated:'INCOMPLETE_RESPONSE',schema_failed:'PROVIDER_SCHEMA_FAILED',refused:'REFUSED',tool_use:'UNEXPECTED_TOOL_USE',unknown:'UNKNOWN_STATUS'};

// Conservative grammar preflight; JSON.parse remains the final decoder.
function scan(s:string,safe:boolean,limits:Limits):number[]{
 let i=0,tokens=0;const edits:number[]=[];
 function space(){while(ws(s[i]))i++}
 function token(){if(++tokens>limits.maxTokens)fail('LIMIT')}
 function stringToken():string{
   token(); const start=i++; while(i<s.length){
     const c=s[i++]; if(c==='"'){try{return JSON.parse(s.slice(start,i)) as string}catch{fail('INVALID_JSON')}}
     if(c==='\\'){if(i>=s.length)fail('INVALID_JSON');i++}
     else if(c.charCodeAt(0)<32)fail('INVALID_JSON');
   } return fail('INVALID_JSON');
 }
 function numberToken(){
   token();const m=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;m.lastIndex=i;const match=m.exec(s);if(!match)return fail('INVALID_JSON');
   const raw=match[0],n=Number(raw);i=m.lastIndex;
   // Reject nonzero underflow and integer rounding, including decimal/exponent spellings.
   const [mantissa,exp='0']=raw.split(/[eE]/);
   const unsigned=mantissa.replace(/^-/,'');
   const frac=unsigned.split('.')[1]?.length??0;
   const digits=unsigned.replace('.','').replace(/^0+/,'');
   const scale=Number(exp)-frac;
   const exactInteger=!digits||scale>=0||(Number.isFinite(scale)&&-scale<=digits.length&&/^0*$/.test(digits.slice(scale)));
   if((Number.isInteger(n)&&!exactInteger)||!Number.isFinite(n)|| (Number.isInteger(n)&&!Number.isSafeInteger(n)) || (n===0&&/[1-9]/.test(raw.split(/[eE]/)[0])))fail('UNSAFE_NUMBER');
 }
 function value(depth:number):void{
   space();if(depth>limits.maxDepth)fail('LIMIT');const c=s[i];
   if(c==='"'){stringToken();return}
   if(c==='{'||c==='['){
     token();i++;space();const obj=c==='{',close=obj?'}':']';const keys=new Set<string>();
     if(s[i]===close){i++;return}
     for(;;){
       space();
       if(obj){if(s[i]!=='"')fail('INVALID_JSON');const key=stringToken();if(badKeys.has(key))fail('UNSAFE_KEY');if(keys.has(key))fail('DUPLICATE_KEY');keys.add(key);space();if(s[i++]!==':')fail('INVALID_JSON')}
       value(depth+1);space();
       if(s[i]===close){i++;return}
       if(s[i]!==',')fail('INVALID_JSON');
       const comma=i++;space();
       if(s[i]===close){if(!safe)fail('INVALID_JSON');if(edits.length>=limits.maxChanges)fail('LIMIT');edits.push(comma);i++;return}
     }
   }
   for(const lit of ['true','false','null'])if(s.startsWith(lit,i)){token();i+=lit.length;return}
   if(c==='-'||(c!==undefined&&c>='0'&&c<='9')){numberToken();return}
   fail('INVALID_JSON');
 }
 value(0);space();if(i!==s.length)fail('INVALID_JSON');return edits;
}
function extract(raw:string,mode:Options<unknown>['extraction'],limits:Limits):{text:string;offset:number;changes:Change[]}{
 if(mode!=='single')return {text:raw,offset:0,changes:[]};
 const trimmed=raw.trimStart();
 if(/^[{"\[\-0-9]/.test(trimmed)||/^(?:true|false|null)(?:\s|$)/.test(trimmed))return {text:raw,offset:0,changes:[]};
 // Only a single entire fenced output, or one balanced object/array in plain prose.
 const fence=/^([ \t\r\n]*```(?:json)?[ \t]*\r?\n)([\s\S]*?)(\r?\n```[ \t\r\n]*)$/i.exec(raw);
 if(fence)return {text:fence[2],offset:fence[1].length,changes:[{kind:'extract_fence',start:0,end:fence[1].length},{kind:'extract_fence',start:fence[1].length+fence[2].length,end:raw.length}]};
 if(raw.includes('```'))fail('AMBIGUOUS_JSON');

 // Restrict prose wrappers to letters/whitespace/safe punctuation. No numbers or quotes.
 const begin=raw.search(/[\[{]/);if(begin<0)return {text:raw,offset:0,changes:[]};
 const prefix=raw.slice(0,begin);
 if(!/^[\p{L}\s:,.!?-]+$/u.test(prefix)||/\b(?:true|false|null)\b/i.test(prefix))fail('AMBIGUOUS_JSON');
 let stack:string[]=[];let quoted=false,escaped=false,end=-1;
 for(let i=begin;i<raw.length;i++){
  const c=raw[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}
  if(c==='"'){quoted=true;continue}
  if(c==='{'||c==='['){stack.push(c==='{'?'}':']');if(stack.length>limits.maxDepth)fail('LIMIT')}
  else if(c==='}'||c===']'){if(stack.pop()!==c)fail('INVALID_JSON');if(stack.length===0){end=i+1;break}}
 }
 if(end<0)return fail('INVALID_JSON');
 if(!/^[\p{L}\s:,.!?-]*$/u.test(raw.slice(end))||/\b(?:true|false|null)\b/i.test(raw.slice(end)))fail('AMBIGUOUS_JSON');
 return {text:raw.slice(begin,end),offset:begin,changes:[{kind:'extract_prose',start:0,end:begin},...(end<raw.length?[{kind:'extract_prose' as const,start:end,end:raw.length}]:[])]};
}
function same(a:unknown,b:unknown):boolean{
 if(Object.is(a,b))return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 if(!Array.isArray(b)&&Object.getPrototypeOf(b)!==Object.prototype&&Object.getPrototypeOf(b)!==null)return false;
 if(Reflect.ownKeys(b).some(k=>typeof k==='symbol'||(!Array.isArray(b)&&!Object.prototype.propertyIsEnumerable.call(b,k))))return false;
 if(Array.isArray(a)&&Array.isArray(b)&&a.length!==b.length)return false;
 const ak=Object.keys(a),bk=Object.keys(b);
 return ak.length===bk.length&&ak.every(k=>{const descriptor=Object.getOwnPropertyDescriptor(b,k);return !!descriptor&&'value' in descriptor&&same((a as Record<string,unknown>)[k],descriptor.value)});
}
function freeze<T>(v:T):T{if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v)}return v}
export function createGuard<T>(opt:Options<T>){
 if(!opt||typeof opt.validator!=='function'||(opt.extraction!==undefined&&!['strict','single'].includes(opt.extraction))||(opt.repair!==undefined&&!['off','safe'].includes(opt.repair))||(opt.requireStatus!==undefined&&typeof opt.requireStatus!=='boolean')||(opt.rules!==undefined&&(!Array.isArray(opt.rules)||opt.rules.some(r=>typeof r!=='function'))))throw new TypeError('Invalid guard configuration');
 const limits={...defaults,...opt.limits};
 for(const key of Object.keys(limits) as (keyof Limits)[]){if(!Object.hasOwn(defaults,key)||!Number.isSafeInteger(limits[key])||limits[key]<1||limits[key]>ceilings[key])throw new RangeError('Invalid guard limit: '+key)}
 const cfg={...opt,rules:[...(opt.rules??[])]};
 function validate(input:Input):Result<T>{
  let changes:Change[]=[];
  try{
    if(typeof input!=='string'){
      if(!input||typeof input!=='object')fail('INVALID_JSON');
      const status=Object.getOwnPropertyDescriptor(input,'status');
      if(!status||!('value' in status)||typeof status.value!=='string')fail('UNKNOWN_STATUS');
      if(status!.value!=='complete')fail(Object.hasOwn(statusErrors,status!.value)?statusErrors[status!.value]:'UNKNOWN_STATUS');
    }
    if(typeof input==='string'&&cfg.requireStatus)fail('STATUS_REQUIRED');
    const raw=typeof input==='string'?input:Object.getOwnPropertyDescriptor(input,'text')?.value;
    if(typeof raw!=='string')fail('INVALID_JSON');
    if(Buffer.byteLength(raw)>limits.maxBytes)fail('LIMIT');if(!raw.trim())fail('EMPTY');
    const candidate=extract(raw,cfg.extraction,limits);changes=candidate.changes;
    const edits=scan(candidate.text,cfg.repair==='safe',limits);
    if(edits.length+changes.length>limits.maxChanges)fail('LIMIT');
    let parsed=candidate.text;
    for(const i of edits.slice().sort((a,b)=>b-a)){parsed=parsed.slice(0,i)+parsed.slice(i+1);changes.push({kind:'trailing_comma',start:candidate.offset+i,end:candidate.offset+i+1})}
    if(edits.length)scan(parsed,false,limits);
    const data=JSON.parse(parsed) as Json;
    const tested=cfg.validator(structuredClone(data));
    if(!tested.ok){
      if(!Array.isArray(tested.issues)||tested.issues.length===0)fail('VALIDATOR_ERROR');
      // Never expose untrusted field names, raw text, or custom validator messages by default.
      return {ok:false,errors:tested.issues.slice(0,limits.maxIssues).map(()=>({code:'SCHEMA_MISMATCH'})),changes,attempts:1};
    }
    if(!same(data,tested.data))fail('TRANSFORM_NOT_ALLOWED');
    const readonly=freeze(data) as T;
    for(const rule of cfg.rules){let passed:unknown;try{passed=rule(readonly)}catch{fail('RULE_ERROR')}if(passed===false)fail('RULE_VIOLATION');if(passed!==true)fail('RULE_ERROR')}
    return {ok:true,data:readonly,changes,attempts:1};
  }catch(e){return {ok:false,errors:[{code:e instanceof Rejection?e.code:'VALIDATOR_ERROR'}],changes,attempts:1}}
 }
 async function execute(generate:(ctx:{attempt:number;mode:'initial'|'correct'|'regenerate';errors:Issue[];signal:AbortSignal})=>Promise<Input>,opts:{maxRetries?:number;allowRegeneration?:boolean;timeoutMs?:number;signal?:AbortSignal}={}):Promise<Result<T>>{
  const max=opts.maxRetries??0,timeout=opts.timeoutMs??15000;
  if(!Number.isInteger(max)||max<0||max>3||!Number.isInteger(timeout)||timeout<1||timeout>120000)throw new RangeError('Invalid recovery limits');
  const history:AttemptSummary[]=[];
  let attempts=0,mode:'initial'|'correct'|'regenerate'='initial',errors:Issue[]=[];
  const controller=new AbortController();let reason:Code='ABORTED';
  const cancel=()=>{if(!controller.signal.aborted){reason='ABORTED';controller.abort()}};opts.signal?.addEventListener('abort',cancel,{once:true});
  if(opts.signal?.aborted)cancel();
  const deadline=performance.now()+timeout;
  const timer=setTimeout(()=>{if(!controller.signal.aborted){reason='TIMEOUT';controller.abort()}},timeout);
  const failure=(code:Code):Result<T>=>({ok:false,errors:[{code}],changes:[],attempts,history:[...history]});
  try{
   while(attempts<=max){
    if(controller.signal.aborted)return failure(reason);
    if(performance.now()>=deadline)return failure('TIMEOUT');
    attempts++;
    let remove=()=>{};
    try{
     const abort=new Promise<never>((_,reject)=>{const handler=()=>reject(new Rejection(reason));controller.signal.addEventListener('abort',handler,{once:true});remove=()=>controller.signal.removeEventListener('abort',handler)});
     const input=await Promise.race([Promise.resolve().then(()=>generate({attempt:attempts,mode,errors,signal:controller.signal})),abort]);
     if(controller.signal.aborted)return failure(reason);
     const result=validate(input);result.attempts=attempts;
     history.push({attempt:attempts,codes:result.ok?[]:result.errors.map(e=>e.code),changes:result.changes.map(c=>({...c}))});result.history=[...history];
     if(performance.now()>=deadline)return failure('TIMEOUT');
     if(controller.signal.aborted)return failure(reason);
     if(result.ok)return result;
     errors=result.errors.map(e=>({code:e.code})); // never hand payload or dynamic paths to model
     const codes=errors.map(e=>e.code);
     if(codes.every(c=>['SCHEMA_MISMATCH','RULE_VIOLATION'].includes(c)))mode='correct';
     else if(opts.allowRegeneration&&codes.every(c=>['INCOMPLETE_RESPONSE','PROVIDER_SCHEMA_FAILED','INVALID_JSON','EMPTY','AMBIGUOUS_JSON'].includes(c)))mode='regenerate';
     else return result;
     if(attempts>max){if(max>0)result.errors.push({code:'ATTEMPTS_EXHAUSTED'});return result}
    }catch(e){return failure(e instanceof Rejection?e.code:'PROVIDER_ERROR')}finally{remove()}
   }return failure('PROVIDER_ERROR');
  }finally{clearTimeout(timer);opts.signal?.removeEventListener('abort',cancel)}
 }
 return {validate,execute};
}

export function validate<T>(input:Input,options:Options<T>):Result<T>{
 return createGuard(options).validate(input);
}
