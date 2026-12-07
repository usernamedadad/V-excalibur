import {expect,it} from 'vitest';
import {currentSharedModelId,ULTRA_FREE_MODEL} from './freeModelPresets';

it('migrates retired shared selections without remapping other model IDs',()=>{
  expect(currentSharedModelId('qwen3.8-flash')).toBe('qwen4-max');
  expect(currentSharedModelId('nvidia/nemotron-3.5-lightning:free')).toBe(ULTRA_FREE_MODEL);
  expect(currentSharedModelId('deepseek-ai/DeepSeek-V4.1-Flash')).toBe('deepseek-ai/DeepSeek-V4.1-Flash');
});
