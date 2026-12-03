import { parseSceneStyle, type SceneStyle } from './profiles';
import { equalDocumentValue } from '@/lib/diagram/ir/equal';

export type StyleElement = Record<string, any> & { id: string; type: string; x: number; y: number; width: number; height: number };
export const STYLE_KEY = 'vexSceneStyle';
export const DECORATION_KEY = 'vexStyleDecoration';
export const CORNER_KEY = 'vexRectCorners';
export const GROUP_PREFIX = 'vex-style-pair-';
export const SHADOW_PREFIX = 'vex-style-shadow-';
export const ARTWELL_PREFIX = 'vex-style-artwell-';
export const TITLE_ACCENT_PREFIX = 'vex-style-title-accent-';
export const STYLE_FIELDS = ['strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'roughness', 'opacity', 'fontFamily', 'fontSize', 'roundness'] as const;
export type StyleFields = Partial<Record<Exclude<typeof STYLE_FIELDS[number], 'roundness'>, string | number>> & {
  roundness?: { type: number; value?: number } | null;
};
export interface StyleMetadata { version: 1; style: SceneStyle; base: StyleFields; applied: StyleFields; paper?: string }
const validFields = (fields: unknown) => Boolean(fields && typeof fields === 'object' && !Array.isArray(fields)
  && Object.entries(fields).every(([key, value]) => STYLE_FIELDS.includes(key as typeof STYLE_FIELDS[number])
    && (key === 'roundness' ? value === null || Boolean(value && typeof value === 'object'
      && Number.isFinite((value as { type?: number }).type)
      && Object.keys(value).every(name => ['type', 'value'].includes(name)))
      : typeof value === 'string' || typeof value === 'number' && Number.isFinite(value))));
export function styleMetadata(element: Record<string, any>): StyleMetadata | undefined {
  const data = element.customData?.[STYLE_KEY];
  return data?.version === 1 && data.style !== 'original' && parseSceneStyle(data.style) === data.style
    && validFields(data.base) && validFields(data.applied) ? data as StyleMetadata : undefined;
}
export function decorationOwner(element: Record<string, any>): string | undefined {
  const data = element.customData?.[DECORATION_KEY];
  const prefix = data?.kind === 'artwell' ? ARTWELL_PREFIX : data?.kind === 'title-accent' ? TITLE_ACCENT_PREFIX : SHADOW_PREFIX;
  return data?.version === 1 && typeof data.ownerId === 'string' && element.id === `${prefix}${data.ownerId}`
    ? data.ownerId : undefined;
}
export const isStyleDecoration = (element: Record<string, any>) => Boolean(decorationOwner(element));
export function pickStyle(element: StyleElement): StyleFields {
  return Object.fromEntries(STYLE_FIELDS.filter(key => element[key] !== undefined).map(key => [key, element[key]]));
}
export function bumpVersion(element: StyleElement): StyleElement {
  return { ...element, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() };
}
export function sameElement(a: StyleElement, b: StyleElement) {
  return equalDocumentValue(a, b);
}
/** Restore style only, retaining geometry, text and subsequent manual style edits. */
export function unstyleElements(elements: readonly StyleElement[]): StyleElement[] {
  return elements.filter(e => !isStyleDecoration(e)).map(element => {
    const data = styleMetadata(element);
    if (!data) return element;
    const result: StyleElement = { ...element, customData: { ...element.customData } };
    STYLE_FIELDS.forEach(key => {
      if (!equalDocumentValue(element[key], data.applied[key])) return;
      if (data.base[key] === undefined) delete result[key];
      else result[key] = data.base[key];
    });
    delete result.customData[STYLE_KEY];
    if (!Object.keys(result.customData).length) delete result.customData;
    if (result.groupIds) result.groupIds = result.groupIds.filter((id: string) => id !== `${GROUP_PREFIX}${element.id}`);
    return result;
  });
}
export function sceneStyle(elements: readonly Record<string, any>[]): SceneStyle {
  return elements.filter(e => !e.isDeleted && !isStyleDecoration(e)).map(styleMetadata).find(Boolean)?.style || 'original';
}
