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
