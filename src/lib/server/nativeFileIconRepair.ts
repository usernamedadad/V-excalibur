import { skeletonSchema, type NativeSkeleton } from '@/lib/excalidraw/native/protocol';
import { createPictorialTextCheck } from './nativePictorialText';

type Element = Record<string, unknown>;
type Kind = 'document' | 'picture' | 'chart';
const kinds = new Map<string, Kind>([['📄', 'document'], ['🖼', 'picture'], ['📊', 'chart']]);

function hash(value: string) {
  let result = 2166136261;
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return (result >>> 0).toString(36);
}

/** Replace only newly authored, standalone file pictographs. Text roles and
 * existing/verbatim characters keep their original meaning and representation. */
export function nativeFileIconPatches(elements: readonly NativeSkeleton[], base: readonly Element[], request: string,
  sceneIds?: ReadonlySet<string>) {
  const issues = new Set(createPictorialTextCheck(base, request)(elements).map(issue => issue.id));
  const scene: readonly Element[] = [...base, ...elements];
  const activeIds = sceneIds || new Set(scene.flatMap(element => typeof element.id === 'string' ? [element.id] : []));
  const occupied = new Set(activeIds);
  const textRoles = new Set<string>();
  for (const element of scene) {
    if (typeof element.id === 'string') occupied.add(element.id);
    if (element.type === 'text' && element.containerId && typeof element.id === 'string') textRoles.add(element.id);
    const bound = element.boundElements as { id?: string; type?: string }[] | undefined;
    bound?.forEach(label => { if (label.type === 'text' && label.id) textRoles.add(label.id); });
    if (Array.isArray(element.children)) element.children.forEach(id => textRoles.add(String(id)));
    if (Array.isArray(element.groupIds)) element.groupIds.forEach(id => occupied.add(String(id)));
    const slots = element.contentSlots as { title?: string; body?: string; footer?: string; artwork?: string[] } | undefined;
    [slots?.title, slots?.body, slots?.footer, ...(slots?.artwork || [])].forEach(id => { if (id) textRoles.add(id); });
  }
  const allocate = (id: string, part: string) => {
    const prefix = `file-${id.slice(0, 65)}-${hash(id)}-${part}`;
    let candidate = prefix, index = 0;
    while (occupied.has(candidate)) candidate = `${prefix}-${++index}`;
    occupied.add(candidate);
    return candidate;
  };
  const patches: NativeSkeleton[] = [];
  let count = activeIds.size;
  for (const element of elements) {
    const kind = kinds.get((element.text || '').trim().replace(/[\uFE0E\uFE0F]/g, ''));
    if (element.type !== 'text' || !issues.has(element.id) || !kind || textRoles.has(element.id)
      || element.angle || element.motion?.length || element.label || element.children?.length) continue;
    const icon = fileIcon(element, kind, allocate);
    if (count + icon.length - 1 > 2000) continue;
    const parsed = icon.map(value => skeletonSchema.safeParse(value));
    if (parsed.some(result => !result.success)) continue;
    patches.push(...parsed.flatMap(result => result.success ? [result.data] : []));
    count += icon.length - 1;
  }
  return patches;
}

function fileIcon(element: NativeSkeleton, kind: Kind, allocate: (id: string, part: string) => string): NativeSkeleton[] {
  const font = element.fontSize || 20;
  const width = Math.max(1, Math.min(element.width ?? font, font));
  const height = Math.max(1, Math.min(element.height ?? font, font));
  const x = element.x + Math.max(0, (element.width ?? width) - width)
    * (element.textAlign === 'center' ? 0.5 : element.textAlign === 'right' ? 1 : 0);
  const y = element.y + Math.max(0, (element.height ?? height) - height)
    * (element.verticalAlign === 'middle' ? 0.5 : element.verticalAlign === 'bottom' ? 1 : 0);
  const originalGroups = element.groupIds || [];
  const groupIds = originalGroups.length < 20 ? [allocate(element.id, 'group'), ...originalGroups] : [...originalGroups];
  const style = {
    strokeColor: element.strokeColor || '#1f2937', backgroundColor: 'transparent',
    strokeWidth: element.strokeWidth ?? 1.5, roughness: element.roughness ?? 1,
    ...(element.opacity !== undefined ? { opacity: element.opacity } : {}),
    ...(element.strokeStyle ? { strokeStyle: element.strokeStyle } : {}),
    ...(element.frameId ? { frameId: element.frameId } : {}), groupIds,
  };
  const parts: NativeSkeleton[] = [];
  const line = (name: string, points: [number, number][]) => parts.push({
    id: allocate(element.id, name), type: 'line', x, y,
    points: points.map(([px, py]) => [px * width, py * height]), ...style,
  });
  if (kind === 'document') {
    line('fold', [[0.65, 0], [0.65, 0.3], [1, 0.3]]);
    line('text-a', [[0.2, 0.52], [0.78, 0.52]]);
    line('text-b', [[0.2, 0.73], [0.65, 0.73]]);
  } else if (kind === 'picture') {
    line('mountains', [[0.08, 0.85], [0.38, 0.45], [0.58, 0.7], [0.75, 0.5], [0.94, 0.85]]);
    parts.push({ id: allocate(element.id, 'sun'), type: 'ellipse', x: x + width * 0.65,
      y: y + height * 0.15, width: width * 0.17, height: height * 0.17, ...style });
  } else {
    line('axes', [[0.15, 0.15], [0.15, 0.85], [0.9, 0.85]]);
    line('bar-a', [[0.32, 0.85], [0.32, 0.58]]);
    line('bar-b', [[0.54, 0.85], [0.54, 0.37]]);
    line('bar-c', [[0.76, 0.85], [0.76, 0.18]]);
  }
  const root: NativeSkeleton = { id: element.id, type: 'rectangle', x, y, width, height, ...style };
  return [root, ...parts];
}
