import { bumpVersion, CORNER_KEY, isStyleDecoration, sameElement, type StyleElement } from './metadata';
import { protectedStyleIds } from './protection';

export const CORNER_OPTIONS = ['original', 'rounded', 'square'] as const;
export type RectCorners = typeof CORNER_OPTIONS[number];
export const parseRectCorners = (value: unknown): RectCorners =>
  CORNER_OPTIONS.includes(value as RectCorners) ? value as RectCorners : 'original';
interface CornerMetadata { version: 1; value: RectCorners; hadBase: boolean; base?: unknown; applied: unknown }
export function cornerMetadata(element: StyleElement): CornerMetadata | undefined {
  const data = element.customData?.[CORNER_KEY];
  return data?.version === 1 && ['rounded', 'square'].includes(data.value) && typeof data.hadBase === 'boolean'
    ? data as CornerMetadata : undefined;
}
export function sceneCorners(elements: readonly StyleElement[]): RectCorners {
  return elements.filter(e => !e.isDeleted && !isStyleDecoration(e)).map(cornerMetadata).find(Boolean)?.value || 'original';
}
const sameRoundness = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Restore only corner styling; preserve manual edits, positions and bindings. */
export function unstyleRectCorners(elements: readonly StyleElement[]): StyleElement[] {
  return elements.map(e => {
    const data = cornerMetadata(e);
    if (!data) return e;
    const result: StyleElement = { ...e, customData: { ...e.customData } };
    if (sameRoundness(e.roundness, data.applied)) {
      if (data.hadBase) result.roundness = data.base;
      else delete result.roundness;
    }
    delete result.customData[CORNER_KEY];
    if (!Object.keys(result.customData).length) delete result.customData;
    return result;
  });
}

export function applyRectCorners(elements: readonly StyleElement[], value: RectCorners): StyleElement[] {
  const protectedIds = protectedStyleIds(elements.filter(e => !isStyleDecoration(e)));
  const base = unstyleRectCorners(elements);
  return base.map((e, index) => {
    const old = elements[index];
    if (e.type !== 'rectangle' || e.isDeleted || isStyleDecoration(e) || protectedIds.has(e.id)
      || (e.strokeColor === 'transparent' && e.backgroundColor === 'transparent')) return old;
    const next: StyleElement = { ...e };
    if (value !== 'original') {
      next.roundness = value === 'rounded' ? { type: 3 } : null;
      next.customData = { ...next.customData, [CORNER_KEY]: { version: 1, value,
        hadBase: Object.hasOwn(e, 'roundness'), ...(Object.hasOwn(e, 'roundness') ? { base: e.roundness } : {}), applied: next.roundness } };
    }
    return sameElement(old, next) ? old : bumpVersion(next);
  });
}
