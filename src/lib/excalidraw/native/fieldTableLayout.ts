import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { fitFieldTableContents } from './fieldTableContents';

/** Field tables can grow after native text wrapping. Preserve the authored
 * rows/columns, but propagate that measured growth before routing relationships.
 * This is not a layout rule for process cards or arbitrary diagrams. */
export function separateFieldTables(scene: SceneElement[], declarations: readonly NativeSkeleton[], intent: string) {
  if (!/\bER\b|实体关系|类图|\bclass diagram\b/i.test(intent)) return scene;
  const declared = new Map(declarations.map(e => [e.id, e]));
  const endpoints = new Set(declarations.flatMap(e => e.connection ? [e.connection.start.id, e.connection.end.id] : [e.start?.id, e.end?.id]));
  const contents = fitFieldTableContents(scene, declarations, endpoints);
  scene = contents.elements;
  const tables = scene.filter(e => ['rectangle', 'diamond'].includes(e.type) && !e.angle && endpoints.has(e.id) && declared.has(e.id)
    && scene.some(t => t.type === 'text' && t.containerId === e.id && (e.type === 'diamond' || (contents.fields.get(e.id)?.length || 0) >= 2
      || /\n/.test(String(t.originalText ?? t.text)) && /\b(?:PK|FK|VARCHAR|INT|String|Boolean)\b|[+-]\s*\w+\s*[:(]/i.test(String(t.originalText ?? t.text)))));
  if (tables.length < 2) return scene;
  const updates = new Map<string, SceneElement>();
  const current = (e: SceneElement) => updates.get(e.id) ?? e;
  const move = (table: SceneElement, dx: number, dy: number) => {
    const ids = new Set([table.id, ...(declared.get(table.id)?.children || []), ...(contents.fields.get(table.id) || [])]);
    scene.filter(e => ids.has(e.id) || e.containerId === table.id).forEach(e => {
      const prior = current(e); updates.set(e.id, { ...prior, x: Number(prior.x) + dx, y: Number(prior.y) + dy });
    });
  };
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'width' : 'height', other = axis === 'x' ? 'y' : 'x', span = axis === 'x' ? 'height' : 'width';
    const sorted = [...tables].sort((a, b) => Number(declared.get(a.id)![axis]) - Number(declared.get(b.id)![axis]));
    sorted.forEach((target, index) => {
      const source = declared.get(target.id)!;
      let shift = 0;
      sorted.slice(0, index).forEach(predecessor => {
        const before = declared.get(predecessor.id)!, actual = current(predecessor), now = current(target);
        if (source[axis] < before[axis] + Number(before[size])) return; // Already-overlapping authored peers are not ordered here.
        const overlap = Math.min(source[other] + Number(source[span]), before[other] + Number(before[span])) - Math.max(source[other], before[other]);
        if (overlap < Math.min(Number(source[span]), Number(before[span])) * .3) return;
        const gap = Math.min(44, Math.max(20, source[axis] - before[axis] - Number(before[size])));
        shift = Math.max(shift, Number(actual[axis]) + Number(actual[size]) + gap - Number(now[axis]));
      });
      if (shift > 0) move(target, axis === 'x' ? shift : 0, axis === 'y' ? shift : 0);
    });
  }
  return updates.size ? scene.map(e => updates.get(e.id) ?? e) : scene;
}
