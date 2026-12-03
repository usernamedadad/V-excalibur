import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../modelConfig',()=>({modelFetch:vi.fn()}));
import { modelFetch } from '../modelConfig';
import { prepareAutoImage } from './prepareAutoImage';
const task={kind:'auto_image' as const,item:{id:'image',name:'image.png',file:new File(['fixture'],'image.png',{type:'image/png'})},
  mode:'mermaid' as const,prompt:'图片中的流程'};
afterEach(()=>vi.resetAllMocks());
it.each(['on','none'] as const)('sends %s thinking and negotiates live image progress',async effort=>{
  vi.mocked(modelFetch).mockResolvedValue(new Response('data: {"type":"progress","stage":"generating"}\n\ndata: {"type":"complete","data":{"kind":"diagram","mermaid_code":"flowchart LR\\nA-->B","summary":"完成"}}\n\n',
    {headers:{'content-type':'text/event-stream'}}));
  const progress=vi.fn(),result=await prepareAutoImage(task,new AbortController().signal,{reasoningEffort:effort,onProgress:progress});
  const init=vi.mocked(modelFetch).mock.calls[0][1]!;
  expect((init.body as FormData).get('reasoningEffort')).toBe(effort);
  expect(new Headers(init.headers).get('accept')).toBe('text/event-stream');
  expect(progress).toHaveBeenCalledWith({stage:'generating'});
  expect(result).toMatchObject({kind:'diagram'});
});
it('remains compatible with an older JSON response and retains provider errors',async()=>{
  vi.mocked(modelFetch).mockResolvedValueOnce(Response.json({success:true,data:{kind:'diagram',mermaid_code:'flowchart LR\nA-->B'}}));
  expect(await prepareAutoImage(task,new AbortController().signal)).toMatchObject({kind:'diagram'});
  vi.mocked(modelFetch).mockResolvedValueOnce(Response.json({success:false,message:'模型不支持图片，附件已保留'},{status:422}));
  await expect(prepareAutoImage(task,new AbortController().signal)).rejects.toThrow('附件已保留');
});
