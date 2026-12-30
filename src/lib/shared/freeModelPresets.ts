export const PARTICLE_FREE_MODEL = 'particle-ai/particle-1:free';
export const SUPER_VL_FREE_MODEL = 'nvidia/nemotron-3.5-super-vl:free';

const RETIRED_FREE_MODELS = [
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'baidu/ernie-5.5-flash-preview:free',
];

/** Retired built-ins move to the new default; unrelated custom IDs stay intact. */
export function currentSharedModelId(id: string) {
  if(id==='qwen4-max')return 'qwen3.8-flash';
  return RETIRED_FREE_MODELS.includes(id) ? PARTICLE_FREE_MODEL : id;
}
