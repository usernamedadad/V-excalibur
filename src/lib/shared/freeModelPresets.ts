export const ULTRA_FREE_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b:free';
export const ERNIE_FREE_MODEL = 'baidu/ernie-5.5-flash-preview:free';

/** Retired built-ins move to the new default; unrelated custom IDs stay intact. */
export function currentSharedModelId(id: string) {
  if(id==='qwen3.8-flash')return 'qwen4-max';
  return ['google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3.5-lightning:free'].includes(id)
    ? ULTRA_FREE_MODEL : id;
}
