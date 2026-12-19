import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { paragraphArea } from './paragraphArea';

type MeasureFrame = (candidate: SceneElement) => SceneElement | undefined;
const content = (value: unknown) => String(value ?? '').replace(/\s/g, '');

/** Honor a declared paragraph area only when official wrapping fits both axes.
 * Preserve single-line alignment boxes, rotated art, bound labels and edits. */
export function fitNativeTextFrames(scene: SceneElement[], changes: readonly NativeSkeleton[], measure: MeasureFrame,
  cache = new Map<string, SceneElement | undefined>()): SceneElement[] {
  const byId = new Map(changes.filter(change => change.type === 'text').map(change => [change.id, change]));
  return scene.map(element => {
    const source = byId.get(element.id);
    const lineHeight = Number(element.lineHeight) * Number(element.fontSize);
    if (!source || element.type !== 'text' || element.containerId || element.angle
      || (source.verticalAlign && source.verticalAlign !== 'top')
      || !Number.isFinite(lineHeight) || lineHeight <= 0) return element;
    // Width-only text can wrap when a panel or column supplies the missing
    // vertical bound. Never grow a loose label into unbounded space.
    const widthOnly = source.height == null && Number(source.width) > 0 && Number(element.width) > Number(source.width) + 1;
    const align = source.textAlign === 'center' ? .5 : source.textAlign === 'right' ? 1 : 0;
    // The converter already centered/right-aligned the measured single line.
    // Recover the authored left edge locally, preserving any layout translation.
    const left = Number(element.x) + (Number(element.width) - Number(source.width)) * align;
    const paragraph = widthOnly || String(source.text).includes('\n') || Number(source.height) >= lineHeight * 2;
    const owned = paragraph ? paragraphArea(align ? {...element, x:left} : element, scene, changes, lineHeight) : undefined;
    // Leave free-standing titles and intentionally single-line labels alone.
    if (align && (!owned || !(Number(source.width) > 0) || Number(source.height) < lineHeight * 2)) return element;
    const declaredWidth = Number(source.width), declaredHeight = Number(source.height);
    const width = owned ? Math.min(owned.width, declaredWidth > 0 ? declaredWidth : owned.width) : declaredWidth;
    const height = align && owned && declaredHeight > 0 ? Math.min(owned.height, declaredHeight) : owned?.height ?? declaredHeight;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height < lineHeight * 2
      || Number(element.width) <= width + 1) return element;
    const key = JSON.stringify([element.originalText ?? element.text, element.fontSize, element.fontFamily, element.lineHeight, width]);
    if (!cache.has(key)) cache.set(key, measure({ ...element, width, autoResize: false }));
    const fitted = cache.get(key);
    if (!fitted || !Number.isFinite(Number(fitted.width)) || !Number.isFinite(Number(fitted.height))
      || Number(fitted.width) > width + .5 || Number(fitted.height) > height + (owned?.slack??0) + .5 || Number(fitted.height) <= 0
      || content(fitted.text) !== content(element.originalText ?? element.text)) return element;
    const x = align ? left + (declaredWidth - Number(fitted.width)) * align : element.x;
    return { ...element, x, y:Number(element.y)-Math.max(0,Number(fitted.height)-height), width: fitted.width, height: fitted.height, text: fitted.text, autoResize: false };
  });
}
