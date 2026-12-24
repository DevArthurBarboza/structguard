import Ajv from 'ajv';
import type {Validator} from './core.js';
export function jsonSchema(schema:object|boolean):Validator<unknown>{
 const ajv=new Ajv({strict:true,coerceTypes:false,useDefaults:false,removeAdditional:false,ownProperties:true,allErrors:false});
 const check=ajv.compile(schema);
 if('$async' in check && check.$async)throw new Error('Async schema not supported');
 return data=>check(data)?{ok:true,data}:{ok:false,issues:[{code:'SCHEMA_MISMATCH',path:check.errors?.[0]?.instancePath}]};
}
