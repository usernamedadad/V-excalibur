import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { nativeResponseFormat } from './nativeResponseFormat';

const config = { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelId: 'qwen3.8-max' };

it.each([config.baseUrl, 'https://ws-test.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'])(
  'uses precisely the envelope from the real experiment on %s', baseUrl => {
    const tested = JSON.parse(readFileSync('src/test/fixtures/structure-contract-candidate.json', 'utf8'));
    expect(nativeResponseFormat({ ...config, baseUrl }, 'generate')).toEqual(tested);
  });

it.each([
  { ...config, modelId: 'qwen3.8-max-0902' },
  { ...config, modelId: 'qwen3.8-flash' },
  { ...config, modelId: 'deepseek-v4.1-flash' },
  { ...config, modelId: 'deepseek-v4.1-flash-1017' },
  { ...config, baseUrl: 'https://api.example.com/v1' },
  { ...config, baseUrl: 'https://dashscope.aliyuncs.com.example.com/v1' },
  { ...config, baseUrl: 'https://maas.aliyuncs.com.example.com/v1' },
])('retains JSON mode for other endpoints and model IDs: $baseUrl / $modelId', endpoint => {
  expect(nativeResponseFormat(endpoint, 'generate')).toEqual({ type: 'json_object' });
});

it('keeps removal-only edits outside the nonempty first-generation envelope', () => {
  expect(nativeResponseFormat(config, 'edit')).toEqual({ type: 'json_object' });
});

it('does not let a caller mutate the shared response schema', () => {
  const first = nativeResponseFormat(config, 'generate');
  if (first.type !== 'json_schema') throw new Error('Schema expected');
  first.json_schema.schema.required = [];
  expect(nativeResponseFormat(config, 'generate')).not.toEqual(first);
});
it('keeps Qwen4 tool-to-drawing completion in the scene envelope and permits removal-only edits',()=>{
  const qwen4={...config,modelId:'qwen4-max'};
  const generated=nativeResponseFormat(qwen4,'generate'),edited=nativeResponseFormat(qwen4,'edit');
  expect(generated.type).toBe('json_schema');expect(edited.type).toBe('json_schema');
  if(edited.type!=='json_schema')throw Error('Expected scene envelope');
  expect(edited.json_schema.schema.required).toEqual(expect.arrayContaining(['action','note','title','elements']));
  expect((edited.json_schema.schema.properties as Record<string,{minItems?:number}>).elements.minItems).toBe(0);
});
