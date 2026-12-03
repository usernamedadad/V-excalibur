import { applySceneStyle, reconcileStyleDecorations } from './apply';
import { applyRectCorners, unstyleRectCorners, type RectCorners } from './corners';
import { unstyleElements, type StyleElement } from './metadata';
import type { SceneStyle } from './profiles';

export function applySceneAppearance(elements: readonly StyleElement[], style: SceneStyle, corners: RectCorners = 'original', originalPaper?: string) {
  return reconcileStyleDecorations(applySceneStyle(applyRectCorners(elements, corners), style, originalPaper));
}
export function unstyleAppearance(elements: readonly StyleElement[]) {
  return unstyleRectCorners(unstyleElements(elements));
}
