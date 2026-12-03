import { AsyncLocalStorage } from 'node:async_hooks';

type Policy={imageInput?:boolean;freeModelId?:string;usage?:(promptTokens:number,completionTokens:number)=>Promise<void>;attempt?:()=>Promise<void>};
const storage=new AsyncLocalStorage<Policy>();
export function isExperienceModelRequest():boolean {return Boolean(storage.getStore());}
export function withExperienceModelPolicy<T>(work:()=>T,usage?:Policy['usage'],imageInput=false,attempt?:Policy['attempt'],freeModelId?:string):T {return storage.run({usage,imageInput,attempt,freeModelId},work);}
export function experienceFreeModelId() {return storage.getStore()?.freeModelId;}
export async function reserveExperienceAttempt() {await storage.getStore()?.attempt?.();}
export async function recordExperienceUsage(value:unknown) {
  const handler=storage.getStore()?.usage;
  if (!handler || !value || typeof value!=='object') return;
  const usage=value as {prompt_tokens?:unknown;completion_tokens?:unknown};
  const prompt=Number(usage.prompt_tokens),completion=Number(usage.completion_tokens);
  if (Number.isSafeInteger(prompt) && prompt>=0 && Number.isSafeInteger(completion) && completion>=0 && prompt+completion>0) await handler(prompt,completion).catch(()=>{});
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
