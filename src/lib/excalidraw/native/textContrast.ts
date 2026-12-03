import type { SceneElement } from './design';

type RGB = [number, number, number];
function color(value: unknown): RGB | undefined {
  if (typeof value !== 'string') return;
  const named: Record<string, string> = { black: '#000000', white: '#ffffff' };
  const text = named[value.toLowerCase()] ?? value;
  const hex = /^#([a-f\d]{3}|[a-f\d]{6})$/i.exec(text)?.[1];
  if (!hex) return;
  const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex;
  return [0, 2, 4].map(start => parseInt(full.slice(start, start + 2), 16)) as RGB;
}
const blend = (front: RGB, back: RGB, opacity: number) => front.map((v, i) =>
  v * opacity + back[i] * (1 - opacity)) as RGB;
const luminance = (rgb: RGB) => rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
export function textContrastRatio(front: RGB, back: RGB): number {
  const a = luminance(front), b = luminance(back);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
const hex = (rgb: RGB) => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const alpha = (e: SceneElement) => Math.max(0, Math.min(1, Number(e.opacity ?? 100) / 100));
function contains(shape: SceneElement, text: SceneElement) {
  return Number(shape.x) <= Number(text.x) + 1 && Number(shape.y) <= Number(text.y) + 1
    && Number(shape.x) + Number(shape.width) >= Number(text.x) + Number(text.width) - 1
    && Number(shape.y) + Number(shape.height) >= Number(text.y) + Number(text.height) - 1;
}
function background(scene: SceneElement[], text: SceneElement): RGB | undefined {
  let result: RGB = [255, 255, 255];
  for (const e of scene) {
    if (e.id === text.id) break;
    if (e.isDeleted || !alpha(e) || !contains(e, text)) continue;
    // A raster image has unknown local pixels; do not guess its contrast.
    if (e.type === 'image') return;
    if (!['rectangle', 'ellipse', 'diamond'].includes(e.type) || e.angle) continue;
    const fill = color(e.backgroundColor);
    if (fill) result = blend(fill, result, alpha(e));
  }
  return result;
}

/** Correct only eligible generated lettering, preserving hue and illustration
 * pixels. Pale box outlines must not silently become unreadable body ink. */
export function ensureNativeTextContrast(scene: SceneElement[], eligible: ReadonlySet<string>): SceneElement[] {
  return scene.map(text => {
    if (text.type !== 'text' || !eligible.has(text.id) || text.isDeleted || !alpha(text)
      || text.customData && (text.customData as { autoFlowLibrary?: unknown }).autoFlowLibrary
      || (text.groupIds as string[] | undefined)?.some(id => id.endsWith('__instance'))) return text;
    const front = color(text.strokeColor), back = background(scene, text);
    if (!front || !back) return text;
    const target = Number(text.fontSize) >= 24 ? 3 : 4.5, opacity = alpha(text);
    if (textContrastRatio(blend(front, back, opacity), back) >= target) return text;
    const ink: RGB = textContrastRatio([0, 0, 0], back) >= textContrastRatio([255, 255, 255], back)
      ? [0, 0, 0] : [255, 255, 255];
    let finalOpacity = opacity;
    if (textContrastRatio(blend(ink, back, opacity), back) < target) {
      let low = opacity, high = 1;
      for (let i = 0; i < 12; i++) {
        const mid = (low + high) / 2;
        if (textContrastRatio(blend(ink, back, mid), back) >= target) high = mid; else low = mid;
      }
      finalOpacity = Math.min(1, high + .01);
    }
    let low = 0, high = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2;
      if (textContrastRatio(blend(blend(ink, front, mid), back, finalOpacity), back) >= target + .05) high = mid; else low = mid;
    }
    return { ...text, strokeColor: hex(blend(ink, front, Math.min(1, high + .005))),
      ...(finalOpacity !== opacity ? { opacity: Math.ceil(finalOpacity * 100) } : {}) };
  });
}
