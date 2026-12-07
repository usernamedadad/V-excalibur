import { AsyncLocalStorage } from 'node:async_hooks';
import { ALIYUN_SHARED_OUTPUT_LIMIT } from './aliyunShared';

type Limits={fixedThinking?:'low';continuationLimit?:number};
type Policy=Limits&{imageInput?:boolean;freeModelId?:string;inputAccepted?:boolean;usage?:(promptTokens:number,completionTokens:number,receipt?:{attempt:number;complete:true})=>Promise<void>;attempt?:()=>Promise<number|void>};
const storage=new AsyncLocalStorage<Policy>();
export function isExperienceModelRequest():boolean {return Boolean(storage.getStore());}
export function withExperienceModelPolicy<T>(work:()=>T,usage?:Policy['usage'],imageInput=false,attempt?:Policy['attempt'],freeModelId?:string,limits:Limits={}):T {return storage.run({usage,imageInput,attempt,freeModelId,...limits},work);}
export function experienceFixedThinking(){return storage.getStore()?.fixedThinking;}
export function experienceOutputLimit(){return experienceFixedThinking() ? ALIYUN_SHARED_OUTPUT_LIMIT : undefined;}
export function assertExperienceOriginalInput(value:unknown){
  if(storage.getStore()&&Buffer.byteLength(JSON.stringify(value),'utf8')>131_072)
    throw new Error('当前请求和画布内容超过共享模型处理范围，请减少输入或选区后重试');
}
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
  const policy=storage.getStore();
  if (!policy) return false;
  const serialized=JSON.stringify(messages,(_key,value)=>{
    if (policy.imageInput && typeof value==='string' && value.startsWith('data:image/')) return '[server-prepared image]';
    return value;
  });
  // Admission bounds the initial context. Tool replies, reasoning and draft
  // corrections are server-generated continuation data, not new user input.
  // Keep a separate bounded allowance without truncating signed/tool history.
  const limit=policy.inputAccepted ? policy.continuationLimit ?? 1_048_576 : 131_072;
  if (Buffer.byteLength(serialized,'utf8')>limit) throw new Error(policy.inputAccepted
    ? '本次生成的上下文超过共享模型处理范围，请减少本次绘图内容后重试'
    : '当前请求和画布内容超过共享模型处理范围，请减少输入或选区后重试');
  policy.inputAccepted=true;
  return true;
}
