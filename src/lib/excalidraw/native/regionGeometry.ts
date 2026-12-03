import type { SceneElement } from './design';

export type RegionBox = { id: string; x: number; y: number; width: number; height: number; children: string[] };
export function elementBox(element?: SceneElement): RegionBox | undefined {
  if (!element) return;
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(key => Number(element[key]));
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  return { id: element.id, x, y, width, height, children: Array.isArray(element.children) ? element.children as string[] : [] };
}
export const containsBox = (outer: RegionBox, inner: RegionBox, margin = 3) => inner.x >= outer.x - margin && inner.y >= outer.y - margin
  && inner.x + inner.width <= outer.x + outer.width + margin && inner.y + inner.height <= outer.y + outer.height + margin;

function linksPanel(id: string, panel: RegionBox, elements: SceneElement[]) {
  return elements.some(element => {
    if (element.type !== 'arrow') return false;
    const connection = element.connection as { start: { id: string }; end: { id: string } } | undefined;
    const from = connection?.start.id || (element.start as { id?: string })?.id;
    const to = connection?.end.id || (element.end as { id?: string })?.id;
    const peer = from === id ? to : to === id ? from : undefined;
    const box = peer && elementBox(elements.find(candidate => candidate.id === peer));
    return !!box && containsBox(panel, box);
  });
}

/** Only clear, wide sibling panels qualify; never choose a template by subject. */
export function stackedRegions(elements: SceneElement[]) {
  const boxes = elements.filter(e => ['rectangle', 'frame'].includes(e.type)).map(elementBox).filter((value): value is RegionBox => Boolean(value));
  const widest = Math.max(0, ...boxes.map(value => value.width));
  const candidates = boxes.filter(value => value.width >= widest * .6 && value.height >= 60
    && (value.children.length > 0 || elements.find(e => e.id === value.id)?.strokeColor !== 'transparent'));
  // A whole-board background is a wrapper, not a layer. Require it to enclose
  // ALL candidate panels and at least three separated direct children.
  const wrappers = new Set(candidates.filter(parent => {
    const nested = candidates.filter(child => child.id !== parent.id && containsBox(parent, child));
    if (nested.length !== candidates.length - 1) return false;
    const direct = nested.filter(child => !nested.some(other => other.id !== child.id && containsBox(other, child)))
      .sort((a, b) => a.y - b.y);
    return direct.length >= 3 && direct.slice(1).every((child, i) => child.y >= direct[i].y + direct[i].height - 8);
  }).map(value => value.id));
  const panels = candidates.filter(value => !wrappers.has(value.id));
  const siblings = panels.filter(value => !panels.some(parent => parent.id !== value.id
    && parent.width * parent.height > value.width * value.height && containsBox(parent, value))).sort((a, b) => a.y - b.y);
  if (siblings.length < 3) return [];
  for (let index = 1; index < siblings.length; index++) {
    const a = siblings[index - 1], b = siblings[index];
    const overlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    if (overlap < Math.min(a.width, b.width) * .6 || b.y < a.y + a.height - 8) return [];
  }
  // A standalone shared component between two broad layers can itself be the
  // middle band (no extra decorative layer rectangle is required). Only infer
  // a unique, connected outer card, never a legend or a whole row of peers.
  const endpointIds = new Set(elements.filter(e => e.type === 'arrow').flatMap(e => {
    const connection = e.connection as { start: { id: string }; end: { id: string } } | undefined;
    return [connection?.start.id || (e.start as { id?: string })?.id, connection?.end.id || (e.end as { id?: string })?.id];
  }));
  const intermediate: RegionBox[] = [];
  for (let i = 1; i < siblings.length; i++) {
    const a = siblings[i - 1], b = siblings[i];
    const gap = boxes.filter(box => endpointIds.has(box.id) && box.width >= Math.min(a.width, b.width) * .25
      && box.y >= a.y + a.height && box.y + box.height <= b.y && box.x >= Math.min(a.x, b.x) && box.x + box.width <= Math.max(a.x + a.width, b.x + b.width));
    const outer = gap.filter(box => !gap.some(parent => parent.id !== box.id && containsBox(parent, box)));
    if (outer.length === 1 && linksPanel(outer[0].id, a, elements) && linksPanel(outer[0].id, b, elements)) intermediate.push(outer[0]);
  }
  return [...siblings, ...intermediate].sort((a, b) => a.y - b.y);
}

export function regionOwnership(elements: SceneElement[], regions = stackedRegions(elements)) {
  const byId = new Map(elements.map(element => [element.id, element]));
  const membership = new Map<string, number>(regions.map((region, i) => [region.id, i]));
  const visit = (id: string, index: number, seen: Set<string>) => {
    if (seen.has(id)) return;
    seen.add(id); membership.set(id, index);
    const children = byId.get(id)?.children;
    if (Array.isArray(children)) children.forEach(child => visit(String(child), index, seen));
  };
  regions.forEach((region, i) => region.children.forEach(id => visit(id, i, new Set())));
  return (id: string) => {
    if (membership.has(id)) return membership.get(id);
    const bounds = elementBox(byId.get(id));
    if (!bounds) return undefined;
    const index = regions.findIndex(region => containsBox(region, bounds));
    return index < 0 ? undefined : index;
  };
}

/** Keep already clean node→spanning-bar fans; compact distant nodes use a
 * region-level summary instead. Endpoints must face across the same gap. */
export function shortAdjacentNodes(a: RegionBox | undefined, b: RegionBox | undefined, first: RegionBox, second: RegionBox) {
  if (!a || !b) return false;
  const [top, bottom] = a.y < b.y ? [a, b] : [b, a];
  const overlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const gap = bottom.y - top.y - top.height;
  const panelGap = Math.max(first.y, second.y) - Math.min(first.y + first.height, second.y + second.height);
  return overlap >= Math.min(a.width, b.width) * .55 && gap >= 0 && gap <= Math.max(100, panelGap + Math.min(a.height, b.height));
}

/** A source/sink outside the panels may still have a short facing connection
 * to the nearest boundary layer. Never admit a remote or skipping dependency. */
export function shortOuterNodes(a: RegionBox | undefined, b: RegionBox | undefined, regions: RegionBox[]) {
  if (!a || !b || !regions.length) return false;
  return [[a, b], [b, a]].some(([outer, inner]) => {
    const first = regions[0], last = regions[regions.length - 1];
    const above = outer.y + outer.height <= first.y && containsBox(first, inner);
    const below = outer.y >= last.y + last.height && containsBox(last, inner);
    if (!above && !below) return false;
    const gap = above ? inner.y - outer.y - outer.height : outer.y - inner.y - inner.height;
    return gap <= 120 && shortAdjacentNodes(outer, inner, outer, above ? first : last);
  });
}
