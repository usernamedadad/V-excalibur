import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import sharp from 'sharp';
vi.mock('@/lib/server/rateLimit',()=>({checkRateLimit:()=>({allowed:true}),getRequestIp:()=> 'prepare-test'}));
vi.mock('@/lib/server/requestModelConfig',()=>({assertLocalRequest:()=>{},resolveLlmConfig:vi.fn(()=>({modelId:'vision-test',apiKey:'fixture',baseUrl:'https://example.com',maxTokens:6000}))}));
vi.mock('@/lib/server/aiService',async importOriginal=>({...await importOriginal<typeof import('@/lib/server/aiService')>(),callLLMText:vi.fn()}));
vi.mock('@/lib/server/nativeImagePictorialRepair',()=>({repairImagePictograms:vi.fn()}));
import {POST} from './route';
import {callLLMText,LLMServiceError} from '@/lib/server/aiService';
import {resolveLlmConfig} from '@/lib/server/requestModelConfig';
import {repairImagePictograms} from '@/lib/server/nativeImagePictorialRepair';
beforeEach(()=>{
  vi.resetAllMocks();
  vi.mocked(repairImagePictograms).mockImplementation(async records=>records);
  vi.mocked(resolveLlmConfig).mockReturnValue({modelId:'vision-test',apiKey:'fixture',baseUrl:'https://example.com',maxTokens:6000});
});
afterEach(()=>vi.unstubAllEnvs());
async function request(signal?:AbortSignal, mode='mermaid', effort='none', stream=false) {
  const bytes=await sharp({create:{width:40,height:20,channels:4,background:'blue'}}).png().toBuffer();
  const form=new FormData();form.append('file',new File([new Uint8Array(bytes)],'sample.png',{type:'image/png'}));
  form.append('mode',mode);
  form.append('reasoningEffort',effort);
  return new Request('http://localhost/api/visual/prepare',{method:'POST',body:form,signal,headers:{'x-autoflow-model':'fixture',...(stream?{accept:'text/event-stream'}:{})}});
}
function classify(kind:string,mermaid?:string) {
  vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify({kind,mermaid})} as Awaited<ReturnType<typeof callLLMText>>);
}
it('extracts actual diagram structure with the configured model and one classification call',async()=>{
  classify('diagram','flowchart LR\nA-->B');
  const response=await POST(await request());
  expect((await response.json()).data).toMatchObject({kind:'diagram',mermaid_code:'flowchart LR\nA-->B'});
  expect(callLLMText).toHaveBeenCalledOnce();
  expect(repairImagePictograms).not.toHaveBeenCalled();
  expect(vi.mocked(callLLMText).mock.calls[0][1]).toMatchObject({modelId:'vision-test'});
});
it('declines unsupported images without silently inserting a raster or starting a trace',async()=>{
  classify('unsupported');const response=await POST(await request());
  expect(response.status).toBe(422);expect((await response.json()).data).toBeUndefined();
});
it('reconstructs native primitives in one vision call and validates every reference before returning',async()=>{
  const scene={action:'create',note:'actual note',title:'Actual',elements:[{id:'a',type:'rectangle',x:0,y:0,width:100,height:50,label:{text:'Visible'}}]};
  vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify(scene),finishReason:'stop'});
  const data=(await(await POST(await request(undefined,'excalidraw'))).json()).data;
  expect(data.kind).toBe('native_skeleton');expect(data.records.at(-1).type).toBe('finish');
  expect(callLLMText).toHaveBeenCalledOnce();
  expect(repairImagePictograms).toHaveBeenCalledOnce();
  expect(vi.mocked(repairImagePictograms).mock.calls[0][1]).toMatch(/^data:image\/png;base64,/);
  vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify({...scene,elements:[{id:'a',type:'arrow',x:0,y:0,width:100,end:{id:'missing'}}]}),finishReason:'stop'});
  expect((await POST(await request(undefined,'excalidraw'))).status).toBe(422);
});
it('can disable optional pictogram work without affecting the complete image draft',async()=>{
  vi.stubEnv('EXCALIDRAW_IMAGE_PICTORIAL_REPAIR','0');
  vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify({action:'create',note:'原图中的圆点',title:'原图',elements:[
    {id:'dot',type:'ellipse',x:0,y:0,width:30,height:30}]}),finishReason:'stop'});
  expect((await POST(await request(undefined,'excalidraw'))).status).toBe(200);
  expect(repairImagePictograms).not.toHaveBeenCalled();
});

