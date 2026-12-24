import type {z} from 'zod';
import type {Validator} from './core.js';
export function zodValidator<S extends z.ZodType>(schema:S):Validator<z.output<S>>{
 return value=>{const result=schema.safeParse(value);return result.success?{ok:true,data:result.data}:{ok:false,issues:[{code:'SCHEMA_MISMATCH'}]}};
}
