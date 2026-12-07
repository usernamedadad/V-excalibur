import {beforeEach,expect,it,vi} from 'vitest';
import {prepareSubjectMaterials} from './nativeSubjectMaterials';
import {streamNativeScene} from './nativeSceneGeneration';
import {callLLMText,callLLMStream} from './aiService';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';
vi.mock('./aiService',()=>({callLLMText:vi.fn(),callLLMStream:vi.fn()}));
vi.mock('./experience/modelPolicy',()=>({recordExperienceUsage:vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined}));
const pool=[{libraryItemId:'case',name:'公文包',aliases:['briefcase'],width:40,height:40},
 {libraryItemId:'user',name:'User',aliases:['用户','人物'],width:40,height:50}];
const plan={families:[{name:'业务',treatment:'illustrated',coordination:'相近图案体量',subjects:[
 {name:'用户服务',kind:'capability',depiction:'用户',queries:['用户']},
 {name:'订单服务',kind:'capability',depiction:'订单单据，订单编号、商品条目和金额',queries:['订单单据','receipt']},
]}],composition:'真实业务模块及其数据归属',relationships:[{from:'用户服务',to:'订单服务',type:'调用'}]};
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:8000};
const upstream=(value:unknown)=>new Response(`data: ${JSON.stringify({choices:[{delta:{content:JSON.stringify(value)},finish_reason:'stop'}]})}\n\n`).body!;
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv('NATIVE_CARD_CONTENT','0');});
it('plans subjects without seeing inventory, then retrieves only eligible stock per subject',async()=>{
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 const result=await prepareSubjectMaterials('画用户和订单服务架构',pool,config,new AbortController().signal);
 expect(JSON.parse(String(vi.mocked(callLLMText).mock.calls[0][0][1].content))).toEqual({request:'画用户和订单服务架构'});
 expect(JSON.stringify(vi.mocked(callLLMText).mock.calls[0][0])).not.toContain('availableLibraryItems');
 expect(result?.library.map(i=>i.libraryItemId)).toEqual(['user']);
 expect(result?.choices.find(s=>s.name==='订单服务')?.items).toEqual([]);
});
it('passes the subject contract to drawing and prevents an unrelated stock placement from reaching preview',async()=>{
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 vi.mocked(callLLMStream).mockResolvedValueOnce(upstream({action:'create',note:'图',title:'架构',elements:[
  {id:'user',type:'rectangle',x:0,y:0,width:100,height:60,label:{text:'用户服务'}},
  {id:'order',type:'library',libraryItemId:'case',x:200,y:0,width:100,height:60,groupIds:['af-subject-1-2']},
 ]})).mockResolvedValueOnce(upstream({action:'edit',note:'修正',title:'架构',elements:[
  {id:'order',type:'rectangle',x:200,y:0,width:100,height:100,label:{text:'订单号\n商品条目\n合计金额'}},
 ]}));
 const events:NativeEvent[]=[];
 await streamNativeScene({prompt:'画用户和订单服务架构图',mode:'generate',reasoningEffort:'none',materialContract:'subjects',elements:[],selectedIds:[]},
  config,pool,new AbortController().signal,{requestedAt:Date.now()},e=>events.push(e));
 const drawing=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
 expect(drawing.request).toContain('af-subject-1-2');
 expect(drawing.availableLibraryItems.rows.map((r:unknown[])=>r[0])).toEqual(['user']);
 expect(events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?e.record.elements:[]).some(e=>e.libraryItemId==='case')).toBe(false);
 expect(events.at(-1)?.type).toBe('complete');
 expect(callLLMText).toHaveBeenCalledTimes(1);expect(callLLMStream).toHaveBeenCalledTimes(2);
});
it('uses self-drawing without exposing a full unrelated catalogue when subject planning fails',async()=>{
 vi.mocked(callLLMText).mockResolvedValue({content:'{"unexpected":"format"}'} as never);
 vi.mocked(callLLMStream).mockResolvedValueOnce(upstream({action:'create',note:'图',title:'架构',elements:[
  {id:'order',type:'rectangle',x:0,y:0,width:100,height:80,label:{text:'订单服务'}},
 ]}));
 const events:NativeEvent[]=[];
 await streamNativeScene({prompt:'画订单服务架构图',mode:'generate',reasoningEffort:'none',materialContract:'subjects',elements:[],selectedIds:[]},
  config,pool,new AbortController().signal,{requestedAt:Date.now()},e=>events.push(e));
 const drawing=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
 expect(drawing.availableLibraryItems).toEqual([]);
 expect(events).toContainEqual({type:'validation-status',stage:'expression',state:'fallback'});
 expect(events.at(-1)?.type).toBe('complete');
});
it('repairs a partial subject list instead of accepting its missing relationship endpoints as ready',async()=>{
 const partial=structuredClone(plan);partial.families[0].subjects.pop();
 const {name,...order}=plan.families[0].subjects[1];
 vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify(partial)} as never)
  .mockResolvedValueOnce({content:JSON.stringify({[name]:{...order,family:'业务',treatment:'illustrated',coordination:'相近体量'}})} as never);
 const result=await prepareSubjectMaterials('画用户与订单服务架构',pool,config,new AbortController().signal);
 expect(result?.choices.map(c=>c.name)).toEqual(['用户服务','订单服务']);
 expect(JSON.parse(String(vi.mocked(callLLMText).mock.calls[1][0].at(-1)?.content)).missingSubjects).toEqual(['订单服务']);
 expect(result?.plan.relationships).toEqual(partial.relationships);
 expect(result?.plan.composition).toBe(partial.composition);
});
it('rejects an incomplete missing-subject patch without accepting a partial plan or making extra model calls',async()=>{
 const partial=structuredClone(plan);partial.families[0].subjects.pop();
 vi.mocked(callLLMText).mockResolvedValueOnce({content:JSON.stringify(partial)} as never).mockResolvedValueOnce({content:'{}'} as never);
 expect(await prepareSubjectMaterials('画架构',pool,config,new AbortController().signal)).toBeUndefined();
 expect(callLLMText).toHaveBeenCalledTimes(2);
});
