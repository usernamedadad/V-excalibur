import type { ModelThinkingMode } from './modelConfig';
import { PARTICLE_FREE_MODEL } from './shared/freeModelPresets';

export const SHARED_THINKING_KEY = 'autoflow:sharedModelThinking';
const thinkingModels = [PARTICLE_FREE_MODEL, 'qwen3.8-flash'];
export function getSharedThinkingModes(): Record<string, ModelThinkingMode> {
  try {
    const values = JSON.parse(localStorage.getItem(SHARED_THINKING_KEY) || '{}');
    return Object.fromEntries(thinkingModels.filter(id => values?.[id] === 'on' || values?.[id] === 'none')
      .map(id => [id, values[id]]));
  } catch { return {}; }
}
export function getSharedModelThinkingMode(modelId: string): ModelThinkingMode {
  return getSharedThinkingModes()[modelId] ?? 'default';
}
export function saveSharedModelThinkingMode(modelId: string, mode: ModelThinkingMode) {
  if (!thinkingModels.includes(modelId) || !['default', 'on', 'none'].includes(mode)) {
    throw new Error('此内置模型的思考开关尚未确认');
  }
  const values = getSharedThinkingModes();
  if (mode === 'default') delete values[modelId];
  else values[modelId] = mode;
  localStorage.setItem(SHARED_THINKING_KEY, JSON.stringify(values));
}
