import type { SceneElement } from './design';
import { subjectArtwork } from './subjectCaptions';
import { libraryInstanceId } from '../library/catalog';
import type { Box } from './pathGeometry';
import type { NativeSkeleton } from './protocol';
import { subjectCardOwner } from './subjectOwnership';
import { placeSubjectArtwork } from './subjectLayout';
const box = (e: SceneElement): Box => ({ x: Number(e.x), y: Number(e.y), right: Number(e.x) + Number(e.width), bottom: Number(e.y) + Number(e.height) });
const contains = (a: Box, b: Box) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.right <= a.right + 1 && b.bottom <= a.bottom + 1;
const overlap = (a: Box, b: Box) => a.x < b.right + 6 && b.x < a.right + 6 && a.y < b.bottom + 6 && b.y < a.bottom + 6;

/** Fit intact artwork beside its SDK-owned label. A declared or fully contained
 * compact-card illustration may share a new label alignment when needed;
 * preserve words, font size, card dimensions, complete artwork and peer positions. */
export function fitSubjectContents(scene: SceneElement[], declarations: readonly NativeSkeleton[] = []): SceneElement[] {
  let result = scene;
  const declared = new Map(declarations.map(e => [e.id, e]));
  const freeCaptions = new Map<string, { artwork: string; caption: string }>();
  for (const card of declarations) {
    if (card.children?.length !== 2 || card.contentSlots || card.contentRows) continue;
    const artwork = card.children.find(id => declared.get(id)?.type === 'library');
    const caption = card.children.find(id => declared.get(id)?.type === 'text');
    if (artwork && caption) freeCaptions.set(card.id, { artwork, caption });
  }
  const cards = scene.filter(e => e.type === 'rectangle' && !e.angle && !libraryInstanceId(e)
    && (freeCaptions.has(e.id) || scene.some(text => text.type === 'text' && text.containerId === e.id)));
  const artwork = subjectArtwork(scene).filter(art => !cards.some(card => art.ids.has(card.id)));
  for (const art of artwork) {
    const owner = subjectCardOwner(art, cards, scene, declarations);
    if (!owner) continue;
    const { card, explicit } = owner;
    // A free caption counts only when both it and the asset are explicit
    // children of this simple card. Neighbouring headings and scope labels
    // stay independent, even when the geometry happens to overlap.
    const owned = freeCaptions.get(card.id);
    const freeCaption = explicit && owned?.artwork === art.id ? owned.caption : undefined;
    const labels = result.filter(e => e.type === 'text' && !e.angle && (e.containerId === card.id ||
      e.id === freeCaption && !e.containerId && !e.locked));
    if (labels.length !== 1 || contains(box(card), art) && !overlap(art, box(labels[0]))) continue;
    const label = box(labels[0]), parent = box(card), pad = explicit ? 20 : 10, gap = 8;
    const inner = { x: parent.x + pad, y: parent.y + pad, right: parent.right - pad, bottom: parent.bottom - pad };
    const width = art.right - art.x, height = art.bottom - art.y;
    const blockedByContent = (target: Box) => result.some(e => e.id !== card.id && e.id !== labels[0].id && !art.ids.has(e.id) && e.containerId !== card.id
      && !e.isDeleted && e.opacity !== 0 && ['text', 'rectangle', 'ellipse', 'diamond', 'image'].includes(e.type)
      && !e.angle && contains(parent, box(e)) && overlap(target, box(e)));
    const candidatesFor = (labelBox: Box, verticalAlign?: string, textAlign?: string) => [
      { ...inner, bottom: Math.min(inner.bottom, labelBox.y - gap) },
      { ...inner, y: Math.max(inner.y, labelBox.bottom + gap) },
      { ...inner, right: Math.min(inner.right, labelBox.x - gap) },
      { ...inner, x: Math.max(inner.x, labelBox.right + gap) },
    ].flatMap(slot => {
      const scale = Math.min(1, (slot.right - slot.x) / width, (slot.bottom - slot.y) / height);
      if (!Number.isFinite(scale) || scale < .6) return [];
      const w = width * scale, h = height * scale;
      const x = Math.max(slot.x, Math.min(art.x + (width - w) / 2, slot.right - w));
      const y = Math.max(slot.y, Math.min(art.y + (height - h) / 2, slot.bottom - h));
      const target = { x, y, right: x + w, bottom: y + h };
      const distance = Math.hypot(x - art.x, y - art.y);
      if (blockedByContent(target) || verticalAlign && distance > 160 || !contains(parent, art) && distance > 160) return [];
      return [{ x, y, scale, labelBox, verticalAlign, textAlign,
        cost: distance + (1 - scale) * 100 + Math.hypot(labelBox.x - label.x, labelBox.y - label.y) }];
    });
    let candidates = candidatesFor(label);
    // A declared inside illustration may share the card with its intact bound
    // label. Only relocate that label if no existing readable slot is available.
    const compactOwner = contains(parent, art) && Number(card.width) <= 600 && Number(card.height) <= 360
      && !cards.some(other => other.id !== card.id && contains(parent, box(other)));
    if (!candidates.length && (explicit || compactOwner || !contains(parent, art))) {
      const h = label.bottom - label.y;
      const alternatives = [
        { y: parent.bottom - 5 - h, verticalAlign: 'bottom' },
        { y: parent.y + 5, verticalAlign: 'top' },
      ];
      candidates = alternatives.flatMap(({ y, verticalAlign }) => {
        const proposed = { ...label, y, bottom: y + h };
        return !contains(parent, proposed) || blockedByContent(proposed) ? [] : candidatesFor(proposed, verticalAlign);
      });
      const w = label.right - label.x;
      for (const textAlign of ['right', 'left']) {
        const x = textAlign === 'right' ? parent.right - 5 - w : parent.x + 5;
        const proposed = { ...label, x, right: x + w };
        if (contains(parent, proposed) && !blockedByContent(proposed)) candidates.push(...candidatesFor(proposed, undefined, textAlign));
      }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const target = candidates[0];
    if (!target) continue;
    result = result.map(e => {
      if (e.id === labels[0].id && (target.verticalAlign || target.textAlign)) return { ...e,
        x: target.labelBox.x, y: target.labelBox.y,
        ...(target.verticalAlign ? { verticalAlign: target.verticalAlign } : {}),
        ...(target.textAlign ? { textAlign: target.textAlign } : {}) };
      return placeSubjectArtwork(e, art, target.x, target.y, target.scale);
    });
  }
  return result;
}
