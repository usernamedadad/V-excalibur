import { afterEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({ledger:vi.fn(),diagnosticSet:vi.fn(),image:vi.fn(),native:vi.fn(),mermaid:vi.fn(),timeoutMs:300000,models:[
  {id:'qwen3.8-flash',label:'Qwen3.8-Flash',imageCost:2200000},
  {id:'qwen-fixture',label:'Qwen fixture',accountIds:['a']},
]}));
vi.mock('@/lib/redis',()=>({getRedisClient:()=>({set:mocks.diagnosticSet})}));
vi.mock('@/lib/server/experience/ledger',()=>({experienceLedger:mocks.ledger,ExperienceError:class extends Error{}}));
vi.mock('@/lib/server/experience/identity',()=>({visitorId:()=> 'browser'}));
vi.mock('@/lib/server/experience/requestLimits',()=>({experienceIpHash:()=> 'hashed-network'}));
vi.mock('@/lib/server/experience/config',()=>({experienceConfig:()=>({requestTimeoutMs:mocks.timeoutMs,models:mocks.models,accounts:[{id:'a',apiKey:'operator-secret',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1'}]})}));
vi.mock('@/app/api/visual/prepare/route',()=>({POST:mocks.image}));
vi.mock('@/app/api/excalidraw/stream/route',()=>({POST:mocks.native}));
vi.mock('@/app/api/mermaid/stream/route',()=>({POST:mocks.mermaid}));
import { POST } from './route';
import { recordExperienceUsage, reserveExperienceAttempt, enforceExperienceInput } from '@/lib/server/experience/modelPolicy';
import {libraryDesignCatalog} from '@/lib/excalidraw/library/catalog';
afterEach(()=>{vi.resetAllMocks();mocks.timeoutMs=300000;});
const request=()=>{
  const form=new FormData();form.append('file',new File(['image fixture'],'image.png',{type:'image/png'}));form.append('mode','mermaid');
  return new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=image',{
    method:'POST',body:form,headers:{origin:'https://example.com','x-autoflow-model':'untrusted-client-value'},
  });
};
it.each([false,true])('records private failure metadata for image responses (stream=%s)',async stream=>{
  mocks.ledger.mockResolvedValue({account:'a',modelId:'qwen3.8-flash'});
  const message='这张图片暂不适合重绘为可编辑图形；private-prompt operator-secret';
  mocks.image.mockResolvedValue(stream ? new Response(`data: ${JSON.stringify({type:'error',message,status:422})}\n\n`,
    {headers:{'content-type':'text/event-stream'}}) : Response.json({success:false,message},{status:422}));
  const response=await POST(request());await response.text();
  expect(mocks.ledger.mock.calls.filter(call=>call[0]==='settle')).toHaveLength(1);
  expect(mocks.diagnosticSet).toHaveBeenCalledOnce();
  const [,body,options]=mocks.diagnosticSet.mock.calls[0];
  expect(JSON.parse(body)).toMatchObject({modelId:'qwen3.8-flash',target:'image',outcome:'failed',category:'unsupported_image',status:422});
  expect(body).not.toMatch(/private-prompt|operator-secret|browser|hashed-network/);
  expect(options).toEqual({ex:1209600,nx:true});
});
it('accepts enabled native library metadata without increasing the independent model-context limit',async()=>{
  const body=JSON.stringify({prompt:'画微服务架构图',availableLibraryItems:libraryDesignCatalog()});
  expect(Buffer.byteLength(body)).toBeGreaterThan(96_000);
  mocks.ledger.mockResolvedValue({account:'a'});
  mocks.native.mockImplementation(async(req:Request)=>{
    expect((await req.json()).availableLibraryItems).toHaveLength(libraryDesignCatalog().length);
    expect(()=>enforceExperienceInput([{role:'user',content:'x'.repeat(131_073)}])).toThrow('超过共享模型处理范围');
    return new Response('data: {"type":"complete"}\n\n',{headers:{'content-type':'text/event-stream'}});
  });
  const response=await POST(new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw',{
    method:'POST',headers:{origin:'https://example.com','content-type':'application/json'},body,
  }));
  expect(response.ok).toBe(true);await response.text();expect(mocks.native).toHaveBeenCalledOnce();
});
it('dispatches multipart to one trusted vision handler, sharing the lease and never exposing operator keys',async()=>{
  mocks.ledger.mockResolvedValue({account:'a'});
  mocks.image.mockImplementation(async(req:Request)=>{
    const body=await req.formData();expect(body.get('mode')).toBe('mermaid');expect((body.get('file') as File).name).toBe('image.png');
    expect(JSON.parse(decodeURIComponent(req.headers.get('x-autoflow-model')!))).toMatchObject({apiKey:'operator-secret',modelId:'qwen3.8-flash'});
    return Response.json({success:true,data:{kind:'diagram',mermaid_code:'flowchart LR\nA-->B'}});
  });
  const response=await POST(request()),text=await response.text();expect(response.ok).toBe(true);expect(text).not.toContain('operator-secret');
  expect(mocks.ledger).toHaveBeenNthCalledWith(1,'begin','browser',expect.objectContaining({target:'image'}));
  expect(mocks.ledger).toHaveBeenLastCalledWith('settle','browser',expect.objectContaining({outcome:'succeeded'}));
  expect(mocks.native).not.toHaveBeenCalled();expect(mocks.mermaid).not.toHaveBeenCalled();
});
it('does not call the vision handler when the shared daily lease is denied',async()=>{
  mocks.ledger.mockRejectedValue(new Error('denied'));
  expect((await POST(request())).ok).toBe(false);expect(mocks.image).not.toHaveBeenCalled();expect(mocks.ledger).toHaveBeenCalledTimes(1);
});
it('preserves actionable unsupported-image errors and settles failures once',async()=>{
  mocks.ledger.mockResolvedValue({account:'a'});
  mocks.image.mockResolvedValue(Response.json({success:false,message:'这张图片暂不适合重绘；附件已保留'},{status:422}));
  const response=await POST(request());expect(response.status).toBe(422);expect((await response.json()).message).toContain('附件已保留');
  expect(mocks.ledger.mock.calls.filter(call=>call[0]==='settle')).toHaveLength(1);
});

it('aborts upstream work at the shared deadline even on a persistent Node server',async()=>{
  mocks.timeoutMs=50;mocks.ledger.mockResolvedValue({account:'a'});
  mocks.image.mockImplementation((req:Request)=>new Promise<Response>(resolve=>{
    req.signal.addEventListener('abort',()=>resolve(Response.json({message:'stopped'},{status:504})),{once:true});
  }));
  expect((await POST(request())).status).toBe(504);
  expect(mocks.ledger.mock.calls.filter(call=>call[0]==='settle')).toHaveLength(1);
});

it('retains the shared accounting context while the native diagram streams',async()=>{
  mocks.ledger.mockResolvedValue({account:'a'});
  mocks.native.mockImplementation(()=>new Response(new ReadableStream({
    async start(controller) {
      await reserveExperienceAttempt();await recordExperienceUsage({prompt_tokens:1500,completion_tokens:1000});
      controller.enqueue(new TextEncoder().encode('data: {"type":"complete"}\n\n'));controller.close();
    },
  }),{headers:{'content-type':'text/event-stream'}}));
  const req=new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw',{
    method:'POST',headers:{origin:'https://example.com','content-type':'application/json'},body:'{}',
  });
  const response=await POST(req);await response.text();
  expect(mocks.ledger.mock.calls.map(call=>call[0])).toEqual(['begin','attempt','usage','settle']);
  expect(mocks.ledger).toHaveBeenLastCalledWith('settle','browser',expect.objectContaining({outcome:'succeeded'}));
});
it('keeps the shared image lease until the streamed result completes and forwards progress negotiation',async()=>{
  mocks.ledger.mockResolvedValue({account:'a'});
  let finish!:()=>void;
  mocks.image.mockImplementation((req:Request)=>{
    expect(req.headers.get('accept')).toBe('text/event-stream');
    return new Response(new ReadableStream({start(c){
      c.enqueue(new TextEncoder().encode('data: {"type":"progress","stage":"reviewing"}\n\n'));
      finish=()=>{c.enqueue(new TextEncoder().encode('data: {"type":"complete","data":{}}\n\n'));c.close();};
    }}),{headers:{'content-type':'text/event-stream'}});
  });
  const req=request();req.headers.set('accept','text/event-stream');
  const response=await POST(req),reader=response.body!.getReader();await reader.read();
  expect(mocks.ledger.mock.calls.filter(call=>call[0]==='settle')).toHaveLength(0);
  finish();await reader.read();await reader.read();
  expect(mocks.ledger).toHaveBeenLastCalledWith('settle','browser',expect.objectContaining({outcome:'succeeded'}));
});

it('runs the configured shared model bound to the lease', async () => {
  mocks.ledger.mockResolvedValue({account:'a',modelId:'qwen-fixture'});
  mocks.mermaid.mockImplementation((req:Request) => {
    const config = JSON.parse(decodeURIComponent(req.headers.get('x-autoflow-model')!));
    expect(config.modelId).toBe('qwen-fixture');
    return new Response('data: {"type":"complete"}\n\n', {headers:{'content-type':'text/event-stream'}});
  });
  const req = new Request('https://example.com/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=mermaid&model=qwen-fixture',
    {method:'POST',headers:{origin:'https://example.com','content-type':'application/json'},body:'{}'});
  const response = await POST(req);
  expect(response.ok).toBe(true);
  await response.text();
  expect(mocks.ledger).toHaveBeenCalledWith('begin','browser',expect.objectContaining({modelId:'qwen-fixture'}));
});

it.each(['qwen-fixture','unknown-model'])('rejects image work for %s before reserving quota', async (model) => {
  const original = request();
  const response = await POST(new Request(original.url + '&model=' + model, {
    method:'POST', headers:{origin:'https://example.com'}, body:await original.formData(),
  }));
  expect(response.status).toBe(422);
  expect(mocks.ledger).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
});
