import { createHash, randomUUID } from 'node:crypto';
import { win32 as path } from 'node:path';
import { freezeDeep } from '../decision-core/canonical.js';

export interface PilotLabConfig { readonly labId: string; readonly owner: string; readonly allowedRoots: readonly string[]; readonly modelDirectory: string; readonly maxMemoryBytes: number; readonly initializationTimeoutMs: number; readonly inferenceTimeoutMs: number; }
export interface PilotLease { readonly labId: string; readonly owner: string; readonly token: string; readonly heartbeatAt: number; readonly expiresAt: number; }
export interface PilotProcessHandle { readonly pid: number; readonly generation: string; readonly labId: string; readonly owner: string; kill(): void; waitForExit(timeoutMs: number): Promise<boolean>; }
export interface PilotLabSnapshot { readonly labId: string; readonly owner: string; readonly active: boolean; readonly lease: PilotLease; readonly registeredPids: readonly number[]; readonly generations: readonly string[]; }
const nonempty=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0;
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function canonicalWindows(v:unknown):string|undefined {
  if(!nonempty(v)||! /^[a-z]:[\\/]/i.test(v)||v.slice(2).includes(':')||/[\u0000-\u001f]/.test(v))return undefined;
  // Logical boundary only; runner must resolve actual paths and reject reparse-point escapes.
  const normalized=path.normalize(v).toLowerCase();
  if(normalized.split('\\').some(part=>/[. ]$/.test(part)))return undefined;
  return normalized;
}
function within(child:string,roots:readonly string[]):boolean {const c=canonicalWindows(child);return !!c&&roots.some(root=>{const r=canonicalWindows(root);return !!r&&(c===r||c.startsWith(r.endsWith('\\')?r:r+'\\'));});}
/** In-memory guard only. No OS ownership, RSS or process exit is asserted here. */
export class PilotLabController {
  private readonly config:PilotLabConfig;
  private readonly lease:{labId:string;owner:string;token:string;heartbeatAt:number;expiresAt:number};
  private readonly processes=new Map<number,PilotProcessHandle>();
  private active=true;
  private cleanupPending:Promise<readonly number[]>|undefined;
  constructor(config:PilotLabConfig,now=Date.now()){
    if(!config||!nonempty(config.labId)||!nonempty(config.owner)||!Array.isArray(config.allowedRoots)||!config.allowedRoots.length||!config.allowedRoots.every(r=>!!canonicalWindows(r))||!within(config.modelDirectory,config.allowedRoots)||!positive(config.maxMemoryBytes)||!positive(config.initializationTimeoutMs)||!positive(config.inferenceTimeoutMs)||!time(now)||!Number.isSafeInteger(now+Math.max(config.initializationTimeoutMs,config.inferenceTimeoutMs)*2))throw new TypeError('INVALID_PILOT_LAB_CONFIG');
    this.config=freezeDeep(structuredClone(config));
    this.lease={labId:config.labId,owner:config.owner,token:createHash('sha256').update(`${config.labId}:${config.owner}:${randomUUID()}`).digest('hex'),heartbeatAt:now,expiresAt:now+Math.max(config.initializationTimeoutMs,config.inferenceTimeoutMs)*2};
  }
  private assertLease(now:number):void {if(!this.active||!time(now)||now<this.lease.heartbeatAt||now>=this.lease.expiresAt)throw new Error('LAB_INACTIVE_OR_LEASE_EXPIRED');}
  heartbeat(now=Date.now()):void {this.assertLease(now);const expiresAt=now+Math.max(this.config.initializationTimeoutMs,this.config.inferenceTimeoutMs)*2;if(!Number.isSafeInteger(expiresAt))throw new Error('INVALID_LEASE_TIME');this.lease.heartbeatAt=now;this.lease.expiresAt=expiresAt;}
  register(handle:PilotProcessHandle,now=Date.now()):void {this.assertLease(now);if(!handle||handle.labId!==this.config.labId||handle.owner!==this.config.owner||!positive(handle.pid)||!nonempty(handle.generation)||typeof handle.kill!=='function'||typeof handle.waitForExit!=='function'||this.processes.has(handle.pid)||[...this.processes.values()].some(p=>p.generation===handle.generation))throw new Error('PROCESS_OWNERSHIP_REJECTED');this.processes.set(handle.pid,Object.freeze({pid:handle.pid,generation:handle.generation,labId:handle.labId,owner:handle.owner,kill:handle.kill.bind(handle),waitForExit:handle.waitForExit.bind(handle)}));}
  /** The runner must supply measured RSS for the owned process, not a caller assertion of safety. */
  observeRss(pid:number,generation:string,bytes:number,now=Date.now()):void {this.assertLease(now);const p=this.processes.get(pid);if(!p||p.generation!==generation||!time(bytes))throw new Error('RSS_OBSERVATION_REJECTED');if(bytes>this.config.maxMemoryBytes){this.active=false;throw new Error('PILOT_MEMORY_LIMIT_EXCEEDED');}}
  snapshot():PilotLabSnapshot {return freezeDeep({labId:this.config.labId,owner:this.config.owner,active:this.active,lease:{...this.lease},registeredPids:[...this.processes.keys()].sort((a,b)=>a-b),generations:[...this.processes.values()].map(p=>p.generation).sort()});}
  async cleanup(timeoutMs:number):Promise<readonly number[]> {
    if(!positive(timeoutMs))throw new Error('INVALID_CLEANUP_TIMEOUT');
    if(this.cleanupPending)return this.cleanupPending;
    this.active=false;
    const execute=async()=>{const stopped:number[]=[];for(const p of this.processes.values()){try{p.kill();}catch{/* retain ownership unless exit confirmed */}}
      for(const [pid,p] of this.processes){try{if(await p.waitForExit(timeoutMs)){stopped.push(pid);this.processes.delete(pid);}}catch{/* unresolved process remains registered */}}
      return Object.freeze(stopped.sort((a,b)=>a-b));};
    this.cleanupPending=execute();try{return await this.cleanupPending;}finally{this.cleanupPending=undefined;}
  }
}
