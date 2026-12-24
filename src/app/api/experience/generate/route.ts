import { POST as nativeGenerate } from '@/app/api/excalidraw/stream/route';
import { POST as mermaidGenerate } from '@/app/api/mermaid/stream/route';
import { POST as imagePrepare } from '@/app/api/visual/prepare/route';
import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { readJsonBody, requestErrorResponse } from '@/lib/server/request';
import { experienceConfig } from '@/lib/server/experience/config';
import { experienceLedger, ExperienceError } from '@/lib/server/experience/ledger';
import { visitorId } from '@/lib/server/experience/identity';
import { meteredStream } from '@/lib/server/experience/meteredStream';
import { z } from 'zod';
import { withExperienceModelPolicy } from '@/lib/server/experience/modelPolicy';
import { readBoundedBody } from '@/lib/server/boundedBody';
import { experienceIpHash } from '@/lib/server/experience/requestLimits';
import { generationFailure, interruptionFailure, recordGenerationFailure, type GenerationFailure } from '@/lib/server/experience/diagnostics';
import { nativeGenerationTimeoutMs } from '@/lib/shared/reasoning';

import { DEFAULT_EXPERIENCE_MODEL, experienceModelId, sharedModelForRequest } from '@/lib/server/experience/models';
import { OPENROUTER_BASE_URL, OPENROUTER_OUTPUT_LIMIT } from '@/lib/server/experience/openRouter';
import { ALIYUN_SHARED_ACCOUNT, ALIYUN_SHARED_OUTPUT_LIMIT } from '@/lib/server/experience/aliyunShared';

export const runtime='nodejs';
export const maxDuration=1800;
const taskSchema=z.object({id:z.string().uuid(),target:z.enum(['excalidraw','mermaid','image']),modelId:experienceModelId.optional(),
  thinking:z.enum(['default','on','none']).default('default')});
