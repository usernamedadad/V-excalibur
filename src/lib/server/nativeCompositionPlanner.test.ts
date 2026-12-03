import {beforeEach,expect,it,vi} from 'vitest';
import {planNativeComposition} from './nativeCompositionPlanner';
import {streamCompositionTurn as callLLMText} from './nativeCompositionTurn';
import {compositionFixture} from '@/lib/excalidraw/composition/composition.fixture';
vi.mock('./nativeCompositionTurn',()=>({streamCompositionTurn:vi.fn()}));
const config={apiKey:'fixture',baseUrl:'https://example.test/v1',modelId:'fixture',maxTokens:16000};
const pool=[{libraryItemId:'doc',name:'AWS DocumentDB',aliases:['文档数据库'],width:65,height:65}];
const tool=(name:string,args:unknown,id=name)=>({content:'',finishReason:'tool_calls',toolCalls:[{id,type:'function' as const,function:{name,arguments:JSON.stringify(args)}}]});
beforeEach(()=>vi.clearAllMocks());
it('lets the model search and inspect before submitting a single plan in the same conversation',async()=>{
 vi.mocked(callLLMText).mockResolvedValueOnce(tool('search_library',{queries:['文档数据库']}))
  .mockResolvedValueOnce(tool('get_library_items',{ids:['doc']}))
  .mockResolvedValueOnce(tool('submit_composition_plan',compositionFixture()));
 const plan=await planNativeComposition('画文档数据库架构',config,pool,'none',new AbortController().signal,{});
 expect(plan).toEqual(compositionFixture());
 const messages=vi.mocked(callLLMText).mock.calls.at(-1)![0];
 expect(messages.filter(m=>m.role==='tool').map(m=>JSON.parse(String(m.content)))).toEqual([
  {results:[{query:'文档数据库',items:pool}]},{items:pool,missing:[]}]);
 expect(vi.mocked(callLLMText).mock.calls[0][2]?.tools?.map(t=>t.function.name)).toEqual(['read_library','search_library','get_library_items','submit_composition_plan']);
});
it('can finish without a lookup and repairs an invalid plan without replacing the conversation',async()=>{
 vi.mocked(callLLMText).mockResolvedValueOnce(tool('submit_composition_plan',{bad:true}))
  .mockResolvedValueOnce(tool('submit_composition_plan',compositionFixture()));
 expect(await planNativeComposition('纯文字架构',config,[],'none',new AbortController().signal,{})).toEqual(compositionFixture());
 expect(vi.mocked(callLLMText).mock.calls).toHaveLength(2);
});
it('bounds repeated lookup requests instead of creating an unbounded generation loop',async()=>{
 vi.mocked(callLLMText).mockResolvedValue(tool('search_library',{queries:['不存在']}));
 await expect(planNativeComposition('画架构',config,pool,'none',new AbortController().signal,{})).rejects.toThrow('上限');
 expect(callLLMText).toHaveBeenCalledTimes(3);
});
it('keeps one plan repair available after the lookup budget is spent',async()=>{
 const model=vi.mocked(callLLMText);
 for(let i=0;i<2;i++)model.mockResolvedValueOnce(tool('search_library',{queries:['文档数据库']},'lookup-'+i));
 model.mockResolvedValueOnce(tool('submit_composition_plan',{...compositionFixture(),arrangement:undefined}))
  .mockResolvedValueOnce(tool('submit_composition_plan',compositionFixture()));
 expect(await planNativeComposition('画架构',config,pool,'none',new AbortController().signal,{})).toEqual(compositionFixture());
 expect(model.mock.calls.slice(2).map(call=>call[2]?.tools?.map(tool=>tool.function.name))).toEqual([
  ['submit_composition_plan'],['submit_composition_plan'],
 ]);
});
