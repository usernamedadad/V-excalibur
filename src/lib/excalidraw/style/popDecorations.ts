import { ARTWELL_PREFIX, DECORATION_KEY, TITLE_ACCENT_PREFIX, type StyleElement } from './metadata';

const inside = (outer: StyleElement, inner: StyleElement) => inner.x >= outer.x && inner.y >= outer.y
  && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
function visibleBounds(element: StyleElement) {
  if (element.type !== 'line' || !element.points?.length) return element;
  const xs = element.points.map(([x]: number[]) => element.x + x), ys = element.points.map(([, y]: number[]) => element.y + y);
  return { ...element, x: Math.min(...xs), y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
export function artworkWell(owner: StyleElement, elements: readonly StyleElement[], protectedIds: Set<string>) {
  const art = elements.map(visibleBounds).filter(e => e.id !== owner.id && !e.isDeleted && protectedIds.has(e.id) && inside(owner, e)
    && e.width * e.height < owner.width * owner.height * .5);
  if (!art.length) return undefined;
  const left = Math.min(...art.map(e => e.x)), top = Math.min(...art.map(e => e.y));
  const width = Math.max(...art.map(e => e.x + e.width)) - left, height = Math.max(...art.map(e => e.y + e.height)) - top;
  if (width > owner.width * .85 || height > owner.height * .7) return undefined;
  const padding = Math.min(7, Math.max(2, Math.min(owner.width, owner.height) * .035));
  const well = { artIds: art.map(e => e.id), x: Math.max(owner.x + 2, left - padding), y: Math.max(owner.y + 2, top - padding),
    width: Math.min(owner.width - 4, width + padding * 2), height: Math.min(owner.height - 4, height + padding * 2) };
  if (elements.some(e => e.type === 'text' && !e.isDeleted && !protectedIds.has(e.id)
    && e.x < well.x + well.width && e.x + e.width > well.x && e.y < well.y + well.height && e.y + e.height > well.y)) return undefined;
  return well;
}

function textWidth(e: StyleElement) {
  const lines = String(e.text || '').split('\n');
  if (typeof document !== 'undefined') {
    const context = document.createElement('canvas').getContext('2d');
    if (context) {
      context.font = `${e.fontSize}px ${e.fontFamily === 7 ? '"Lilita One"' : 'Excalifont, Xiaolai, sans-serif'}`;
      return Math.min(e.width, Math.max(...lines.map(line => context.measureText(line).width)));
    }
  }
  return Math.min(e.width, Math.max(...lines.map(line => [...line].reduce((w, c) => w + (/[^\x00-\xff]/.test(c) ? 1 : .6), 0))) * e.fontSize);
}
export function titleAccent(owner: StyleElement) {
  const width = textWidth(owner), size = Number(owner.fontSize);
  const textX = owner.x + (owner.textAlign === 'center' ? (owner.width - width) / 2 : owner.textAlign === 'right' ? owner.width - width : 0);
  return { x: textX - 6, y: owner.y + size * .35, width: width + 12, height: Math.max(4, size * .68) };
}

export function popDecoration(owner: StyleElement, kind: 'artwell' | 'title-accent', geometry: { x: number; y: number; width: number; height: number }, artIds?: string[]): StyleElement {
  return { id: `${kind === 'artwell' ? ARTWELL_PREFIX : TITLE_ACCENT_PREFIX}${owner.id}`, type: 'rectangle',
    x: geometry.x, y: geometry.y, width: geometry.width, height: geometry.height,
    angle: owner.angle || 0, strokeColor: kind === 'artwell' ? '#161616' : 'transparent',
    backgroundColor: kind === 'artwell' ? '#fffef8' : '#ffcf24', strokeWidth: 1,
    roughness: .35, fillStyle: 'solid', opacity: 100, roundness: kind === 'artwell' ? owner.roundness : null,
    groupIds: owner.groupIds || [], frameId: owner.frameId, boundElements: null, link: null, isDeleted: false,
    customData: { [DECORATION_KEY]: { version: 1, ownerId: owner.id, kind, ...(artIds ? { artIds } : {}) } } };
}
