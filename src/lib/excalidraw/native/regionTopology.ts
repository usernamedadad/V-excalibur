import type { SceneElement } from './design';
import { containsBox, elementBox, shortAdjacentNodes, stackedRegions, type RegionBox } from './regionGeometry';

type Side = 'left' | 'right' | 'top' | 'bottom';
export type RegionAdjacency = { start: Side; end: Side; gap: number };

/** Spatial neighbours, not positions in a flattened list. A sibling panel in
 * the facing corridor blocks adjacency; a side panel does not break a column. */
export function regionAdjacency(a: RegionBox, b: RegionBox, regions: RegionBox[]): RegionAdjacency | undefined {
  if (a.id === b.id || containsBox(a, b) || containsBox(b, a)) return;
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const vertical = overlapX >= Math.min(a.width, b.width) * .55;
  const horizontal = overlapY >= Math.min(a.height, b.height) * .55;
  if (!vertical && !horizontal) return;
  const [first, last] = (vertical ? a.y < b.y : a.x < b.x) ? [a, b] : [b, a];
  const gap = vertical ? last.y - first.y - first.height : last.x - first.x - first.width;
  if (gap < -8) return;
  const axis = vertical ? (Math.max(a.x, b.x) + Math.min(a.x + a.width, b.x + b.width)) / 2
    : (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) / 2;
  const blocked = regions.some(box => {
    if (box.id === a.id || box.id === b.id || containsBox(box, a) || containsBox(box, b)) return false;
    return vertical ? box.y < last.y && box.y + box.height > first.y + first.height && box.x < axis + 4 && box.x + box.width > axis - 4
      : box.x < last.x && box.x + box.width > first.x + first.width && box.y < axis + 4 && box.y + box.height > axis - 4;
  });
  if (blocked) return;
  const forward = first.id === a.id;
  return { gap, start: vertical ? forward ? 'bottom' : 'top' : forward ? 'right' : 'left',
    end: vertical ? forward ? 'top' : 'bottom' : forward ? 'left' : 'right' };
}

/** Require a clear three-band backbone. Declared side/parallel panels join the
 * same overview without forcing an arbitrary freeboard into a layered graph. */
export function overviewRegions(elements: SceneElement[]): RegionBox[] {
  const boxes = elements.filter(element => ['rectangle', 'frame'].includes(element.type)).map(elementBox)
    .filter((box): box is RegionBox => Boolean(box));
  const widest = Math.max(0, ...boxes.map(box => box.width));
  const geometricPanel = (box: RegionBox) => box.width >= widest * .25
    && boxes.filter(child => child.id !== box.id && containsBox(box, child)).length >= 2;
  const candidates = boxes.filter(box => box.height >= 60 && (box.children.length > 0 || box.width >= widest * .6 || geometricPanel(box))
    && (box.children.length > 0 || elements.find(element => element.id === box.id)?.strokeColor !== 'transparent'));
  const wrappers = new Set(candidates.filter(parent => {
    const nested = candidates.filter(child => child.id !== parent.id && containsBox(parent, child));
    if (nested.length !== candidates.length - 1) return false;
    return nested.filter(child => !nested.some(other => other.id !== child.id && containsBox(other, child))).length >= 3;
  }).map(box => box.id));
  const panels = candidates.filter(box => !wrappers.has(box.id));
  const outer = panels.filter(box => !panels.some(parent => parent.id !== box.id && containsBox(parent, box)));
  // Retain the existing inference for a unique standalone shared component.
  const legacy = stackedRegions(elements).filter(box => !outer.some(parent => parent.id === box.id || containsBox(parent, box)));
  const regions = [...outer, ...legacy].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  if (regions.length < 3 || regions.length > 24) return [];
  const depth = new Map<string, number>();
  for (const region of regions) {
    const previous = regions.filter(other => other.y < region.y && regionAdjacency(other, region, regions)?.start === 'bottom');
    depth.set(region.id, 1 + Math.max(0, ...previous.map(other => depth.get(other.id) || 0)));
  }
  return Math.max(...depth.values()) >= 3 ? regions : [];
}

/** Facing node links may run vertically or horizontally between nearby panels. */
export function shortRegionNodes(a: RegionBox | undefined, b: RegionBox | undefined, first: RegionBox, second: RegionBox, regions: RegionBox[]) {
  const pair = regionAdjacency(first, second, regions);
  if (!a || !b || !pair) return false;
  if (pair.start === 'top' || pair.start === 'bottom') return shortAdjacentNodes(a, b, first, second);
  const [left, right] = a.x < b.x ? [a, b] : [b, a];
  const overlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const gap = right.x - left.x - left.width;
  return overlap >= Math.min(a.height, b.height) * .55 && gap >= 0 && gap <= Math.max(100, pair.gap + Math.min(a.width, b.width));
}