export async function POST(request:Request) {
  let dispatched=false, uid='', id='';
  const startedAt=Date.now();
  let modelId='', target='';
  const settle=async(outcome:'succeeded'|'failed'|'cancelled',detail?:GenerationFailure)=>{
    await experienceLedger('settle',uid,{id,outcome});
    if(outcome!=='succeeded') await recordGenerationFailure({taskId:id,modelId,target,outcome},detail || {category:'internal_error',stage:'request'},startedAt);
  };
  try {
    assertLocalRequest(request);
    uid=visitorId(request) || '';
    if (!uid) return Response.json({message:'浏览器体验凭证已失效，请重试并允许本站 Cookie'},{status:401});
    const url=new URL(request.url);
    const parsed=taskSchema.safeParse({id:url.searchParams.get('id'),target:url.searchParams.get('target'),
      modelId:url.searchParams.get('model') ?? undefined,thinking:url.searchParams.get('thinking') ?? undefined});
    if (!parsed.success) return Response.json({message:'体验请求格式不正确'},{status:400});
    id=parsed.data.id;
    const image=parsed.data.target==='image';
    const config=experienceConfig();
    const selection = sharedModelForRequest(config.models, parsed.data.modelId, parsed.data.target);
    if ('error' in selection) return Response.json({message:selection.error},{status:422});
    modelId=selection.model.id;target=parsed.data.target;
    const thinking=selection.model.fixedThinking ? 'on' : parsed.data.thinking;
    const timeoutMs=Math.min(config.requestTimeoutMs,image?300_000:nativeGenerationTimeoutMs(thinking));
    if(parsed.data.thinking!=='default'&&!selection.model.supportsThinking)
      return Response.json({message:'此内置模型的思考开关尚未确认，请使用默认模式。'},{status:422});
    // The native request includes locally enabled graphic-library metadata.
    // This is not model context: each actual model call retains the independent
    // initial-input and continuation guards and the same attempt reservation.
    const jsonLimit=parsed.data.target==='excalidraw'?1_024_000:96_000;
    const json=image ? null : z.record(z.string(),z.unknown()).safeParse(await readJsonBody(request,jsonLimit));
    if(json&&!json.success)return Response.json({message:'体验请求格式不正确'},{status:400});
    let body: BodyInit;
    if (image) {
      const bytes=await readBoundedBody(request.body,4*1024*1024+64_000,request.signal);
      const form=await new Response(bytes,{headers:{'content-type':request.headers.get('content-type') || ''}}).formData();
      form.set('reasoningEffort',thinking);
      body=form;
    } else body=JSON.stringify({...json?.data,reasoningEffort:thinking});
    const grant=await experienceLedger('begin',uid,{id,target:parsed.data.target,modelId:selection.model.id,ip:experienceIpHash(request),timeoutMs,meteringVersion:2});
    dispatched=true;
    const account=config.accounts.find(account=>account.id===grant.account);
    if (!account || (grant.modelId || DEFAULT_EXPERIENCE_MODEL) !== selection.model.id
      || (selection.model.accountIds && !selection.model.accountIds.includes(account.id))) {
      throw new Error('共享模型配置已更新，请重新提交');
    }
    const headers=new Headers({'Content-Type':image ? request.headers.get('content-type') || '' : 'application/json','host':request.headers.get('host') || url.host,
      'x-autoflow-model':encodeURIComponent(JSON.stringify({apiKey:account.apiKey,baseUrl:account.baseUrl,modelId:grant.modelId || DEFAULT_EXPERIENCE_MODEL,
        ...(selection.model.fixedThinking ? {thinking:{protocol:'enable-thinking',on:{enable_thinking:true,reasoning_effort:selection.model.fixedThinking}}} : {}),
        ...(account.baseUrl === OPENROUTER_BASE_URL ? {maxOutputTokens:OPENROUTER_OUTPUT_LIMIT}
          : account.id === ALIYUN_SHARED_ACCOUNT ? {maxOutputTokens:ALIYUN_SHARED_OUTPUT_LIMIT} : {})}))});
    if (image) headers.delete('content-type'); // Request supplies the rebuilt multipart boundary.
    if (request.headers.get('origin')) headers.set('origin',request.headers.get('origin')!);
    if (image && request.headers.get('accept')?.includes('text/event-stream')) headers.set('accept','text/event-stream');
    // Only these trusted handlers receive an operator key. Client credentials are never forwarded.
    const path=image ? '/api/visual/prepare' : parsed.data.target==='excalidraw' ? '/api/excalidraw/stream' : '/api/mermaid/stream';
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(timeoutMs)]);
    const local=new Request(new URL(path,url),{method:'POST',headers,body,signal});
    const handler=image ? imagePrepare : parsed.data.target==='excalidraw' ? nativeGenerate : mermaidGenerate;
    const response=await withExperienceModelPolicy(()=>handler(local),
      (promptTokens,completionTokens,receipt)=>experienceLedger('usage',uid,{id,promptTokens,completionTokens,...receipt}).then(()=>{}),image,
      ()=>experienceLedger('attempt',uid,{id}).then(result=>result.attempt),account.baseUrl === OPENROUTER_BASE_URL ? selection.model.id : undefined,
      {fixedThinking:selection.model.fixedThinking,
        continuationLimit:account.totalCallLimit||account.baseUrl===OPENROUTER_BASE_URL?1_048_576:131_072});
    if (!response.ok || !response.body) {
      const problem=await response.clone().json().catch(()=>null);
      const detail=signal.aborted ? interruptionFailure(signal,'generating') : generationFailure(problem,'request',response.status);
      await settle(detail.category==='cancelled'?'cancelled':'failed',detail);
      if (image) return response;
      return Response.json({message:'本次体验生成未完成，已发送的模型请求仍计入今日限额，请稍后重试或配置自己的模型'},{status:response.status>=400 ? response.status : 502});
    }
    if (image && !response.headers.get('content-type')?.includes('text/event-stream')) {
      const detail=signal.aborted ? interruptionFailure(signal,'generating') : undefined;
      await settle(detail ? detail.category==='timeout'?'failed':'cancelled' : 'succeeded',detail);
      return response;
    }
    const observed=meteredStream(response.body,signal,settle,parsed.data.target==='excalidraw' && json?.success===true && json.data.replySupported===true);
    return new Response(observed,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
  } catch(error) {
    if (dispatched) await settle(request.signal.aborted ? 'cancelled' : 'failed',request.signal.aborted ? interruptionFailure(request.signal,'request') : generationFailure(error)).catch(()=>{});
    return requestErrorResponse(error) || Response.json({message:error instanceof ExperienceError ? error.message : '体验服务暂不可用，原图已保留'}, {status:error instanceof ExperienceError ? 429 : 503});
  }
}
