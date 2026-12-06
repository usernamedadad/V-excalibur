import { AsyncLocalStorage } from 'node:async_hooks';

type Policy={imageInput?:boolean;freeModelId?:string;usage?:(promptTokens:number,completionTokens:number,receipt?:{attempt:number;complete:true})=>Promise<void>;attempt?:()=>Promise<number|void>};
const storage=new AsyncLocalStorage<Policy>();
export function isExperienceModelRequest():boolean {return Boolean(storage.getStore());}
export function withExperienceModelPolicy<T>(work:()=>T,usage?:Policy['usage'],imageInput=false,attempt?:Policy['attempt'],freeModelId?:string):T {return storage.run({usage,imageInput,attempt,freeModelId},work);}
export function experienceFreeModelId() {return storage.getStore()?.freeModelId;}
export async function reserveExperienceAttempt() {return await storage.getStore()?.attempt?.();}
export function experienceUsageRecorder(attempt:number|void) {
  const handler=storage.getStore()?.usage;
  return async(value:unknown)=>{if(!handler||!Number.isSafeInteger(attempt)||!attempt)return;
    const usage=validExperienceUsage(value);if(usage)await handler(usage.prompt,usage.completion,{attempt,complete:true}).catch(()=>{});};
}
function validExperienceUsage(value:unknown) {
  if(!value||typeof value!=='object')return;
  const {prompt_tokens:prompt,completion_tokens:completion}=value as Record<string,unknown>;
  if(typeof prompt==='number'&&typeof completion==='number'&&Number.isSafeInteger(prompt)&&prompt>=0
    &&Number.isSafeInteger(completion)&&completion>=0&&prompt+completion>0)return {prompt,completion};
}
export async function recordExperienceUsage(value:unknown) {
  const handler=storage.getStore()?.usage;
  if (!handler || !value || typeof value!=='object') return;
  const usage=validExperienceUsage(value);
  if(usage)await handler(usage.prompt,usage.completion).catch(()=>{});
}
export function enforceExperienceInput(messages:unknown):boolean {
  const enabled=Boolean(storage.getStore());
  if (!enabled) return false;
  const serialized=JSON.stringify(messages,(_key,value)=>{
    if (storage.getStore()?.imageInput && typeof value==='string' && value.startsWith('data:image/')) return '[server-prepared image]';
    return value;
  });
  if (enabled && Buffer.byteLength(serialized,'utf8')>131_072) throw new Error('体验请求内容过大，请简化画布或使用自己的模型');
  return enabled;
}
