import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getSharedModelThinkingMode, saveSharedModelThinkingMode } from './sharedModelThinking';
import { PARTICLE_FREE_MODEL } from './shared/freeModelPresets';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value) });
});
afterEach(() => vi.unstubAllGlobals());

it('saves each confirmed model independently and resets only the selected model', () => {
  saveSharedModelThinkingMode(PARTICLE_FREE_MODEL, 'on');
  saveSharedModelThinkingMode('qwen3.8-flash', 'none');
  expect(getSharedModelThinkingMode(PARTICLE_FREE_MODEL)).toBe('on');
  expect(getSharedModelThinkingMode('qwen3.8-flash')).toBe('none');
  saveSharedModelThinkingMode('qwen3.8-flash', 'default');
  expect(getSharedModelThinkingMode(PARTICLE_FREE_MODEL)).toBe('on');
  expect(getSharedModelThinkingMode('qwen3.8-flash')).toBe('default');
  expect(() => saveSharedModelThinkingMode('unconfirmed-model', 'on')).toThrow();
});
