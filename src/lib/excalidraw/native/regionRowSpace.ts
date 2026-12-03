import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';

type Box = readonly number[];
type Measure = (element: SceneElement) => Box;
const contains = (a: Box, b: Box) => a[0] <= b[0] + 1 && a[1] <= b[1] + 1 && a[2] >= b[2] - 1 && a[3] >= b[3] - 1;
const overlap = (a: Box, b: Box) => a[0] < b[2] - 1 && a[2] > b[0] + 1 && a[1] < b[3] - 1 && a[3] > b[1] + 1;

/** Reserve height only for an explicitly requested internal row layout. Move
 * existing sibling scopes together, never reorder them or take a side note. */
export function reserveRegionRowSpace(scene: SceneElement[], scope: NativeSkeleton, before: Box, after: Box,
  declarations: readonly NativeSkeleton[], measure: Measure, descendants: (id: string) => Set<string>): SceneElement[] {
  if (after[3] <= before[3] + 1 || after[2] > before[2] + 1) return scene;
  const byId = new Map(scene.map(e => [e.id, e]));
  const parents = declarations.filter(e => e.children?.includes(scope.id));
  if (parents.length > 1) return scene;
  const parent = parents[0], own = descendants(scope.id);
  const siblings = declarations.filter(e => e.id !== scope.id && e.type === 'rectangle' && e.children?.length
    && (!parent || parent.children?.includes(e.id)) && !own.has(e.id) && !descendants(e.id).has(scope.id))
    .flatMap(e => {
      const actual = byId.get(e.id); if (!actual || actual.angle) return [];
      const b = measure(actual), common = Math.min(before[2], b[2]) - Math.max(before[0], b[0]);
      return b.every(Number.isFinite) && b[1] >= before[3] - 1 && common >= Math.min(before[2] - before[0], b[2] - b[0]) * .6
        ? [{ id: e.id, b }] : [];
    }).sort((a, b) => a.b[1] - b.b[1]);
  const first = siblings[0];
  if (!first || first.b[1] >= after[3] + 32) return scene;
  const delta = after[3] + 32 - first.b[1];
  const moving = new Set(siblings.flatMap(e => [...descendants(e.id)]));
  const moves = (e: SceneElement) => moving.has(e.id) || moving.has(String(e.containerId)) || moving.has(libraryInstanceId(e) || '');
  const stationary = scene.filter(e => !moves(e) && !own.has(e.id) && !own.has(String(e.containerId))
    && !own.has(libraryInstanceId(e) || '') && !e.isDeleted && e.opacity !== 0
    && ['rectangle', 'ellipse', 'diamond', 'text', 'image'].includes(e.type));
  const roots = siblings.map(e => e.b);
  if (roots.some(b => stationary.some(e => {
    const other = measure(e);
    return !contains(other, b) && overlap([b[0], b[1] + delta, b[2], b[3] + delta], other);
  }))) return scene;
  if (scene.some(e => moves(e) && (!Number.isFinite(Number(e.y)) || Math.abs(Number(e.y) + delta) > 30_000))) return scene;
  return scene.map(e => moves(e) && e.type !== 'arrow' ? { ...e, y: Number(e.y) + delta } : e);
}
