import {expect,it,vi,afterEach} from "vitest";
afterEach(() => vi.unstubAllEnvs());
import {resolveLlmConfig,assertLocalRequest} from "./requestModelConfig";
const request=(config?:object,origin?:string)=>new Request("https://autoflow.example/api/excalidraw/stream",{headers:{...(config?{"x-autoflow-model":encodeURIComponent(JSON.stringify(config))}:{}),...(origin?{origin}:{})}});
it("uses only request credentials without falling back to server keys",()=>{
  vi.stubEnv("LLM_API_KEY","operator-secret");expect(()=>resolveLlmConfig(request())).toThrow("LLM_CONFIG_REQUIRED");vi.unstubAllEnvs();
  expect(resolveLlmConfig(request({apiKey:"visitor-secret",baseUrl:"https://api.example/v1",modelId:"model"}))).toMatchObject({apiKey:"visitor-secret",modelId:"model"});
});
it("rejects cross-origin relay use and private target addresses",()=>{
  expect(()=>assertLocalRequest(request(undefined,"https://other.example"))).toThrow("CROSS_ORIGIN_REQUEST");
  expect(()=>resolveLlmConfig(request({apiKey:"key",baseUrl:"https://192.168.1.1/v1",modelId:"m"}))).toThrow("INVALID_MODEL_CONFIG");
});
it("accepts the original HTTP host when Next rewrites its internal URL, while rejecting forged origins",()=>{
  const headers={host:"127.0.0.1:3000",origin:"http://127.0.0.1:3000","sec-fetch-site":"same-origin"};
  expect(()=>assertLocalRequest(new Request("http://localhost:3000/api/test",{headers}))).not.toThrow();
  expect(()=>assertLocalRequest(new Request("http://localhost:3000/api/test",{headers:{...headers,origin:"http://other.example:3000"}}))).toThrow("CROSS_ORIGIN_REQUEST");
});
it('preserves protocol settings for arbitrary models and prevents protected overrides', () => {
  const config = { apiKey: 'fixture', baseUrl: 'https://proxy.example/v1', modelId: 'new-model', apiStyle: 'anthropic',
    thinking: { protocol: 'custom', on: { future_flag: true }, off: { future_flag: false } } };
  expect(resolveLlmConfig(request(config))).toMatchObject(config);
  expect(() => resolveLlmConfig(request({ ...config, thinking: { protocol: 'custom', on: { max_tokens: 999999 }, off: {} } })))
    .toThrow('LLM_CONFIG_REQUIRED');
});

it('uses the default for a blank setting and permits a larger user-funded budget', () => {
  vi.stubEnv('LLM_MAX_TOKENS', '64000'); vi.stubEnv('LLM_CUSTOM_MAX_TOKENS', ''); vi.stubEnv('LLM_MODEL_OUTPUT_LIMITS', '{}');
  const config = { apiKey: 'fixture', baseUrl: 'https://api.example/v1', modelId: 'fixture' };
  expect(resolveLlmConfig(request(config)).maxTokens).toBe(64000);
  expect(resolveLlmConfig(request({ ...config, maxOutputTokens: 96000 })).maxTokens).toBe(96000);
  expect(resolveLlmConfig(request({ ...config, maxOutputTokens: 2000 })).maxTokens).toBe(2000);
});
it.each([0, -1, 1.5, 200001, '96000', null])('rejects invalid visitor output override %s', maxOutputTokens => {
  expect(() => resolveLlmConfig(request({ apiKey: 'fixture', baseUrl: 'https://api.example/v1', modelId: 'fixture', maxOutputTokens })))
    .toThrow('LLM_CONFIG_REQUIRED');
});
