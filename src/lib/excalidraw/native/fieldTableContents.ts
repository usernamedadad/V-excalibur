import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';

const field = /\b(?:PK|FK|VARCHAR|INT|DATE|DECIMAL|String|Boolean)\b|[+-]\s*\w+\s*[:(]/i;
const text = (e: SceneElement) => String(e.originalText ?? e.text ?? '');

/** Resolve only typed field rows uniquely inside an authored entity rectangle.
 * Ordinary prose, legends and free cardinality labels are not table contents. */
export function fitFieldTableContents(scene: SceneElement[], declarations: readonly NativeSkeleton[], endpoints: Set<string | undefined>) {
  const declared = new Map(declarations.map(e => [e.id, e]));
  const cards = scene.filter(e => e.type === 'rectangle' && endpoints.has(e.id) && !e.angle && declared.has(e.id));
  const fields = new Map<string, string[]>();
  scene.filter(e => e.type === 'text' && !e.containerId && !e.angle && field.test(text(e))).forEach(e => {
    const source = declared.get(e.id); if (!source) return;
    const owners = cards.filter(card => {
      const parent = declared.get(card.id)!;
      return source.x >= parent.x && source.x < parent.x + Number(parent.width)
        && source.y >= parent.y && source.y < parent.y + Number(parent.height);
    });
    if (owners.length !== 1) return;
    const id = owners[0].id; fields.set(id, [...(fields.get(id) || []), e.id]);
  });
  const byId = new Map(scene.map(e => [e.id, e])), updates = new Map<string, SceneElement>();
  cards.forEach(card => {
    const rows = (fields.get(card.id) || []).map(id => byId.get(id)!);
    const title = scene.find(e => e.type === 'text' && e.containerId === card.id);
    if (!title || rows.length < 2) return;
    const titleY = Number(card.y) + 5;
    const shift = Math.max(0, titleY + Number(title.height) + 12 - Math.min(...rows.map(e => Number(e.y))));
    const width = Math.max(Number(card.width), ...rows.map(e => Number(e.x) - Number(card.x) + Number(e.width) + 14));
    const height = Math.max(Number(card.height), ...rows.map(e => Number(e.y) + shift - Number(card.y) + Number(e.height) + 14));
    const group = `autoflow-field-table-${card.id}`, ids = new Set([card.id, title.id, ...rows.map(e => e.id)]);
    scene.filter(e => ids.has(e.id)).forEach(e => {
      updates.set(e.id, { ...e, groupIds: [...new Set([...(e.groupIds as string[] || []), group])],
        ...(e.id === card.id ? { width, height } : rows.includes(e) ? { y: Number(e.y) + shift }
          : { x: Number(card.x) + (width - Number(title.width)) / 2, y: titleY, textAlign: 'center', verticalAlign: 'top' }) });
    });
  });
  return { elements: updates.size ? scene.map(e => updates.get(e.id) ?? e) : scene, fields };
}
