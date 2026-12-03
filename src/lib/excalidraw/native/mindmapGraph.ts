import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';

export interface MindNode { element: SceneElement; ids: Set<string> }
export interface MindEdge { element: SceneElement; from: string; to: string }
export interface MindTree { nodes: Map<string, MindNode>; edges: MindEdge[]; root: string }
const closed = new Set(['rectangle', 'ellipse', 'diamond']);
const bindingId = (value: unknown) => (value as { elementId?: string } | null)?.elementId;
const cx = (e: SceneElement) => Number(e.x) + Number(e.width) / 2;
const cy = (e: SceneElement) => Number(e.y) + Number(e.height) / 2;
const distance = (p: number[], e: SceneElement) => Math.hypot(
  Math.max(Number(e.x) - p[0], 0, p[0] - Number(e.x) - Number(e.width)),
  Math.max(Number(e.y) - p[1], 0, p[1] - Number(e.y) - Number(e.height)));

function members(host: SceneElement, scene: SceneElement[], declared: Map<string, NativeSkeleton>, endpoints: Set<string>) {
  const ids = new Set([host.id]);
  // Descendants and grouped illustrations move intact, including stock lettering.
  for (let pass = 0; pass < 4; pass++) {
    const groups = new Set(scene.filter(e => ids.has(e.id)).flatMap(e => e.groupIds as string[] || [])
      .filter(group => !scene.some(e => e.id !== host.id && endpoints.has(e.id) && (e.groupIds as string[] || []).includes(group))));
    const children = new Set([...ids].flatMap(id => declared.get(id)?.children || []));
    scene.forEach(e => {
      if (children.has(e.id) || ids.has(String(e.containerId)) || ids.has(libraryInstanceId(e) || '')
        || (e.groupIds as string[] || []).some(g => groups.has(g))) ids.add(e.id);
    });
  }
  return ids;
}

/** Require an actual connected tree. Ordinary flows, cyclic concept maps and
 * incomplete streamed graphs keep their authored composition. */
export function mindmapTree(scene: SceneElement[], declarations: readonly NativeSkeleton[], partial = false,
  preferredRoot?: string): MindTree | undefined {
  const declared = new Map(declarations.map(e => [e.id, e]));
  const endpoints = new Set(declarations.flatMap(e => e.connection ? [e.connection.start.id, e.connection.end.id] : [e.start?.id, e.end?.id]).filter((id): id is string => !!id));
  const candidates = scene.filter(e => closed.has(e.type) && !e.angle && !e.isDeleted && e.opacity !== 0
    && (endpoints.has(e.id) || scene.some(t => t.type === 'text' && t.containerId === e.id)
      || declared.get(e.id)?.children?.some(id => scene.some(t => t.id === id && t.type === 'text'))));
  const nodes = new Map(candidates.map(element => [element.id, { element, ids: members(element, scene, declared, endpoints) }]));
  // A card's internal illustration is not another concept node.
  for (const [id] of nodes) if ([...nodes.values()].some(n => n.element.id !== id && n.ids.has(id))) nodes.delete(id);
  if (nodes.size < 3 || nodes.size > 60) return;
  const paths: SceneElement[] = [...scene, ...declarations.filter(e => e.connection && !scene.some(s => s.id === e.id))];
  let edges = paths.flatMap(element => {
    if (!['arrow', 'line'].includes(element.type)) return [];
    const d = declared.get(element.id);
    const from = d?.connection?.start.id || d?.start?.id || bindingId(element.startBinding);
    const to = d?.connection?.end.id || d?.end?.id || bindingId(element.endBinding);
    return from && to && from !== to && nodes.has(from) && nodes.has(to) ? [{ element, from, to }] : [];
  });
  if (!edges.length) edges = recoverGeometricStar(scene, nodes);
  if (partial || preferredRoot) {
    let root = preferredRoot && nodes.has(preferredRoot) ? preferredRoot
      : [...nodes.keys()].find(id => !edges.some(edge => edge.to === id) && edges.filter(edge => edge.from === id).length >= 2);
    if (!root) return;
    // A parent may arrive after its subtree. Follow only explicit parent edges.
    const parents = new Set<string>();
    while (edges.some(edge => edge.to === root)) {
      if (parents.has(root)) return;
      parents.add(root);
      const incoming = edges.filter(edge => edge.to === root);
      if (incoming.length !== 1) return;
      root = incoming[0].from;
    }
    const connected = new Set<string>(), pending = [root];
    while (pending.length) {
      const id = pending.pop()!;
      if (connected.has(id)) continue;
      connected.add(id); pending.push(...edges.filter(edge => edge.from === id).map(edge => edge.to));
    }
    for (const id of nodes.keys()) if (!connected.has(id)) nodes.delete(id);
    edges = edges.filter(edge => connected.has(edge.from) && connected.has(edge.to));
    if (nodes.size < 3) return;
  }
  if (edges.length !== nodes.size - 1) return;
  const roots = [...nodes.keys()].filter(id => !edges.some(e => e.to === id));
  if (roots.length !== 1 || edges.filter(e => e.from === roots[0]).length < 2) return;
  const seen = new Set<string>(), pending = [roots[0]];
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) return;
    seen.add(id); pending.push(...edges.filter(e => e.from === id).map(e => e.to));
  }
  if (seen.size !== nodes.size) return;
  return { nodes, edges, root: roots[0] };
}

/** Narrow legacy fallback: all unowned lines must already meet one central
 * subject and uniquely cover every branch. No new relationship is invented. */
function recoverGeometricStar(scene: SceneElement[], nodes: Map<string, MindNode>): MindEdge[] {
  if (nodes.size > 9) return [];
  const owned = new Set([...nodes.values()].flatMap(n => [...n.ids]));
  const lines = scene.filter(e => ['line', 'arrow'].includes(e.type) && !owned.has(e.id)
    && !(e.groupIds as string[] || []).length && !e.boundElements && !e.containerId
    && Array.isArray(e.points) && e.points.length >= 2);
  if (lines.length !== nodes.size - 1) return [];
  const ends = lines.map(e => {
    const points = e.points as number[][];
    return [points[0], points[points.length - 1]].map(p => [Number(e.x) + p[0], Number(e.y) + p[1]]);
  });
  const root = [...nodes.values()].filter(n => ends.every(pair => pair.some(p => distance(p, n.element) <= 8)));
  if (root.length !== 1) return [];
  const center = root[0].element, branches = [...nodes.values()].filter(n => n.element.id !== center.id);
  const destinations = ends.map(pair => distance(pair[0], center) <= 8 ? pair[1] : pair[0]);
  const costs = destinations.map(p => branches.map(n => distance(p, n.element) > 32 ? Infinity
    : Math.hypot(p[0] - cx(n.element), p[1] - cy(n.element))));
  const states = new Map<number, { cost: number; path: number[] }>([[0, { cost: 0, path: [] }]]);
  for (let mask = 0; mask < (1 << branches.length); mask++) {
    const state = states.get(mask); if (!state || state.path.length === branches.length) continue;
    branches.forEach((_, index) => {
      if (mask & (1 << index)) return;
      const cost = state.cost + costs[state.path.length][index], next = mask | (1 << index);
      if (Number.isFinite(cost) && cost < (states.get(next)?.cost ?? Infinity)) states.set(next, { cost, path: [...state.path, index] });
    });
  }
  const best = states.get((1 << branches.length) - 1);
  return best ? lines.map((element, i) => ({ element, from: center.id, to: branches[best.path[i]].element.id })) : [];
}
