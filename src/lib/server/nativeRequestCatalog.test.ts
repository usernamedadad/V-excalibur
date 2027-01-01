import { drawingTemplates } from '@/components/workbench/templates';
import { libraryDesignCatalog } from '@/lib/excalidraw/library/catalog';
import {beforeEach, expect, it, vi} from 'vitest';
import {POST} from '@/app/api/excalidraw/stream/route';
import {selectLibraryCandidates} from '@/lib/excalidraw/library/candidates';
import {callLLMStream} from './aiService';

vi.mock('./aiService', () => ({callLLMStream: vi.fn()}));
vi.mock('./rateLimit', () => ({checkRateLimit: () => ({allowed: true}), getRequestIp: () => 'catalog-request'}));
vi.mock('./experience/modelPolicy', () => ({recordExperienceUsage: vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined, isExperienceModelRequest: () => false}));
const config={apiKey:'test',baseUrl:'https://example.test/v1',modelId:'test'};
beforeEach(() => {
  vi.clearAllMocks();
  const scene={action:'create',note:'原生图形',title:'图',elements:[{id:'shape',type:'ellipse',x:0,y:0,width:100,height:80}]};
  vi.mocked(callLLMStream).mockImplementation(async () => new Response(`data: ${JSON.stringify({choices:[{delta:{content:JSON.stringify(scene)},finish_reason:'stop'}]})}\n\n`).body!);
});

it.each(['画一个 RAG 离线索引和在线检索图', '绘制电商微服务架构，每个服务有独立数据库'])('accepts the actual curated database aliases for %s', async prompt => {
  const availableLibraryItems=selectLibraryCandidates([{id:'lib-software-architecture-1',elements:[
    {id:'outline',type:'rectangle',x:0,y:0,width:90,height:110},
  ]}],{},prompt);
  expect(availableLibraryItems).toHaveLength(1);
  expect(availableLibraryItems[0].aliases!.length).toBeGreaterThan(10);
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
    body:JSON.stringify({projectId:'fixture',runId:'catalog',mode:'generate',prompt,baseRevision:'',availableLibraryItems}),
  }));
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('"type":"complete"');
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});
it('retains the platform in supplied drawing preferences even when the short request does not name it',async()=>{
  const availableLibraryItems=[{libraryItemId:'aws',name:'AWS Lambda',width:60,height:60},
    {libraryItemId:'gcp',name:'Google Cloud Cloud Run',width:60,height:60}];
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
    body:JSON.stringify({projectId:'fixture',runId:'preferences',mode:'generate',baseRevision:'',libraryCatalogue:true,availableLibraryItems,
      intentPrompt:'画系统架构图',prompt:'画系统架构图\n用户的常用绘图偏好：采用AWS产品'})}));
  const output=await response.text();expect(output).toContain('"type":"complete"');
  const supplied=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
  expect(supplied.availableLibraryItems.rows.map((row:unknown[])=>row[0])).toEqual(['aws']);
  expect(supplied.libraryDirectory).toEqual([{library:'aws',label:'AWS',count:1}]);
  expect(output.indexOf('"type":"title"')).toBeLessThan(output.indexOf('"type":"finish"'));
});
it('repairs a catalogue-array response as a scene without restarting discovery',async()=>{
  const scene={action:'create',note:'绘制',title:'图',elements:[{id:'node',type:'rectangle',x:0,y:0,width:100,height:60}]};
  const frame=(content:unknown)=>new Response(`data: ${JSON.stringify({choices:[{delta:{content:JSON.stringify(content)},finish_reason:'stop'}]})}\n\n`).body!;
  vi.mocked(callLLMStream).mockReset().mockResolvedValueOnce(frame([{libraryItemId:'aws',name:'AWS Lambda'}])).mockResolvedValueOnce(frame(scene));
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify({...config,baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen4-max'}))},
    body:JSON.stringify({projectId:'fixture',runId:'catalog-array',mode:'generate',baseRevision:'',prompt:'画AWS架构图',libraryCatalogue:true,
      availableLibraryItems:[{libraryItemId:'aws',name:'AWS Lambda',width:60,height:60}]})}));
  expect(await response.text()).toContain('"type":"complete"');
  expect(callLLMStream).toHaveBeenCalledTimes(2);
  expect(vi.mocked(callLLMStream).mock.calls[1][2]).toMatchObject({responseFormat:{type:'json_schema'}});
  expect(vi.mocked(callLLMStream).mock.calls[1][2]?.tools).toBeUndefined();
});

it('gives a native Web OCR request only supported role hints, without another model turn or a forced icon', async () => {
  const availableLibraryItems=[
    ['lib-system-symbols-50','Authentication service'],
    ['lib-system-symbols-16','Object storage'],
    ['lib-system-symbols-66','Event broadcast'],
    ['lib-system-symbols-12','Backend service'],
    ['lib-astronomy-5','Gemini zodiac symbol'],
    ['lib-aws-architecture-74','AWS S3'],
  ].map(([libraryItemId,name])=>({libraryItemId,name,width:70,height:70}));
  const prompt='Draw an architecture diagram: Supabase (Auth, Storage, Realtime, Edge Functions), receipt OCR with Gemini, AWS S3.';
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
    body:JSON.stringify({projectId:'fixture',runId:'ocr-role-hints',mode:'generate',prompt,intentPrompt:prompt,baseRevision:'',libraryCatalogue:true,availableLibraryItems}),
  }));
  const events=(await response.text()).split('\n').filter(line=>line.startsWith('data: ')).map(line=>JSON.parse(line.slice(6)));
  const context=events.find(event=>event.type==='context').context;
  expect(context.initialLibraryIds).toEqual([
    'lib-system-symbols-50','lib-system-symbols-16','lib-system-symbols-66','lib-system-symbols-12','lib-aws-architecture-74',
  ]);
  expect(context.libraryItems.map((item:{id:string})=>item.id)).not.toContain('lib-astronomy-5');
  const records=events.filter(event=>event.type==='record').map(event=>event.record);
  expect(records.flatMap(record=>record.elements||[]).map(element=>element.type)).toEqual(['ellipse']);
  expect(events.some(event=>event.type==='complete')).toBe(true);
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});

