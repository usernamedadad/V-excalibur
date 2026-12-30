import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearLocalModelKey, getLocalModelConfig, modelFetch, saveLocalModelConfig, getModelSelection, saveModelSelection, getModelThinkingMode, saveModelThinkingMode, MODEL_CHANGE_EVENT } from './modelConfig';
import { experienceFetch } from './experienceClient';
vi.mock('./experienceClient',()=>({experienceFetch:vi.fn(async()=>new Response('{}'))}));
const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value) });
});
afterEach(() => vi.unstubAllGlobals());
const model = { baseUrl: 'https://proxy.example/v1', modelId: 'user/future', apiKey: 'fixture-not-real' };
const thinkingModel={...model,baseUrl:'https://api.openai.com/v1',modelId:'gpt-6-luna'};
it('notifies same-page model controls after the saved configuration and source are coherent',()=>{
  const host=new EventTarget(),seen:object[]=[];vi.stubGlobal('window',host);
  host.addEventListener(MODEL_CHANGE_EVENT,()=>seen.push({modelId:getLocalModelConfig().modelId,source:getModelSelection().source}));
  saveLocalModelConfig(model);
  saveModelSelection({source:'shared',modelId:'builtin'});
  saveLocalModelConfig({...model,modelId:'updated-model'},{activate:false});
  expect(seen).toEqual([{modelId:model.modelId,source:'custom'},
    {modelId:model.modelId,source:'shared'},{modelId:'updated-model',source:'shared'}]);
});
it.each([
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'baidu/ernie-5.5-flash-preview:free',
])('migrates retired shared selection %s without overriding custom API priority',modelId=>{
  saveModelSelection({source:'shared',modelId});
  expect(getModelSelection()).toEqual({source:'shared',modelId:'particle-ai/particle-1:free'});
  saveLocalModelConfig(model);
  expect(getModelSelection()).toEqual({source:'custom'});
});
it('changes the saved thinking choice immediately without activating the custom model',()=>{
  saveLocalModelConfig(thinkingModel);
  saveModelSelection({source:'shared',modelId:'builtin'});
  saveModelThinkingMode(thinkingModel,'none');
  expect(getLocalModelConfig().thinkingMode).toBe('none');
  expect(getModelSelection()).toEqual({source:'shared',modelId:'builtin'});
  saveModelThinkingMode(thinkingModel,'default');
  expect(getLocalModelConfig().thinkingMode).toBeUndefined();
});
it('does not overwrite a connection that changed in another tab when clicking an old card',()=>{
  saveLocalModelConfig(thinkingModel);
  const current={...thinkingModel,modelId:'gpt-5.6',apiKey:'new-fixture-key'};
  saveLocalModelConfig(current);
  expect(()=>saveModelThinkingMode(thinkingModel,'none')).toThrow('连接已更改');
  expect(getLocalModelConfig()).toEqual(current);
});
it('stores thinking choices per connection and restores only the matching model',()=>{
  saveLocalModelConfig({...thinkingModel,thinkingMode:'none'});
  expect(getLocalModelConfig().thinkingMode).toBe('none');
  saveLocalModelConfig({...thinkingModel,modelId:'gpt-5.6'});
  expect(getLocalModelConfig().thinkingMode).toBeUndefined();
  saveLocalModelConfig(thinkingModel);
  expect(getLocalModelConfig().thinkingMode).toBe('none');
  expect(getModelThinkingMode({...thinkingModel,baseUrl:'https://another.example/v1'})).toBe('default');
  saveLocalModelConfig({...thinkingModel,thinkingMode:'default'});
  expect(getLocalModelConfig().thinkingMode).toBeUndefined();
});
it('does not evict another preference when saving a default connection at the history limit',()=>{
  const connection=(i:number)=>({...model,baseUrl:`https://ws-fixture-${i}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`,modelId:'qwen3.8-max'});
  for(let i=0;i<64;i++)saveLocalModelConfig({...connection(i),thinkingMode:'none'});
  saveLocalModelConfig({...model,thinkingMode:'default'});
  expect(getModelThinkingMode(connection(0))).toBe('none');
  expect(Object.keys(JSON.parse(data.get('autoflow:model')!).thinkingModes)).toHaveLength(64);
  saveLocalModelConfig({...connection(64),thinkingMode:'on'});
  expect(getModelThinkingMode(connection(0))).toBe('default');
  expect(getModelThinkingMode(connection(1))).toBe('none');
  expect(Object.keys(JSON.parse(data.get('autoflow:model')!).thinkingModes)).toHaveLength(64);
});
it.each(['/api/excalidraw/stream','/api/mermaid/stream','/api/visual/prepare'])('applies the saved thinking choice to %s without exposing preference history',async url=>{
  saveLocalModelConfig({...thinkingModel,thinkingMode:'none'});
  const send=vi.fn().mockResolvedValue(new Response('{}'));vi.stubGlobal('fetch',send);
  await modelFetch(url,{method:'POST',body:JSON.stringify({prompt:'fixture',reasoningEffort:'default'})});
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({prompt:'fixture',reasoningEffort:'none'});
  const header=JSON.parse(decodeURIComponent(send.mock.calls[0][1].headers.get('x-autoflow-model')));
  expect(header).not.toHaveProperty('thinkingMode');
  expect(header).not.toHaveProperty('thinkingModes');
});
it('preserves default requests and does not guess a setting for an unsupported connection',async()=>{
  const send=vi.fn().mockResolvedValue(new Response('{}'));vi.stubGlobal('fetch',send);
  saveLocalModelConfig({...model,thinkingMode:'none'});
  const body=JSON.stringify({prompt:'fixture',reasoningEffort:'default'});
  await modelFetch('/api/excalidraw/stream',{method:'POST',body});
  expect(send.mock.calls[0][1].body).toBe(body);
  expect(getLocalModelConfig().thinkingMode).toBeUndefined();
});
it('does not carry a custom thinking choice into built-in models or connection probes',async()=>{
  saveLocalModelConfig({...thinkingModel,thinkingMode:'none'});
  saveModelSelection({source:'shared',modelId:'builtin'});
  const body=JSON.stringify({prompt:'fixture',reasoningEffort:'default'});
  await modelFetch('/api/excalidraw/stream',{method:'POST',body});
  expect(vi.mocked(experienceFetch).mock.calls[0]).toEqual(['excalidraw',{method:'POST',body},'builtin']);
  const send=vi.fn().mockResolvedValue(new Response('{}'));vi.stubGlobal('fetch',send);
  await modelFetch('/api/config/llm/test',{method:'POST',body},thinkingModel);
  expect(send.mock.calls[0][1].body).toBe(body);
});
it('copies a multipart body without changing the caller fields or reusing its boundary',async()=>{
  saveLocalModelConfig({...thinkingModel,thinkingMode:'none'});
  const form=new FormData();form.append('reasoningEffort','default');form.append('prompt','fixture');
  const send=vi.fn().mockResolvedValue(new Response('{}'));vi.stubGlobal('fetch',send);
  await modelFetch('/api/visual/prepare',{method:'POST',body:form,headers:{'Content-Type':'multipart/form-data; boundary=old',Accept:'text/event-stream'}});
  const init=send.mock.calls[0][1];
  expect(init.body).not.toBe(form);expect(init.body.get('reasoningEffort')).toBe('none');
  expect(form.get('reasoningEffort')).toBe('default');expect(init.headers.has('Content-Type')).toBe(false);
  expect(init.headers.get('Accept')).toBe('text/event-stream');
});
it('rejects an invalid thinking choice before replacing the saved connection',()=>{
  saveLocalModelConfig(thinkingModel);
  expect(()=>saveLocalModelConfig({...thinkingModel,thinkingMode:'invalid' as 'on'})).toThrow();
  expect(getLocalModelConfig()).toEqual(thinkingModel);
});
it('prefers an existing custom connection over the former shared default', () => {
  data.set('autoflow:model', JSON.stringify(model));
  data.set('autoflow:modelSelection', JSON.stringify({ source: 'shared', modelId: 'builtin' }));
  expect(getModelSelection()).toEqual({ source: 'custom' });
});
it('honors a deliberate shared selection until the user saves their connection again', () => {
  saveLocalModelConfig(model);
  saveModelSelection({ source: 'shared', modelId: 'builtin' });
  expect(getModelSelection()).toEqual({ source: 'shared', modelId: 'builtin' });
  saveLocalModelConfig({ ...model, modelId: 'user/updated' });
  expect(getModelSelection()).toEqual({ source: 'custom' });
});
it('sends custom requests to the custom connection and never falls back after an error', async () => {
  saveLocalModelConfig(model);
  const send = vi.fn().mockRejectedValue(new Error('upstream unavailable'));
  vi.stubGlobal('fetch', send);
  await expect(modelFetch('/api/excalidraw/stream')).rejects.toThrow('upstream unavailable');
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toBe('/api/excalidraw/stream');
  expect(send.mock.calls[0][1].headers.has('x-autoflow-model')).toBe(true);
});
it('preserves legacy credentials and does not require a migration', () => {
  data.set('autoflow:model', JSON.stringify(model));
  expect(getLocalModelConfig()).toEqual(model);
});
it('keeps transport and credentials while discarding obsolete manual parameters', async () => {
  const config = { ...model, apiStyle: 'anthropic' as const, thinking: {
    protocol: 'custom' as const, on: { future_toggle: true }, off: { future_toggle: false },
  } };
  const automatic = { ...model, apiStyle: 'anthropic' };
  data.set('autoflow:model', JSON.stringify(config));
  expect(getLocalModelConfig()).toEqual(automatic);
  saveLocalModelConfig(config);
  expect(getLocalModelConfig()).toEqual(automatic);
  expect(JSON.parse(data.get('autoflow:model')!).thinking).toBeUndefined();
  const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  await modelFetch('/api/excalidraw/stream');
  const header = fetchMock.mock.calls[0][1].headers.get('x-autoflow-model');
  expect(JSON.parse(decodeURIComponent(header))).toEqual(automatic);
  clearLocalModelKey();
  expect(getLocalModelConfig()).toEqual({ ...automatic, apiKey: '' });
});
it('rejects invalid settings before replacing a saved connection', () => {
  saveLocalModelConfig(model);
  expect(() => saveLocalModelConfig({ ...model, apiStyle: 'invalid' as 'openai' })).toThrow();
  expect(getLocalModelConfig()).toEqual(model);
});

it('persists an optional output limit and removes the override when cleared', async () => {
  saveLocalModelConfig({ ...model, maxOutputTokens: 96000 });
  expect(getLocalModelConfig().maxOutputTokens).toBe(96000);
  const send = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', send);
  await modelFetch('/api/excalidraw/stream');
  expect(JSON.parse(decodeURIComponent(send.mock.calls[0][1].headers.get('x-autoflow-model'))).maxOutputTokens).toBe(96000);
  saveLocalModelConfig({ ...getLocalModelConfig(), maxOutputTokens: undefined });
  expect(getLocalModelConfig().maxOutputTokens).toBeUndefined();
  expect(JSON.parse(data.get('autoflow:model')!)).not.toHaveProperty('maxOutputTokens');
});
it.each([0, -1, 1.5, 200001, Infinity])('does not save invalid output override %s', maxOutputTokens => {
  saveLocalModelConfig(model);
  expect(() => saveLocalModelConfig({ ...model, maxOutputTokens })).toThrow();
  expect(getLocalModelConfig()).toEqual(model);
});
