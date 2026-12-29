import type { SharedModelOption } from './shared/experienceModels';
import { getSharedModelThinkingMode } from './sharedModelThinking';

type Status={state?:string;message?:string;remaining?:number;enabled?:boolean;models?:SharedModelOption[]};
async function json(response:Response):Promise<Status> {
  const result=await response.json();
  if (!response.ok) throw new Error(result.message || '体验服务暂不可用');
  return result;
}
function wait(signal:AbortSignal) {
  return new Promise<void>((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},1200);
    signal.addEventListener('abort',abort,{once:true});
    if (signal.aborted) abort();
  });
}
export async function experienceFetch(target:'excalidraw'|'mermaid'|'image',init:RequestInit,modelId?:string):Promise<Response> {
  const id=crypto.randomUUID(), signal=init.signal || new AbortController().signal;
  signal.throwIfAborted();
  let queued = false;
  const cancel=()=>{if (!queued) return;void fetch(`/api/experience/tasks?id=${id}`,{method:'DELETE',keepalive:true}).catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try {
    // Establish the signed anonymous credential; no login or grant action required.
    const status = await json(await fetch('/api/experience',{signal,cache:'no-store'}));
    if (status.enabled === false) throw new Error('共享模型暂未开放，请配置自有 API。 / Shared models are unavailable.');
    const model = status.models?.find(item => modelId ? item.id === modelId : item.isDefault);
    const resolvedModelId=model?.id??modelId;
    if (modelId && status.models && !model) throw new Error('所选共享模型当前不可用，请在模型配置中重新选择。 / Select an available shared model.');
    if (target === 'image' && model && !model.supportsImage) {
      throw new Error(status.models?.some(item=>item.supportsImage)
        ? '当前共享模型不支持图片输入，请选择支持图片的模型。附件已保留。 / Choose an image-capable model.'
        : '当前内置模型不支持图片，请配置支持图片的自定义 API。附件已保留。 / Configure an image-capable custom API.');
    }
    const thinkingMode=model?.supportsThinking ? getSharedModelThinkingMode(model.id) : 'default';
    queued = true;
    await json(await fetch('/api/experience/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,target,modelId:resolvedModelId}),signal,cache:'no-store'}));
    const deadline=Date.now()+60_000;
    let ready=false, pollErrors=0;
    while (Date.now()<deadline) {
      signal.throwIfAborted();
      try {
        const res=await fetch(`/api/experience/tasks?id=${id}`,{signal,cache:'no-store'});
        if (res.status>=500 && ++pollErrors<=2) {
          await wait(signal);
          continue;
        }
        const result=await json(res);
        pollErrors=0;
        if (result.state==='ready') {ready=true;break;}
        if (result.state!=='queued') throw new Error('体验排队已结束，请重试');
        window.dispatchEvent(new CustomEvent('autoflow:experience-queue'));
        await wait(signal);
      } catch (error) {
        if (signal.aborted || !(error instanceof TypeError) || ++pollErrors>2) throw error;
        await wait(signal);
      }
    }
    if (!ready) throw new Error('体验排队超时，请稍后重试');
    signal.throwIfAborted();
    const headers=new Headers(init.headers);
    if(target!=='image')headers.set('Content-Type','application/json');
    const query = new URLSearchParams({id,target});
    if (resolvedModelId) query.set('model',resolvedModelId);
    if(thinkingMode!=='default')query.set('thinking',thinkingMode);
    const response=await fetch(`/api/experience/generate?${query}`,{...init,headers,signal,cache:'no-store'});
    if (!response.ok) {const result=await response.json().catch(()=>null);throw new Error(result?.message || '体验请求失败');}
    return response;
  } catch(error) {cancel();throw error;}
  finally {signal.removeEventListener('abort',cancel);window.dispatchEvent(new CustomEvent('autoflow:experience-refresh'));}
}
