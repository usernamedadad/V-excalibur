import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {experienceFetch} from './experienceClient';
import {getSharedThinkingModes,saveSharedModelThinkingMode} from './sharedModelThinking';
import {PARTICLE_FREE_MODEL,SUPER_VL_FREE_MODEL} from './shared/freeModelPresets';

const data=new Map<string,string>();
const models=[{id:PARTICLE_FREE_MODEL,isDefault:true,supportsImage:false,supportsThinking:true},
  {id:SUPER_VL_FREE_MODEL,isDefault:false,supportsImage:false}];
beforeEach(()=>{
  data.clear();
  vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)});
  vi.stubGlobal('window',{dispatchEvent:vi.fn()});
});
afterEach(()=>vi.unstubAllGlobals());

function transport(){
  const send=vi.fn<(url:string,init?:RequestInit)=>Promise<Response>>(async(url)=>{
    if(url==='/api/experience')return Response.json({enabled:true,models});
    if(url.startsWith('/api/experience/tasks'))return Response.json({state:'ready'});
    return new Response('{}');
  });
  vi.stubGlobal('fetch',send);return send;
}
it('stores only the primary free model preference without changing the custom model or source',()=>{
  data.set('autoflow:model','private-fixture');data.set('autoflow:modelSelection','custom-fixture');
  saveSharedModelThinkingMode(PARTICLE_FREE_MODEL,'none');
  expect(getSharedThinkingModes()).toEqual({[PARTICLE_FREE_MODEL]:'none'});
  expect(data.get('autoflow:model')).toBe('private-fixture');
  expect(data.get('autoflow:modelSelection')).toBe('custom-fixture');
  expect(()=>saveSharedModelThinkingMode(SUPER_VL_FREE_MODEL,'none')).toThrow('尚未确认');
  saveSharedModelThinkingMode(PARTICLE_FREE_MODEL,'default');expect(getSharedThinkingModes()).toEqual({});
});
it.each(['on','none'] as const)('sends the saved %s preference for an omitted default model',async(mode)=>{
  const send=transport();saveSharedModelThinkingMode(PARTICLE_FREE_MODEL,mode);
  await experienceFetch('excalidraw',{method:'POST',body:'{}'});
  const call=send.mock.calls.find(([url])=>url.startsWith('/api/experience/generate'))!;
  expect(new URL(call[0],'https://example.com').searchParams.get('thinking')).toBe(mode);
  expect(new URL(call[0],'https://example.com').searchParams.get('model')).toBe(PARTICLE_FREE_MODEL);
  const queued=send.mock.calls.find(([url,init])=>url==='/api/experience/tasks'&&init?.method==='POST')!;
  expect(JSON.parse(queued[1]!.body as string).modelId).toBe(PARTICLE_FREE_MODEL);
});
it('keeps primary free thinking settings out of secondary model requests and does not send a default override',async()=>{
  const send=transport();saveSharedModelThinkingMode(PARTICLE_FREE_MODEL,'none');
  await experienceFetch('mermaid',{method:'POST',body:'{}'},SUPER_VL_FREE_MODEL);
  expect(send.mock.calls.find(([url])=>url.startsWith('/api/experience/generate'))![0]).not.toContain('thinking');
  send.mockClear();saveSharedModelThinkingMode(PARTICLE_FREE_MODEL,'default');
  await experienceFetch('mermaid',{method:'POST',body:'{}'});
  expect(send.mock.calls.find(([url])=>url.startsWith('/api/experience/generate'))![0]).not.toContain('thinking');
});
it('rejects default-model image input before reserving shared quota',async()=>{
  const send=transport();
  await expect(experienceFetch('image',{method:'POST',body:new FormData()})).rejects.toThrow('自定义 API');
  expect(send).toHaveBeenCalledOnce();
});
