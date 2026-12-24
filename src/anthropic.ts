import type {Input,Status} from './core.js';
export function fromAnthropic(message:{stop_reason?:string|null;content?:readonly {type:string;text?:string}[]}):Input{
 const statuses:Record<string,Status>={end_turn:'complete',max_tokens:'truncated',schema_enforcement_failed:'schema_failed',refusal:'refused',tool_use:'tool_use'};
 const key=message.stop_reason??'';
 const status=Object.hasOwn(statuses,key)?statuses[key]:'unknown';
 return {status,text:status==='complete'?(message.content?.filter(x=>x.type==='text').at(-1)?.text??''):''};
}
