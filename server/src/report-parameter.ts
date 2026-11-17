import { randomBytes } from 'node:crypto';
import type { FilterDef } from '../../shared/types.ts';
export interface ParameterLease { sourceId:string; sourcePage:string; buttonId:string; targetId:string; targetPage:string; filter:FilterDef; binding:string; expires:number }
/** Separate from refresh/export tokens. Single worker only; restarts fail closed. */
export function createReportParameters(now=Date.now) {
 const leases=new Map<string,ParameterLease>(), actors=new Map<string,number>();
 const cleanup=()=>{const t=now();for(const [k,v] of leases)if(v.expires<=t)leases.delete(k);for(const [k,v] of actors)if(v<=t)actors.delete(k);};
 return {
  admit(actor:string){cleanup();if(actors.has(actor)||actors.size>=1024||leases.size>=1024)return false;actors.set(actor,now()+2000);return true;},
  issue(value:Omit<ParameterLease,'expires'>){cleanup();if(leases.size>=1024)return null;const token=randomBytes(32).toString('hex');leases.set(token,{...value,expires:now()+300000});return token;},
  get(token:unknown){cleanup();return typeof token==='string'&&/^[0-9a-f]{64}$/.test(token)?leases.get(token):undefined;},
 };
}