const receiptPrompt=drawingTemplates.find(template=>template.id==='receipt-ocr')!.prompt[0];
// Keep the earlier detailed request as a regression alongside the current gallery
// prompt; both explicitly name auth and realtime services so role symbols surface.
const detailedReceipt="画一张收据识别平台的技术架构总览图：前端是用 Next.js App Router 做的可安装网页应用（PWA）；后端用 Supabase 做登录认证、数据库（带行级权限控制）、文件存储、实时更新和边缘函数。收据文字识别优先用 Gemini，失败时用 OpenAI 兜底。AWS 上的收据处理流程异步运行，用 S3 存文件、SQS 排队、Lambda 执行任务，并用 CDK 部署这些资源。";
const receiptRoleCandidates=['lib-system-symbols-50','lib-system-symbols-66'];
it.each([
  ['original detailed request',detailedReceipt,[],receiptRoleCandidates],
  ['other vendor',detailedReceipt.replace('Supabase','Azure'),[],receiptRoleCandidates],
  ['disabled symbols',detailedReceipt,receiptRoleCandidates,[]],
  ['current gallery prompt',receiptPrompt,[],receiptRoleCandidates],
] as const)('uses scoped Chinese role aliases on the first real Web request: %s',async(_case,prompt,disabled,expected)=>{
  const availableLibraryItems=libraryDesignCatalog().filter(item=>!(disabled as readonly string[]).includes(item.libraryItemId));
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
    body:JSON.stringify({projectId:'fixture',runId:'receipt-zh',mode:'generate',prompt,baseRevision:'',libraryCatalogue:true,availableLibraryItems}),
  }));
  const events=(await response.text()).split('\n').filter(line=>line.startsWith('data: ')).map(line=>JSON.parse(line.slice(6)));
  expect(events.some(event=>event.type==='complete')).toBe(true);
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const sent=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
  const ids=sent.availableLibraryItems.rows.map((row:unknown[])=>row[0]);
  expect(ids).toEqual(events.find(event=>event.type==='context').context.initialLibraryIds);
  expect(ids.filter((id:string)=>receiptRoleCandidates.includes(id))).toEqual(expected);
  if (_case === 'current gallery prompt') expect(ids).toContain('lib-aws-architecture-74'); // AWS S3 is explicit.
  expect(ids).not.toContain('lib-astronomy-5');
  const records=events.filter(event=>event.type==='record').map(event=>event.record);
  expect(records.flatMap(record=>record.elements||[]).map(element=>element.type)).toEqual(['ellipse']);
});

it.each(['',' Use a hand-drawn style.'])('offers optional library artwork without fixing a card grid for architecture%s',async style=>{
  const prompt=drawingTemplates.find(template=>template.id==='receipt-ocr')!.prompt[1]+style;
  const availableLibraryItems=libraryDesignCatalog();
  const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
    headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
    body:JSON.stringify({projectId:'fixture',runId:'peer-rules',mode:'generate',prompt,baseRevision:'',libraryCatalogue:true,availableLibraryItems}),
  }));
  expect(await response.text()).toContain('"type":"complete"');
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const system=String(vi.mocked(callLLMStream).mock.calls[0][0][0].content);
  expect(system.match(/Optional rectangle cardContent/g)).toHaveLength(1);
  expect(system).toContain('Product marks must match');
  expect(system).toContain('No icon quota');
  expect(system).not.toMatch(/row pitch|mandatory grid/);
});

it('uses active stock for discovery only when the browser omitted its catalogue', async()=>{
  for (const availableLibraryItems of [undefined, []]) {
    const response=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
      headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
      body:JSON.stringify({projectId:'fixture',runId:'catalogue',mode:'generate',baseRevision:'',
        prompt:'Draw a workflow',libraryCatalogue:true,availableLibraryItems})}));
    expect(await response.text()).toContain('"type":"complete"');
    const request=JSON.parse(String(vi.mocked(callLLMStream).mock.calls.at(-1)![0][1].content));
    if (availableLibraryItems) expect(request.libraryItemsAvailable).toBe(0);
    else expect(request.libraryDirectory.length).toBeGreaterThan(1);
  }
});
it.each([
  ['画一张对比数据库与消息队列的图', 'what the reader is comparing'],
  ['Draw an infographic about network architecture', ''],
  ['画一张比较两种登录方式的时序图', 'lifeline'],
  ['画一个多云系统架构图', 'key hops'],
  ['Draw a flowchart for processing a refund', 'steps and handoffs'],
])('selects guidance for the requested reading of %s', async (prompt, hint) => {
  const response = await POST(new Request('http://localhost/api/excalidraw/stream', {
    method:'POST', headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
    body:JSON.stringify({projectId:'fixture',runId:'drawing',mode:'generate',prompt,baseRevision:'',availableLibraryItems:[]}),
  }));
  expect(await response.text()).toContain('"type":"complete"');
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const system = String(vi.mocked(callLLMStream).mock.calls[0][0][0].content);
  if (hint) expect(system.split(hint)).toHaveLength(2);
  if (hint !== 'key hops') expect(system).not.toContain('key hops');
  expect(system).not.toContain('Optional rectangle cardContent');
});
