import { afterEach, expect, it, vi } from 'vitest';
import { configuredExperienceModels, sharedModelForRequest } from './models';

afterEach(() => vi.unstubAllEnvs());
const qwen = {id:'qwen4-max',label:'Qwen4-Max',accountIds:['primary'],
  inputCnyPerMillion:10,outputCnyPerMillion:30,outputReserveTokens:262144,imageReserveCny:18};

it('publishes only the configured models and defaults omitted requests to the first model', () => {
  vi.stubEnv('EXPERIENCE_MODELS', JSON.stringify([qwen]));
  const models = configuredExperienceModels(true, ['primary']);
  expect(models.map(model => model.id)).toEqual(['qwen4-max']);
  expect(sharedModelForRequest(models, undefined, 'excalidraw')).toEqual({model:models[0]});
  expect(sharedModelForRequest(models, 'deepseek-v4.1-flash', 'mermaid')).toHaveProperty('error');
  expect(models[0]).toMatchObject({textCost:9175040,imageCost:18000000});
});

it('rejects empty model lists, unknown accounts and duplicate IDs', () => {
  for (const values of [[], [{...qwen,accountIds:['missing']}], [qwen,qwen]]) {
    vi.stubEnv('EXPERIENCE_MODELS',JSON.stringify(values));
    expect(() => configuredExperienceModels(true,['primary'])).toThrow();
  }
});

it('retains the existing additive configuration when no replacement list is provided', () => {
  vi.stubEnv('EXPERIENCE_MODELS','');
  vi.stubEnv('EXPERIENCE_EXTRA_MODELS',JSON.stringify([{...qwen,id:'qwen3.8-flash'}]));
  expect(configuredExperienceModels(true,['primary']).map(model => model.id)).toEqual(['qwen4-max','qwen3.8-flash']);
});
