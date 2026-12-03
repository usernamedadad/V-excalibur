import { parseRectCorners, type RectCorners } from '@/lib/excalidraw/style/corners';
import { SCENE_STYLES, type SceneStyle } from '@/lib/excalidraw/style/profiles';

const storageKey = 'vex.drawingPreferences';
export const DRAWING_PREFERENCES_CHANGED = 'vex:drawing-preferences-changed';
export const DRAWING_INSTRUCTION_LIMIT = 1000;

export type DrawingPreferences = {
  style: SceneStyle;
  corners: RectCorners;
  instructions: string;
  flowAnimation?: boolean;
};

export function readDrawingPreferences(): DrawingPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return {
      style: SCENE_STYLES.includes(saved?.style) ? saved.style : 'original',
      corners: parseRectCorners(saved?.corners),
      instructions: typeof saved?.instructions === 'string' ? saved.instructions.trim().slice(0, DRAWING_INSTRUCTION_LIMIT) : '',
      flowAnimation: saved?.flowAnimation === true,
    };
  } catch { return { style: 'original', corners: 'original', instructions: '' }; }
}

export function saveDrawingPreferences(value: DrawingPreferences) {
  localStorage.setItem(storageKey, JSON.stringify({ ...value, instructions: value.instructions.trim() }));
  window.dispatchEvent(new Event(DRAWING_PREFERENCES_CHANGED));
}

export function appendDrawingInstructions(prompt: string, instructions: string, limit: number): string {
  if (!instructions) return prompt;
  const suffix = `\n\n用户的常用绘图偏好（仅在符合本次明确要求和参考资料时采用）：\n${instructions}`;
  return prompt.length + suffix.length <= limit ? prompt + suffix : prompt;
}
