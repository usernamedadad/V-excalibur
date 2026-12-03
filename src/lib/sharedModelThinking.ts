import type { ModelThinkingMode } from './modelConfig';
import { ULTRA_FREE_MODEL } from './shared/freeModelPresets';

export const SHARED_THINKING_KEY = 'autoflow:sharedModelThinking';
export function getSharedThinkingModes(): Record<string, ModelThinkingMode> {
  try {
    const value = JSON.parse(localStorage.getItem(SHARED_THINKING_KEY) || '{}')?.[ULTRA_FREE_MODEL];
    return value === 'on' || value === 'none' ? { [ULTRA_FREE_MODEL]: value } : {};
  } catch { return {}; }
}
export function getSharedModelThinkingMode(modelId: string): ModelThinkingMode {
  return getSharedThinkingModes()[modelId] ?? 'default';
}
export function saveSharedModelThinkingMode(modelId: string, mode: ModelThinkingMode) {
  if (modelId !== ULTRA_FREE_MODEL || !['default', 'on', 'none'].includes(mode)) {
    throw new Error('此内置模型的思考开关尚未确认');
  }
  localStorage.setItem(SHARED_THINKING_KEY, JSON.stringify(mode === 'default' ? {} : { [modelId]: mode }));
}
