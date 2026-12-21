import {beforeEach,expect,it,vi} from 'vitest';
import {streamNativeScene} from './nativeSceneGeneration';
import {callLLMStream,callLLMText} from './aiService';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';
vi.mock('./aiService',()=>({callLLMStream:vi.fn(),callLLMText:vi.fn()}));
vi.mock('./experience/modelPolicy',()=>({recordExperienceUsage:vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined}));
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv('NATIVE_ORGANIZATION_BRIEF','1');vi.stubEnv('NATIVE_ARCHITECTURE_EXPRESSION','1');vi.stubEnv('NATIVE_CARD_CONTENT','1');});
it('ignores retired planning flags instead of selecting another generator or filtering the legacy catalogue',async()=>{
  const scene={action:'create',note:'图',title:'架构',elements:[{id:'app',type:'rectangle',x:0,y:0,width:100,height:100,label:{text:'合作方应用'}}]};
  vi.mocked(callLLMStream).mockResolvedValue(new Response(`data: ${JSON.stringify({choices:[{delta:{content:JSON.stringify(scene)},finish_reason:'stop'}]})}\n\n`).body!);
  const events:NativeEvent[]=[];
  await streamNativeScene({prompt:'画一张应用接入架构图',mode:'generate',reasoningEffort:'none',elements:[],selectedIds:[]},
    {apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:6000},
    [{libraryItemId:'phone',name:'手机',width:40,height:80},{libraryItemId:'person',name:'人物',width:40,height:60}],
    new AbortController().signal,{requestedAt:Date.now()},e=>events.push(e));
  const drawing=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
  expect(drawing.availableLibraryItems.rows.map((r:unknown[])=>r[0])).toEqual(['phone','person']);
  expect(drawing.request).toBe('画一张应用接入架构图');
  expect(events.some(e=>e.type==='validation-status'&&e.stage==='expression')).toBe(false);
  expect(events.at(-1)?.type).toBe('complete');
  expect(callLLMText).not.toHaveBeenCalled();
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  expect(String(vi.mocked(callLLMStream).mock.calls[0][0][0].content)).toContain('Optional rectangle cardContent');
});

it('keeps the unproven planning and composite-card experiment out of ordinary generation',async()=>{
  vi.stubEnv('NATIVE_ARCHITECTURE_EXPRESSION',undefined);
  vi.stubEnv('NATIVE_CARD_CONTENT','0');
  const scene={action:'create',note:'图',title:'架构',elements:[{id:'app',type:'rectangle',x:0,y:0,width:100,height:100,label:{text:'应用'}}]};
  vi.mocked(callLLMStream).mockResolvedValue(new Response(`data: ${JSON.stringify({choices:[{delta:{content:JSON.stringify(scene)},finish_reason:'stop'}]})}\n\n`).body!);
  const events:NativeEvent[]=[];
  await streamNativeScene({prompt:'画一张应用接入架构图',mode:'generate',reasoningEffort:'none',elements:[],selectedIds:[]},
    {apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:6000},[],
    new AbortController().signal,{requestedAt:Date.now()},e=>events.push(e));
  expect(callLLMText).not.toHaveBeenCalled();
  expect(String(vi.mocked(callLLMStream).mock.calls[0][0][0].content)).not.toContain('cardContent');
  expect(events.some(e=>e.type==='validation-status'&&e.stage==='expression')).toBe(false);
  expect(events.at(-1)?.type).toBe('complete');
});

it('uses a shorter single-pass contract for catalogue-backed technical overviews', async()=>{
  const scene={action:'create',note:'overview',title:'Architecture',elements:[
    {id:'api',type:'rectangle',x:0,y:120,width:240,height:150,cardContent:{title:'API',body:'Read only'}}]};
  vi.mocked(callLLMStream).mockResolvedValue(new Response('data: '+JSON.stringify({choices:[
    {delta:{content:JSON.stringify(scene)},finish_reason:'stop'}]})+'\n\n').body!);
  const events:NativeEvent[]=[];
  await streamNativeScene({prompt:'系统架构图',libraryCatalogue:true,mode:'generate',reasoningEffort:'low',elements:[],selectedIds:[]},
    {apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:6000},[],
    new AbortController().signal,{requestedAt:Date.now()},e=>events.push(e));
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const system = String(vi.mocked(callLLMStream).mock.calls[0][0][0].content);
  expect(system).toContain('Choose the arrangement');
  expect(system).not.toContain('read_library');
  expect(events.some(event=>event.type==='record' && event.record.type==='upsert'
    && event.record.elements.some(element=>element.contentSlots?.title))).toBe(true);
  expect(events.at(-1)?.type).toBe('complete');
});
