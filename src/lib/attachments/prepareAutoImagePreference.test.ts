import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareAutoImage } from './prepareAutoImage';
import { saveLocalModelConfig } from '../modelConfig';

const data=new Map<string,string>();
beforeEach(()=>{
  data.clear();vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)});
});
afterEach(()=>vi.unstubAllGlobals());
it.each(['on','none'] as const)('applies saved %s to the real image upload path and preserves the file',async thinkingMode=>{
  saveLocalModelConfig({baseUrl:'https://api.openai.com/v1',modelId:'gpt-6-luna',apiKey:'fixture',thinkingMode});
  const file=new File(['image-fixture'],'original.png',{type:'image/png'});
  const send=vi.fn(async()=>Response.json({success:true,data:{kind:'diagram',mermaid_code:'flowchart LR\nA-->B',summary:'fixture'}}));
  vi.stubGlobal('fetch',send);
  const controller=new AbortController();
  await prepareAutoImage({kind:'auto_image',item:{id:'fixture',name:file.name,file},mode:'mermaid',prompt:'fixture'},controller.signal);
  expect(send).toHaveBeenCalledTimes(1);
  const [url,init]=send.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('/api/visual/prepare');
  const form=init.body as FormData;
  expect(form.get('reasoningEffort')).toBe(thinkingMode);
  expect(form.get('mode')).toBe('mermaid');expect(form.get('prompt')).toBe('fixture');
  const uploaded=form.get('file') as File;
  expect(uploaded.name).toBe(file.name);expect(uploaded.type).toBe(file.type);expect(await uploaded.text()).toBe('image-fixture');
  const headers=new Headers(init.headers);
  expect(headers.get('accept')).toBe('text/event-stream');expect(headers.has('content-type')).toBe(false);
  expect(init.signal).toBe(controller.signal);
});
