import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import type { subjectArtwork } from './subjectCaptions';
import type { Box } from './pathGeometry';

export type SubjectArtwork = ReturnType<typeof subjectArtwork>[number];
export const subjectBox = (e: SceneElement): Box => ({ x: Number(e.x), y: Number(e.y),
  right: Number(e.x) + Number(e.width), bottom: Number(e.y) + Number(e.height) });
export const insideSubject = (a: Box, b: Box) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.right <= a.right + 1 && b.bottom <= a.bottom + 1;
const valid = (b: Box) => [b.x, b.y, b.right, b.bottom].every(Number.isFinite) && b.right > b.x && b.bottom > b.y;
const area = (b: Box) => (b.right - b.x) * (b.bottom - b.y);

/** Ownership is structural first. Recover only an unambiguous, mostly-inside
 * compact card illustration; never attach a nearby independent diagram node. */
export function subjectCardOwner(art: SubjectArtwork, cards: SceneElement[], scene: SceneElement[], declarations: readonly NativeSkeleton[]) {
  const declared = cards.filter(card => declarations.some(e => e.id === card.id
    && e.children?.some(id => art.ids.has(id) || id === art.id)));
  if (declared.length === 1) return { card: declared[0], explicit: true };
  if (declared.length > 1) return;
  const grouped = cards.filter(card => (card.groupIds as string[] || []).some(group => scene.some(e => art.ids.has(e.id)
    && (e.groupIds as string[] || []).includes(group))) && insideSubject(subjectBox(card), art));
  if (grouped.length === 1) return { card: grouped[0], explicit: true };
  // An independently connected icon keeps its own position and endpoint.
  if (scene.some(e => e.type === 'arrow' && [e.startBinding, e.endBinding].some(binding =>
    binding && art.ids.has(String((binding as { elementId?: string }).elementId))))) return;
  const candidates = cards.filter(card => {
    const b = subjectBox(card);
    if (!valid(b) || !valid(art) || Number(card.width) > 600 || Number(card.height) > 360 || art.ids.has(card.id)) return false;
    const overlap = Math.max(0, Math.min(b.right, art.right) - Math.max(b.x, art.x))
      * Math.max(0, Math.min(b.bottom, art.bottom) - Math.max(b.y, art.y));
    const center = { x: (art.x + art.right) / 2, y: (art.y + art.bottom) / 2 };
    return overlap / area(art) >= .6 && area(art) < area(b) * .6
      && center.x > b.x && center.x < b.right && center.y > b.y && center.y < b.bottom;
  });
  if (candidates.length === 1) return { card: candidates[0], explicit: false };
}
