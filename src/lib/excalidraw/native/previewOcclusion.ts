import type { SceneElement } from './design';
import type { NativeReadabilityIssue } from './inspection';

export type PreviewIssue = NativeReadabilityIssue | { kind: 'front-occlusion'; elementIds: [string, string] };

function bounds(element: SceneElement) {
  const x = Number(element.x), y = Number(element.y);
  return { x, y, right: x + Number(element.width), bottom: y + Number(element.height) };
}

function filledRectangle(element: SceneElement) {
  return element.type === 'rectangle' && Number(element.opacity ?? 100) >= 85 && !element.angle
    && !!element.backgroundColor && element.backgroundColor !== 'transparent' && element.fillStyle === 'solid';
}

/** An opaque rectangle may be a valid background. Only examine objects that it paints over. */
export function frontOcclusions(scene: readonly SceneElement[], touched?: ReadonlySet<string>): PreviewIssue[] {
  const active = scene.filter(element => !element.isDeleted && Number(element.opacity ?? 100) > 0);
  const earlier: SceneElement[] = [];
  const issues: PreviewIssue[] = [];
  for (const top of active) {
    if (filledRectangle(top)) {
      const front = bounds(top);
      for (const back of earlier) {
        if (touched && !touched.has(top.id) && !touched.has(back.id)) continue;
        if (back.containerId === top.id || (Array.isArray(top.groupIds) && Array.isArray(back.groupIds)
          && top.groupIds.some(id => (back.groupIds as unknown[]).includes(id)))) continue;
        const behind = bounds(back);
        if (front.x <= behind.x && front.y <= behind.y && front.right >= behind.right && front.bottom >= behind.bottom) {
          issues.push({ kind: 'front-occlusion', elementIds: [top.id, back.id] });
          if (issues.length >= 50) return issues;
        }
      }
    }
    if ((top.type === 'text' && String(top.text ?? '').trim()) || filledRectangle(top)) earlier.push(top);
  }
  return issues;
}
