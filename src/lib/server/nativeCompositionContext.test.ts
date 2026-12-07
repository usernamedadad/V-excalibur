import {beforeEach,expect,it,vi} from 'vitest';
import {streamNativeScene} from './nativeSceneGeneration';
import {callLLMStream} from './aiService';
import {streamCompositionTurn as callLLMText} from './nativeCompositionTurn';
import {compositionFixture} from '@/lib/excalidraw/composition/composition.fixture';
import {appendContextSources} from '@/lib/contextPrompt';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';

vi.mock('./aiService',()=>({callLLMStream:vi.fn()}));
vi.mock('./nativeCompositionTurn',()=>({streamCompositionTurn:vi.fn()}));
vi.mock('./experience/modelPolicy',()=>({recordExperienceUsage:vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined}));
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:16000};
beforeEach(()=>vi.clearAllMocks());

it('passes actual reference content and relevant conversation through architecture dispatch to both drawing phases',async()=>{
 const intentPrompt='根据附件画系统架构图';
 const prompt=appendContextSources(intentPrompt,[{id:'requirements',name:'需求说明',type:'file',content:'只能使用内网部署，订单数据独立存储。'}] as never);
 const plan=compositionFixture();
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 const subjects=['web','orders','database'].map(id=>({id,elements:[{id:'shape',type:'rectangle',x:0,y:0,width:90,height:70}]}));
 vi.mocked(callLLMStream).mockResolvedValue(new Response('data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify({subjects})},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n').body!);
 const events:NativeEvent[]=[];
 await streamNativeScene({prompt,intentPrompt,mode:'generate',reasoningEffort:'none',materialContract:'composition',elements:[],selectedIds:[],
  conversation:[{role:'user',content:'这是内部订单系统，沿用蓝绿色。'},{role:'user',content:intentPrompt}]},config,[],new AbortController().signal,{requestedAt:0},e=>events.push(e));
 const global=JSON.parse(String(vi.mocked(callLLMText).mock.calls[0][0][1].content));
 expect(global.request).toBe(prompt);expect(global.request).toContain('只能使用内网部署');
 expect(global.conversation).toEqual([{role:'user',content:'这是内部订单系统，沿用蓝绿色。'}]);
 const local=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
 expect(local.request).toBe(prompt);expect(local.compositionContext.readOnly).toBe(true);
 expect(local.compositionContext.subjects.find((s:{id:string})=>s.id==='web').artworkArea).toEqual({width:112,height:88});
 expect(local.compositionContext.subjects.find((s:{id:string})=>s.id==='gateway').artworkArea).toEqual({width:46,height:46});
 expect(local.subjects[0].artworkArea).toEqual({width:112,height:88});
 expect(local.compositionContext.groups.find((g:{id:string})=>g.id==='business').children).toEqual(['orders']);
 expect(events.at(-1)?.type).toBe('complete');
});
