import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { insideSubject, subjectBox, type SubjectArtwork } from './subjectOwnership';

type PlaceArtwork = (element: SceneElement, artwork: SubjectArtwork, x: number, y: number, scale: number) => SceneElement;

/** Preserve an explicitly authored illustration / caption / secondary object
 * stack. Positions establish the order; no names, asset types or role guesses.
 * Growth is allowed only when the enclosing declared rows can reserve space. */
export function layoutSplitSubject(scene: SceneElement[], declared: NativeSkeleton,
  declarations: readonly NativeSkeleton[], card: SceneElement, label: SceneElement,
  artworks: SubjectArtwork[], placeArtwork: PlaceArtwork, minimumHeight = 0): SceneElement[] | undefined {
  if (declared.contentLayout !== 'icon-top' || artworks.length !== 2 || label.verticalAlign === 'top'
    || label.verticalAlign === 'bottom' || artworks.some(a => a.ids.has(card.id))) return;
  const [upper, lower] = [...artworks].sort((a, b) => a.y - b.y);
  if ([...upper.ids].some(id => lower.ids.has(id))) return;
  const parent = subjectBox(card), text = subjectBox(label), middle = (text.y + text.bottom) / 2;
  if ((upper.y + upper.bottom) / 2 >= middle || (lower.y + lower.bottom) / 2 <= middle) return;
  const pad = 12, gap = 10, textWidth = text.right - text.x, textHeight = text.bottom - text.y;
  const width = parent.right - parent.x, originalHeight = parent.bottom - parent.y;
  if (textWidth > width - 2 * pad) return;
  const innerWidth = width - 2 * pad;
  const sizes = [upper, lower].map(a => ({ width: a.right - a.x, height: a.bottom - a.y }));
  if (sizes.some(s => ![s.width, s.height].every(n => Number.isFinite(n) && n > 0) || innerWidth / s.width < .6)) return;
  const requiredHeight = textHeight + 2 * (pad + gap + Math.max(...sizes.map(s => s.height * .6)));
  const canGrow = declarations.some(region => region.contentRows?.flat().includes(card.id));
  if (Math.max(requiredHeight, minimumHeight) > originalHeight + 1e-7 && !canGrow) return;
  const height = Math.max(originalHeight, requiredHeight, minimumHeight), halfSpace = (height - textHeight) / 2 - pad - gap;
  const textX = parent.x + (width - textWidth) / 2, textY = parent.y + (height - textHeight) / 2;
  const placements = [upper, lower].map((art, i) => {
    const size = sizes[i], scale = Math.min(1, innerWidth / size.width, halfSpace / size.height);
    const x = parent.x + (width - size.width * scale) / 2;
    const y = i === 0 ? textY - gap - size.height * scale : textY + textHeight + gap;
    return { art, x, y, scale, box: { x, y, right: x + size.width * scale, bottom: y + size.height * scale } };
  });
  const ids = new Set([card.id, label.id, ...upper.ids, ...lower.ids]);
  const targets = [...placements.map(p => p.box),
    { x: textX, y: textY, right: textX + textWidth, bottom: textY + textHeight }];
  const blocked = scene.some(e => !ids.has(e.id) && !e.isDeleted && e.opacity !== 0 && !e.angle
    && ['text', 'rectangle', 'ellipse', 'diamond', 'image'].includes(e.type)
    && insideSubject(parent, subjectBox(e)) && targets.some(target => {
      const b = subjectBox(e);
      return b.x < target.right && b.right > target.x && b.y < target.bottom && b.bottom > target.y;
    }));
  if (blocked) return;
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-7;
  if (close(height, originalHeight) && close(textX, text.x) && close(textY, text.y)
    && label.textAlign === 'center' && label.verticalAlign === 'middle'
    && placements.every(p => close(p.scale, 1) && close(p.x, p.art.x) && close(p.y, p.art.y))) return scene;
  return scene.map(e => {
    if (e.id === card.id) return { ...e, height };
    if (e.id === label.id) return { ...e, x: textX, y: textY, textAlign: 'center', verticalAlign: 'middle', autoResize: false };
    const placement = placements.find(p => p.art.ids.has(e.id));
    return placement ? placeArtwork(e, placement.art, placement.x, placement.y, placement.scale) : e;
  });
}
