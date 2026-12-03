import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { declaredSubjectArtwork } from './declaredSubjectArtwork';
import { insideSubject, subjectBox, type SubjectArtwork } from './subjectOwnership';
import { layoutSplitSubject } from './splitSubjectLayout';

/** Move a complete editable illustration, including its embedded words. */
export function placeSubjectArtwork(e: SceneElement, art: SubjectArtwork, x: number, y: number, scale: number): SceneElement {
  if (!art.ids.has(e.id)) return e;
  const next: SceneElement = { ...e, x: x + (Number(e.x) - art.x) * scale, y: y + (Number(e.y) - art.y) * scale,
    width: Number(e.width) * scale, height: Number(e.height) * scale };
  if (e.type === 'text') next.fontSize = Number(e.fontSize) * scale;
  if (Array.isArray(e.points)) next.points = (e.points as number[][]).map(point => point.map(value => value * scale));
  return next;
}

/** Execute a model-chosen card composition using measured SDK text/art bounds.
 * No added/deleted icons, semantic matching, font shrinking or card growth. */
export function layoutSubjectCards(scene: SceneElement[], declarations: readonly NativeSkeleton[]): SceneElement[] {
  let result = scene;
  const connectorIds = new Set(scene.filter(e => e.type === 'arrow').map(e => e.id));
  const splitHeights = splitFamilyHeights(scene, declarations);
  for (const declared of declarations.filter(e => e.contentLayout)) {
    const card = result.find(e => e.id === declared.id);
    const labels = result.filter(e => e.type === 'text' && e.containerId === declared.id && !e.angle);
    if (!card || card.angle || labels.length !== 1) continue;
    const artworks = declaredSubjectArtwork(result,declared);
    if (artworks.length > 1) {
      result = layoutSplitSubject(result, declared, declarations, card, labels[0], artworks,
        placeSubjectArtwork, splitHeights.get(card.id)) ?? result;
      continue;
    }
    if (artworks.length !== 1) continue;
    const originalArt = artworks[0], label = labels[0], parent = subjectBox(card), text = subjectBox(label);
    // A declared caption beside a library instance is also owned content.
    // Include it in the intact artwork footprint rather than treating it as
    // an obstacle or leaving it at its pre-layout coordinates.
    const captions = result.filter(e => e.type === 'text' && !e.containerId && !e.angle
      && !originalArt.ids.has(e.id) && declared.children?.includes(e.id));
    const bounds = [originalArt, ...captions.map(subjectBox)];
    const art: SubjectArtwork = { ...originalArt, ids: new Set([...originalArt.ids, ...captions.map(e => e.id)]),
      x: Math.min(...bounds.map(b => b.x)), y: Math.min(...bounds.map(b => b.y)),
      right: Math.max(...bounds.map(b => b.right)), bottom: Math.max(...bounds.map(b => b.bottom)) };
    const pad = 12, gap = 10, width = text.right - text.x, height = text.bottom - text.y;
    const innerWidth = Number(card.width) - 2 * pad, innerHeight = Number(card.height) - 2 * pad;
    const horizontal = declared.contentLayout === 'icon-left';
    const heightScale = Math.min(1, innerHeight / (art.bottom - art.y));
    const centeredCaption = horizontal && (Number(card.width) - width) / 2 - pad - gap >= (art.right - art.x) * heightScale;
    const spaceWidth = horizontal ? centeredCaption ? (Number(card.width) - width) / 2 - pad - gap : innerWidth - width - gap : innerWidth;
    const spaceHeight = horizontal ? innerHeight : innerHeight - height - gap;
    const scale = Math.min(1, spaceWidth / (art.right - art.x), spaceHeight / (art.bottom - art.y));
    if (![width, height, scale].every(Number.isFinite) || scale < .6 || width > innerWidth || height > innerHeight) continue;
    const w = (art.right - art.x) * scale, h = (art.bottom - art.y) * scale;
    // SDK-bound captions are re-positioned from alignment during restore and
    // native edits. Coordinate art with that durable position (SDK inset 5),
    // instead of moving text coordinates that restore will silently recenter.
    const textX = horizontal && !centeredCaption ? parent.right - 5 - width : parent.x + (Number(card.width) - width) / 2;
    const textY = horizontal ? parent.y + (Number(card.height) - height) / 2 : parent.bottom - 5 - height;
    const startX = horizontal ? textX - gap - w : parent.x + (Number(card.width) - w) / 2;
    const startY = horizontal ? parent.y + (Number(card.height) - h) / 2 : textY - gap - h;
    const textAlign = horizontal && !centeredCaption ? 'right' : 'center';
    const verticalAlign = horizontal ? 'middle' : 'bottom';
    if (Math.abs(scale - 1) < 1e-9 && Math.abs(startX - art.x) + Math.abs(startY - art.y) < 1e-7
      && Math.abs(textX - Number(label.x)) + Math.abs(textY - Number(label.y)) < 1e-7
      && label.textAlign === textAlign && label.verticalAlign === verticalAlign && label.autoResize === false) continue;
    const targets = [{ x: startX, y: startY, right: startX + w, bottom: startY + h },
      { x: textX, y: textY, right: textX + width, bottom: textY + height }];
    const blocked = result.some(e => !art.ids.has(e.id) && e.id !== card.id && e.id !== label.id
      && !(e.type === 'text' && connectorIds.has(String(e.containerId)))
      && !e.isDeleted && e.opacity !== 0 && ['text', 'rectangle', 'ellipse', 'diamond', 'image'].includes(e.type)
      && insideSubject(parent, subjectBox(e)) && targets.some(b => {
        const other = subjectBox(e);
        return b.x < other.right && b.right > other.x && b.y < other.bottom && b.bottom > other.y;
      }));
    if (blocked) continue;
    result = result.map(e => e.id === label.id ? { ...e, x: textX, y: textY, autoResize: false,
      textAlign, verticalAlign }
      : placeSubjectArtwork(e, art, startX, startY, scale));
  }
  return result;
}

/** Share space only within an explicitly declared row whose members all chose
 * the same two-object composition. A mixed-role row is not a visual family. */
function splitFamilyHeights(scene: SceneElement[], declarations: readonly NativeSkeleton[]) {
  const heights = new Map<string, number>();
  const byId = new Map(scene.map(e => [e.id, e]));
  for (const declared of declarations.filter(e => e.contentLayout === 'icon-top')) {
    const card = byId.get(declared.id), labels = scene.filter(e => e.type === 'text' && e.containerId === declared.id && !e.angle);
    if (!card || card.angle || labels.length !== 1) continue;
    const arts = declaredSubjectArtwork(scene,declared);
    const proposed = layoutSplitSubject(scene, declared, declarations, card, labels[0], arts, placeSubjectArtwork);
    if (proposed) heights.set(card.id, Number(proposed.find(e => e.id === card.id)!.height));
  }
  for (const scope of declarations) {
    for (const row of scope.contentRows || []) {
      if (row.length < 2 || !row.every(id => heights.has(id))) continue;
      const height = Math.max(...row.map(id => heights.get(id)!));
      row.forEach(id => heights.set(id, height));
    }
  }
  return heights;
}
