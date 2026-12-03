import { CORNER_KEY, GROUP_PREFIX, styleMetadata, type StyleElement } from './metadata';
import { builtinDefinition } from '../library/builtinSelection';
import { transparent } from './profiles';
const shapes = new Set(['rectangle', 'diamond', 'ellipse']);
const templateShapes = new Set([...shapes, 'line', 'arrow']);

/** Templates keep their layout and palette, but can follow the canvas's drawing style. */
export function isStyleableLibraryTemplatePart(element: StyleElement): boolean {
  const data = element.customData?.autoFlowLibrary;
  if (typeof data?.libraryItemId !== 'string' || !data.instanceId || element.id === data.instanceId
    || element.customData?.documentCanvas?.version === 1 || !templateShapes.has(element.type)
    || transparent(element.strokeColor) && transparent(element.backgroundColor)) return false;
  const definition = builtinDefinition(data.libraryItemId);
  return definition?.template === true && !definition.preserveWordmark;
}

/** Protect both library instances and grouped, model-drawn illustrations. */
export function protectedStyleIds(elements: readonly StyleElement[]) {
  const groups = new Map<string, StyleElement[]>(), ids = new Set<string>();
  elements.forEach(e => {
    if (e.customData?.documentCanvas?.version === 1) ids.add(e.id);
    if (['image', 'freedraw', 'frame', 'embeddable', 'iframe'].includes(e.type)) ids.add(e.id);
    (e.groupIds || []).filter((g: string) => !g.startsWith(GROUP_PREFIX)).forEach((g: string) => {
      groups.set(g, [...(groups.get(g) || []), e]);
    });
    if (e.customData?.autoFlowLibrary?.instanceId || /__part_\d+$/.test(e.id)) ids.add(e.id);
  });
  groups.forEach((members, group) => {
    const library = group.endsWith('__instance');
    const illustration = members.filter(e => shapes.has(e.type) || e.type === 'line').length >= 3
      && !members.some(e => styleMetadata(e) || e.customData?.[CORNER_KEY]?.version === 1 || e.type === 'arrow'
        || e.boundElements?.some((b: { type: string }) => b.type === 'arrow'));
    if (library || illustration) members.forEach(e => ids.add(e.id));
    protectCardArtwork(members, ids);
  });
  return ids;
}

/** A node and its illustration may share one group. Protect the compact
 * illustration without protecting the connected node or its labels. */
function protectCardArtwork(members: StyleElement[], ids: Set<string>) {
  const live = members.filter(e => !e.isDeleted);
  if (!live.some(e => e.type === 'text')) return;
  const shells = live.filter(e => shapes.has(e.type) && e.boundElements?.some((b: { type: string }) => b.type === 'arrow'));
  shells.forEach(shell => protectShellArtwork(shell, live, ids));
}

function protectShellArtwork(shell: StyleElement, members: StyleElement[], ids: Set<string>) {
  const parts = members.filter(e => e.id !== shell.id && (shapes.has(e.type) || e.type === 'line')
    && !e.boundElements?.length && e.x >= shell.x && e.y >= shell.y
    && e.x + e.width <= shell.x + shell.width && e.y + e.height <= shell.y + shell.height
    && !members.some(label => label.type === 'text' && label.x >= e.x && label.y >= e.y
      && label.x + label.width <= e.x + e.width && label.y + label.height <= e.y + e.height));
  if (parts.length < 2) return;
  const left = Math.min(...parts.map(e => e.x)), top = Math.min(...parts.map(e => e.y));
  const width = Math.max(...parts.map(e => e.x + e.width)) - left;
  const height = Math.max(...parts.map(e => e.y + e.height)) - top;
  if (width > shell.width * .45 || height > shell.height * .8) return;
  parts.forEach(e => ids.add(e.id));
}
