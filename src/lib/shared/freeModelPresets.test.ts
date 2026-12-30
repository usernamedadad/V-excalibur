import {expect,it} from 'vitest';
import {currentSharedModelId,PARTICLE_FREE_MODEL} from './freeModelPresets';

it('migrates retired shared selections without remapping other model IDs',()=>{
  expect(currentSharedModelId('qwen4-max')).toBe('qwen3.8-flash');
  expect(currentSharedModelId('nvidia/nemotron-3.5-lightning:free')).toBe(PARTICLE_FREE_MODEL);
  expect(currentSharedModelId('nvidia/nemotron-3-ultra-550b-a55b:free')).toBe(PARTICLE_FREE_MODEL);
  expect(currentSharedModelId('baidu/ernie-5.5-flash-preview:free')).toBe(PARTICLE_FREE_MODEL);
  expect(currentSharedModelId('deepseek-ai/DeepSeek-V4.1-Flash')).toBe('deepseek-ai/DeepSeek-V4.1-Flash');
});
