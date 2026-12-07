import {beforeEach,expect,it,vi} from 'vitest';
import {streamNativeComposition} from './nativeCompositionGeneration';
import {compositionFixture} from '@/lib/excalidraw/composition/composition.fixture';
import {callLLMStream} from './aiService';
import {streamCompositionTurn as callLLMText} from './nativeCompositionTurn';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';
vi.mock('./aiService',()=>({callLLMStream:vi.fn()}));
vi.mock('./nativeCompositionTurn',()=>({streamCompositionTurn:vi.fn()}));
vi.mock('./experience/modelPolicy',()=>({recordExperienceUsage:vi.fn(),experienceOutputLimit:()=>undefined}));
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:16000};
const pool=[{libraryItemId:'case',name:'Clipboard',width:60,height:80},{libraryItemId:'db',name:'Database',width:60,height:80}];
const response=(subjects:unknown[])=>new Response('data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify({subjects})},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n').body!;
const rectangle=(id:string)=>({id,type:'rectangle',x:0,y:0,width:90,height:70});
beforeEach(()=>vi.clearAllMocks());
it('publishes strokes on a fixed artboard before the subject packet finishes',async()=>{
 const plan=compositionFixture();plan.subjects.filter(s=>s.id!=='web').forEach(s=>s.depiction.object='');
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 let controller!:ReadableStreamDefaultController<Uint8Array>;
 vi.mocked(callLLMStream).mockResolvedValue(new ReadableStream({start(c){controller=c;}}));
 const events:NativeEvent[]=[],encoder=new TextEncoder();
 const frame=(content:string,finish?:string)=>encoder.encode('data: '+JSON.stringify({choices:[{delta:{content},finish_reason:finish}]})+'\n\n');
 const task=streamNativeComposition('微服务架构图',config,[],'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 controller.enqueue(frame('{"subjects":[{"id":"web","viewport":{"width":120,"height":90},"elements":['+JSON.stringify(rectangle('screen'))+','));
 await vi.waitFor(()=>expect(events.some(e=>e.type==='record'&&e.record.type==='upsert')).toBe(true));
 expect(events.some(e=>e.type==='complete')).toBe(false);
 const first=events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?e.record.elements:[]);
 expect(first[0]).toMatchObject({id:'art-web-1',artworkBounds:{width:120,height:90}});
 controller.enqueue(frame(JSON.stringify({id:'stand',type:'rectangle',x:30,y:74,width:30,height:10})+']}]}','stop'));controller.close();
 await task;
 const updates=events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?[e.record.elements]:[]);
 expect(updates.at(-1)).toHaveLength(1);
 expect(updates.at(-1)?.[0].id).toBe('art-web-2');
 expect(updates.flat().filter(e=>e.id==='art-web-1')).toEqual([first[0]]);
 expect(events.at(-1)?.type).toBe('complete');
 expect(events.findIndex(e=>e.type==='record'&&e.record.type==='note')).toBeLessThan(events.findIndex(e=>e.type==='composition'));
});
it('removes a partial motif after both attempts fail, retaining the planned graph and its layout',async()=>{
 const plan=compositionFixture();plan.subjects.filter(s=>s.id!=='web').forEach(s=>s.depiction.object='');
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 let controller!:ReadableStreamDefaultController<Uint8Array>;
 vi.mocked(callLLMStream).mockResolvedValueOnce(new ReadableStream({start(c){controller=c;}})).mockResolvedValueOnce(response([]));
 const encoder=new TextEncoder(),events:NativeEvent[]=[];
 const frame=(content:string,finish?:string)=>encoder.encode('data: '+JSON.stringify({choices:[{delta:{content},finish_reason:finish}]})+'\n\n');
 const task=streamNativeComposition('微服务架构图',config,[],'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 controller.enqueue(frame('{"subjects":[{"id":"web","viewport":{"width":120,"height":90},"elements":['+JSON.stringify(rectangle('screen'))+','));
 await vi.waitFor(()=>expect(events.some(e=>e.type==='record'&&e.record.type==='upsert')).toBe(true));
 controller.enqueue(frame(JSON.stringify({id:'bad',type:'text',x:1,y:1,text:'太小',fontSize:2})+']}]}','stop'));controller.close();
 await task;
 expect(events.filter(e=>e.type==='composition')).toHaveLength(1);
 expect(events.some(e=>e.type==='record'&&e.record.type==='remove'&&e.record.ids.includes('art-web-1'))).toBe(true);
 expect(events.at(-1)).toMatchObject({type:'complete',warnings:[expect.stringContaining('Web端')]});
});
it('retains the graph and completed artwork when a local sketch is missing and then invalid',async()=>{
 const plan=compositionFixture();
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 vi.mocked(callLLMStream).mockResolvedValueOnce(response([
   {id:'web',elements:[rectangle('web')]},{id:'database',elements:[rectangle('database')]},
 ])).mockResolvedValueOnce(response([{id:'orders',elements:[{...rectangle('bad'),width:0}]}]));
 const events:NativeEvent[]=[];
 await streamNativeComposition('画架构图',config,[],'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 const plans=events.filter(e=>e.type==='composition');
 expect(plans).toHaveLength(1);
 expect(plans[0].plan.relations).toEqual(plan.relations);
 expect(plans[0].plan.subjects.find(s=>s.id==='orders')).toMatchObject({name:'订单服务',presentation:'card',depiction:{object:'订单单据'}});
 expect(events.at(-1)).toMatchObject({type:'complete',warnings:[expect.stringContaining('订单服务')]});
 expect(events.filter(e=>e.type==='record'&&e.record.type==='upsert')).toHaveLength(2);
 expect(events.some(e=>e.type==='generation-reset')).toBe(false);
 expect(events.at(-1)?.type).toBe('complete');
 const retry=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[1][0][1].content));
 expect(retry.correction).toContain('还需要绘制：订单服务');
});

it('keeps the planned graph fixed and repairs only incomplete subject artwork without restarting completed modules',async()=>{
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(compositionFixture())} as never);
 vi.mocked(callLLMStream).mockResolvedValueOnce(response([{id:'web',elements:[rectangle('monitor')]},
  {id:'orders',elements:[{id:'wrong',type:'library',libraryItemId:'case',x:0,y:0,width:60,height:80}]},
  {id:'database',elements:[{id:'db',type:'library',libraryItemId:'db',x:0,y:0}]}]))
 .mockResolvedValueOnce(response([{id:'orders',elements:[rectangle('receipt'),{id:'number',type:'text',x:5,y:5,text:'ORD-001',fontSize:14}]}]));
 const events:NativeEvent[]=[];
 await streamNativeComposition('画业务架构图',config,pool,'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 expect(events.filter(e=>e.type==='composition')).toHaveLength(1);
 expect(events.some(e=>e.type==='generation-reset')).toBe(false);
 const upserts=events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?e.record.elements:[]);
 expect(upserts.filter(e=>e.id.startsWith('art-web-'))).toHaveLength(1);
 expect(upserts.some(e=>e.libraryItemId==='case')).toBe(false);
 const retry=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[1][0][1].content));
 expect(retry.subjects.map((s:{id:string})=>s.id)).toEqual(['orders']);
 expect(upserts.some(e=>e.libraryItemId==='db')).toBe(true);
 const database=upserts.find(e=>e.libraryItemId==='db')!;expect(database.width!/database.height!).toBeCloseTo(60/80);
 expect(events.at(-1)?.type).toBe('complete');
 expect(events.find(e=>e.type==='composition')?.plan.relations).toEqual(compositionFixture().relations);
});
it('retains a coherent text-only expression without requiring a drawing call or invented icons',async()=>{
 const plan=compositionFixture();plan.subjects.forEach(s=>s.depiction.object='');
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 const events:NativeEvent[]=[];
 await streamNativeComposition('画架构图',config,pool,'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 expect(callLLMStream).not.toHaveBeenCalled();expect(events.at(-1)?.type).toBe('complete');
});
it.each(['none','on','low','default'] as const)('uses selected %s reasoning for global planning as well as local artwork',async effort=>{
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(compositionFixture())} as never);
 vi.mocked(callLLMStream).mockResolvedValue(response(['web','orders','database'].map(id=>({id,elements:[rectangle('shape')],materialReason:'当前图案需要明确的订单明细'}))));
 await streamNativeComposition('画架构图',config,pool,effort,new AbortController().signal,{requestedAt:0},()=>{});
 expect(vi.mocked(callLLMText).mock.calls[0][2]).toMatchObject({reasoningEffort:effort,useProviderOutputLimit:true,includeUsage:true,
  timeoutMs:effort==='none'?300000:1800000});
 expect(vi.mocked(callLLMStream).mock.calls[0][2]?.reasoningEffort).toBe(effort);
});
it('repairs an unreadable local motif without redrawing already completed neighbours',async()=>{
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(compositionFixture())} as never);
 vi.mocked(callLLMStream).mockResolvedValueOnce(response([{id:'web',elements:[rectangle('window'),
  {id:'tiny',type:'text',x:0,y:0,text:'https://shop.example.com',fontSize:5}]},
  {id:'orders',elements:[rectangle('receipt')]},{id:'database',elements:[rectangle('store')]}]))
 .mockResolvedValueOnce(response([{id:'web',elements:[rectangle('window')]}]));
 const events:NativeEvent[]=[];
 await streamNativeComposition('画架构图',config,[],'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 const correction=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[1][0][1].content));
 expect(correction.subjects.map((s:{id:string})=>s.id)).toEqual(['web']);expect(correction.correction).toContain('内部文字预计仅');
 const upserts=events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?e.record.elements:[]);
 expect(upserts.filter(e=>e.id.startsWith('art-orders-'))).toHaveLength(1);
 expect(upserts.some(e=>e.text?.includes('shop.example'))).toBe(false);
 expect(events.some(e=>e.type==='generation-reset')).toBe(false);expect(events.at(-1)?.type).toBe('complete');
});
it('does not add unplanned artwork over a text card or redraw complete neighbours',async()=>{
 const plan=compositionFixture();plan.subjects.find(s=>s.id==='orders')!.depiction.object='';
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 vi.mocked(callLLMStream).mockResolvedValue(response(['web','orders','database'].map(id=>({id,elements:[rectangle('shape')]}))));
 const events:NativeEvent[]=[];
 await streamNativeComposition('画架构图',config,[],'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 const upserts=events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?e.record.elements:[]);
 expect(upserts.some(e=>e.id.startsWith('art-orders-'))).toBe(false);
 expect(upserts.filter(e=>e.id.startsWith('art-web-'))).toHaveLength(1);
 expect(callLLMStream).toHaveBeenCalledTimes(1);expect(events.at(-1)?.type).toBe('complete');
});
it('resolves an exact document database before drawing and keeps a later generic substitution out',async()=>{
 const plan=compositionFixture(),database=plan.subjects.find(s=>s.id==='database')!;
 database.name='文档数据库';database.depiction={object:'数据库圆柱体',concept:'数据库',description:'文档标记',queries:['文档数据库','document database'],features:['文档']};
 const stock={libraryItemId:'documentdb',name:'AWS DocumentDB',aliases:['文档数据库','document database'],width:65,height:65};
 const generic={libraryItemId:'generic',name:'Database',aliases:['数据库'],width:65,height:65};
 vi.mocked(callLLMText).mockResolvedValue({content:JSON.stringify(plan)} as never);
 vi.mocked(callLLMStream).mockResolvedValueOnce(response([{id:'web',elements:[rectangle('web')]},
  {id:'orders',elements:[rectangle('order')]},{id:'database',elements:[{id:'wrong',type:'library',libraryItemId:'generic',x:0,y:0,width:65,height:65}]}]))
 .mockResolvedValueOnce(response([{id:'database',elements:[{id:'right',type:'library',libraryItemId:'documentdb',x:0,y:0,width:65,height:65}]}]));
 const events:NativeEvent[]=[];
 await streamNativeComposition('文档数据库架构图',config,[generic,stock],'none',new AbortController().signal,{requestedAt:0},e=>events.push(e));
 const request=JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content));
 expect(request.subjects.map((s:{id:string})=>s.id)).toEqual(['web','orders']);
 expect(callLLMStream).toHaveBeenCalledTimes(1);
 const output=events.flatMap(e=>e.type==='record'&&e.record.type==='upsert'?e.record.elements:[]);
 expect(output.filter(e=>e.type==='library').map(e=>e.libraryItemId)).toEqual(['documentdb']);
 expect(events.some(e=>e.type==='generation-reset')).toBe(false);expect(events.at(-1)?.type).toBe('complete');
});
