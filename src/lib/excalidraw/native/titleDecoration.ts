import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';

const box = (e: SceneElement) => ({ x: Number(e.x), y: Number(e.y),
  right: Number(e.x) + Number(e.width), bottom: Number(e.y) + Number(e.height) });
const filled = (e: SceneElement) => typeof e.backgroundColor === 'string'
  && !['transparent', 'none'].includes(e.backgroundColor) && e.opacity !== 0;
const sameGroup = (a: SceneElement, b: SceneElement) =>
  (a.groupIds as string[] | undefined)?.some(id => (b.groupIds as string[] | undefined)?.includes(id));

/** Fit an authored header backdrop to its measured text fragment. No invented
 * titles, font shrinking, diagram reflow or conversion of highlights to badges. */
export function fitTitleDecorations(scene: SceneElement[], declarations: readonly NativeSkeleton[]): SceneElement[] {
  const source = new Map(declarations.map(e => [e.id, e]));
  const endpoints = new Set(declarations.flatMap(e => e.connection
    ? [e.connection.start.id, e.connection.end.id] : [e.start?.id, e.end?.id]).filter(Boolean));
  const lettering = scene.filter(e => e.type === 'text' && !e.containerId && !e.angle && !e.isDeleted
    && Number(e.fontSize) >= 28 && source.has(e.id));
  const headerTop = Math.min(...lettering.map(e => Number(source.get(e.id)!.y)));
  const display = lettering.filter(e => Number(source.get(e.id)!.y) <= headerTop + Number(e.fontSize) * 1.5);
  const updates = new Map<string, SceneElement>();
  for (const backdrop of scene) {
    const original = source.get(backdrop.id);
    if (!original || backdrop.type !== 'rectangle' || backdrop.angle || !filled(backdrop)
      || original.label || original.contentLayout || original.contentSlots || endpoints.has(backdrop.id)) continue;
    const before = box(original as SceneElement);
    const matches = display.filter(text => {
      const authored = source.get(text.id)!;
      if (endpoints.has(text.id) || authored.angle) return false;
      const h = Number(text.height), tx = Number(authored.x), ty = Number(authored.y);
      // Match in authored space: another layout stage may have moved the text.
      // Partial accents can use separate text fragments; leave mid-phrase
      // patches and underlines in their original form.
      return Number(original.height) >= h * .65 && Number(original.height) <= h * 1.8
        && Math.abs(ty - before.y) <= h * .45
        && tx >= before.x - 1 && tx - before.x <= Math.min(40, Number(text.fontSize))
        && Number(original.width) >= Number(text.width) * .5
        && (sameGroup(backdrop, text) || original.children?.includes(text.id)
          || Math.abs(ty - before.y) < h * .35);
    });
    if (matches.length !== 1) continue;
    const text = matches[0], authored = source.get(text.id)!, measured = box(text);
    // A backdrop containing other content is a composition, not a title swash.
    const otherContent = scene.some(e => e.id !== text.id && e.id !== backdrop.id && !e.isDeleted
      && e.opacity !== 0 && ['text', 'image', 'rectangle', 'ellipse', 'diamond'].includes(e.type)
      && box(e).x >= before.x && box(e).right <= before.right
      && box(e).y >= before.y && box(e).bottom <= before.bottom);
    if (otherContent || original.children?.some(id => id !== text.id)) continue;
    const font = Number(text.fontSize), padX = Math.max(12, font * .35), padY = Math.max(7, font * .18);
    const outlined = backdrop.strokeColor !== 'transparent' && backdrop.strokeColor !== 'none';
    let x = measured.x - padX, y = measured.y - padY;
    if (outlined) {
      const centerX = (before.x + before.right) / 2 + Number(text.x) - Number(authored.x);
      const centerY = (before.y + before.bottom) / 2 + Number(text.y) - Number(authored.y);
      x = centerX - Number(text.width) / 2 - padX;
      y = centerY - Number(text.height) / 2 - padY;
      updates.set(text.id, { ...text, x: x + padX, y: y + padY });
    }
    updates.set(backdrop.id, { ...backdrop, x, y, width: Number(text.width) + padX * 2,
      height: Number(text.height) + padY * 2 });
  }
  return scene.map(e => updates.get(e.id) ?? e);
}