it('corrects a nonexistent library reference once while preserving the original image and metered transport options',async()=>{
  const base={action:'create',note:'actual image',title:'Gateway'};
  vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify({...base,elements:[
    {id:'gateway',type:'library',libraryItemId:'shield-check',x:0,y:0,width:100,height:50}]}),finishReason:'stop'});
  vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify({...base,elements:[
    {id:'gateway',type:'rectangle',x:0,y:0,width:100,height:50,label:{text:'API Gateway'}}]}),finishReason:'stop'});
  const response=await POST(await request(undefined,'excalidraw'));
  expect(response.status).toBe(200);expect(callLLMText).toHaveBeenCalledTimes(2);
  const [first,second]=vi.mocked(callLLMText).mock.calls;
  expect(second[0][1]).toEqual(first[0][1]);expect(second[2]).toBe(first[2]);
  expect(second[0].at(-1)?.content).toContain('候选清单之外');
});

it('describes incomplete model output accurately without an automatic retry',async()=>{
  vi.mocked(callLLMText).mockResolvedValueOnce({content:'{}',finishReason:'length'});
  const response=await POST(await request(undefined,'excalidraw'));
  expect((await response.json()).message).toContain('模型未完整输出');expect(callLLMText).toHaveBeenCalledOnce();
});

it.each(['null','[]','not JSON','{"kind":"diagram"}'])('does not blame a readable upload for malformed model data (%s)',async content=>{
  vi.mocked(callLLMText).mockResolvedValueOnce({content,finishReason:'stop'});
  const response=await POST(await request());
  expect(response.status).toBe(422);expect((await response.json()).message).toContain('模型返回的图形数据');
});

it('identifies an expired overall model request without calling it an unreadable file',async()=>{
  vi.mocked(callLLMText).mockRejectedValueOnce(new DOMException('overall deadline','TimeoutError'));
  const response=await POST(await request());
  expect(response.status).toBe(504);expect((await response.json()).message).toContain('模型重绘超时');
});
it('keeps the original when the current model cannot see or classification fails',async()=>{
  vi.mocked(resolveLlmConfig).mockReturnValueOnce({modelId:'deepseek-chat',apiKey:'fixture',baseUrl:'https://example.com',maxTokens:6000});
  expect((await POST(await request())).status).toBe(422);
  expect(callLLMText).not.toHaveBeenCalled();
  vi.mocked(callLLMText).mockRejectedValueOnce(new Error('unsupported image input'));
  expect((await POST(await request())).status).toBe(422);
  expect(callLLMText).toHaveBeenCalledOnce();
});
it('identifies model timeouts without exposing provider response details',async()=>{
  vi.mocked(callLLMText).mockRejectedValueOnce(new LLMServiceError('请求超时，请稍后重试'));
  const response=await POST(await request());
  expect((await response.json()).message).toContain('模型重绘超时');
  vi.mocked(callLLMText).mockRejectedValueOnce(new LLMServiceError('HTTP 401: private upstream details',401));
  const failed=await(await POST(await request())).json();
  expect(failed.message).toContain('密钥无效');expect(failed.message).not.toContain('private');
});
it('rejects cancellation and invalid inputs without inventing a successful result',async()=>{
  const controller=new AbortController(),pending=await request(controller.signal);controller.abort();
  expect((await POST(pending)).status).toBe(499);
  const form=new FormData();form.append('file',new File(['bad'],'bad.png',{type:'image/png'}));
  expect((await POST(new Request('http://localhost/api/visual/prepare',{method:'POST',body:form}))).status).toBe(422);
  expect(callLLMText).not.toHaveBeenCalled();
});
it.each(['none','on'])('honors the requested %s thinking mode without an operator/model-name gate',async effort=>{
  classify('diagram','flowchart LR\nA-->B');
  expect((await POST(await request(undefined,'mermaid',effort))).ok).toBe(true);
  expect(vi.mocked(callLLMText).mock.calls[0][2]).toMatchObject({reasoningEffort:effort});
});
it('streams real processing phases before the complete result and retains a terminal failure',async()=>{
  let finish!: (value: Awaited<ReturnType<typeof callLLMText>>) => void;
  vi.mocked(callLLMText).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const response=await POST(await request(undefined,'mermaid','on',true));
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader=response.body!.getReader();
  const first=await reader.read();
  expect(new TextDecoder().decode(first.value)).toContain('generating');
  finish({content:JSON.stringify({kind:'diagram',mermaid:'flowchart LR\nA-->B'}),finishReason:'stop'});
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('complete');
  expect((await reader.read()).done).toBe(true);
  classify('unsupported');
  const error=await POST(await request(undefined,'mermaid','none',true));
  expect(await error.text()).toContain('"type":"error"');
});
