import type { SceneElement } from './design';
import type { NativeRecord, NativeSkeleton } from './protocol';
import { elementBox, regionOwnership } from './regionGeometry';
import { overviewRegions, regionAdjacency, shortRegionNodes } from './regionTopology';
import { requestedConnection } from './requestedConnections';
import { regionFunctionalEndpoint } from './regionFunctionalEndpoint';
export { stackedRegions } from './regionGeometry';

export interface RegionRelationIssue { id: string; from: string; to: string; fromRegion: string; toRegion: string; reason: string }
const formal = /流程图|flowchart|审批流程|报销流程|workflow|数据流|data\s*flow|时序|sequence\s*diagram|实体关系|\bER\s*(?:图|diagram)|entity\s*relationship|类图|class\s*diagram|泳道|swimlane|甘特|gantt|时间轴|timeline|状态图|state\s*diagram|网络拓扑|完整.{0,8}(?:调用|依赖|关系)|所有.{0,8}(?:关系|调用|依赖)|全部.{0,8}(?:关系|调用|依赖)|保持节点与关系|all\s+(?:connections|dependencies|relations)|preserve.{0,20}(?:connections|relationships)/i;
export const preservesExactRelations = (prompt: string) => formal.test(prompt)
  || /完整(?:显示|展示|绘制|保留|列出).{0,30}(?:调用|依赖|关系)/.test(prompt);
/** Overviews select a short visual backbone. Formal or explicitly complete
 * relationship views opt out; a generic mention of connecting does not. */
export function inspectRegionRelations(elements: SceneElement[], prompt: string): RegionRelationIssue[] {
  if (preservesExactRelations(prompt)) return [];
  const regions = overviewRegions(elements);
  if (!regions.length) return [];
  const regionById = new Map(regions.map((region, index) => [region.id, index]));
  const byId = new Map(elements.map(element => [element.id, element]));
  const owner = regionOwnership(elements, regions);
  const issues = elements.flatMap(element => {
    if (element.type !== 'arrow') return [];
    if (requestedConnection(element, prompt, byId)) return [];
    const connection = element.connection as { start?: { id: string }; end?: { id: string }; evidence?: string } | undefined;
    const from = connection?.start?.id || (element.start as { id?: string })?.id;
    const to = connection?.end?.id || (element.end as { id?: string })?.id;
    if (!from || !to) return [];
    const a = owner(from), b = owner(to);
    if (a === undefined || b === undefined || a === b) return [];
    const neighbours = regionAdjacency(regions[a], regions[b], regions);
    const adjacentPanels = regionById.has(from) && regionById.has(to) && neighbours;
    if (adjacentPanels) return [];
    if (shortRegionNodes(elementBox(byId.get(from)), elementBox(byId.get(to)), regions[a], regions[b], regions)) return [];
    return [{ id: element.id, from, to, fromRegion: regions[a].id, toRegion: regions[b].id,
      reason: !neighbours ? 'skips a region or has no facing neighbour' : 'individual cross-region dependency without a user requirement' }];
  });
  const mixed = new Set(issues.filter(issue => regionAdjacency(regions[regionById.get(issue.fromRegion)!], regions[regionById.get(issue.toRegion)!], regions))
    .map(issue => [issue.fromRegion, issue.toRegion].sort().join('\u0000')));
  const affected = new Set(issues.map(issue => issue.id));
  // If one fan cannot be expressed cleanly, summarize the WHOLE layer pair.
  // Keeping two clean node links plus a third summary would double the ports
  // and could misleadingly imply that only those two nodes receive the call.
  for (const element of elements) {
    if (element.type !== 'arrow' || affected.has(element.id) || requestedConnection(element, prompt, byId)) continue;
    const connection = element.connection as { start: { id: string }; end: { id: string } } | undefined;
    const from = connection?.start.id || (element.start as { id?: string })?.id, to = connection?.end.id || (element.end as { id?: string })?.id;
    if (!from || !to || regionById.has(from) && regionById.has(to)) continue;
    const a = owner(from), b = owner(to);
    if (a === undefined || b === undefined || !mixed.has([regions[a].id, regions[b].id].sort().join('\u0000'))) continue;
    issues.push({ id: element.id, from, to, fromRegion: regions[a].id, toRegion: regions[b].id, reason: 'summarize a mixed layer-pair fan consistently' });
  }
  return issues;
}

/** Change overview presentation without redrawing its subjects. */
export function projectRegionRelations(elements: NativeSkeleton[], prompt: string) {
  const issues = inspectRegionRelations(elements, prompt).sort((a, b) => a.id.localeCompare(b.id));
  if (!issues.length) return undefined;
  const regions = overviewRegions(elements), byId = new Map(elements.map(element => [element.id, element]));
  const affected = new Set(issues.map(issue => issue.id));
  const pairs = new Map<string, { first: NativeSkeleton; a: string; b: string; forward: boolean; backward: boolean }>();
  const existing = new Map<string, NativeSkeleton>();
  const between = new Set(affected);
  for (const element of elements) {
    if (!element.connection) continue;
    const a = regions.findIndex(region => region.id === element.connection!.start.id), b = regions.findIndex(region => region.id === element.connection!.end.id);
    if (a < 0 || b < 0 || a === b) continue;
    between.add(element.id);
    if (regionAdjacency(regions[a], regions[b], regions)) existing.set(`${regions[Math.min(a, b)].id}:${regions[Math.max(a, b)].id}`, element);
  }
  let omitted = 0;
  for (const issue of issues) {
    const a = regions.findIndex(region => region.id === issue.fromRegion), b = regions.findIndex(region => region.id === issue.toRegion);
    if (!regionAdjacency(regions[a], regions[b], regions)) { omitted++; continue; }
    const start = regions[Math.min(a, b)].id, end = regions[Math.max(a, b)].id, key = `${start}:${end}`;
    // Excalidraw frames are not bindable arrow outlines. Prefer omitting an
    // optional detail to emitting an invalid frame-bound connector.
    if (byId.get(start)?.type === 'frame' || byId.get(end)?.type === 'frame') { omitted++; continue; }
    const source = byId.get(issue.id)!;
    const old = existing.get(key);
    const oldForward = old?.connection?.start.id === start;
    const pair = pairs.get(key) || { first: old || source, a: start, b: end,
      forward: !!old && (oldForward ? old.endArrowhead !== null : !!old.startArrowhead),
      backward: !!old && (oldForward ? !!old.startArrowhead : old.endArrowhead !== null) };
    if (source.endArrowhead !== null) { if (a < b) pair.forward = true; else pair.backward = true; }
    if (source.startArrowhead) { if (a < b) pair.backward = true; else pair.forward = true; }
    pairs.set(key, pair);
  }
  const updates: NativeSkeleton[] = [];
  for (const pair of pairs.values()) {
    const sides = regionAdjacency(regions.find(region => region.id === pair.a)!, regions.find(region => region.id === pair.b)!, regions)!;
    const members=issues.filter(issue=>[issue.fromRegion,issue.toRegion].sort().join(':')===[pair.a,pair.b].sort().join(':'));
    const from=members.map(issue=>issue.fromRegion===pair.a?issue.from:issue.to);
    const to=members.map(issue=>issue.toRegion===pair.b?issue.to:issue.from);
    const start=regionFunctionalEndpoint(from,regions.find(region=>region.id===pair.a)!,sides.start,elements);
    const end=start===pair.a?regionFunctionalEndpoint(to,regions.find(region=>region.id===pair.b)!,sides.end,elements):pair.b;
    updates.push({ id: pair.first.id, type: 'arrow', x: 0, y: 0, label: pair.first.label,
      connection: { start: { id: start, side: sides.start }, end: { id: end, side: sides.end } },
      startArrowhead: pair.backward ? 'arrow' : null, endArrowhead: pair.forward ? 'arrow' : null,
      strokeColor: pair.first.strokeColor, strokeWidth: pair.first.strokeWidth, strokeStyle: 'solid' });
  }
  for (const element of elements) {
    if (!element.children?.some(id => between.has(id))) continue;
    updates.push({ ...element, children: element.children.filter(id => !between.has(id)) });
  }
  const patches: NativeRecord[] = [];
  for (let index = 0; index < issues.length; index += 150) patches.push({ type: 'remove', ids: issues.slice(index, index + 150).map(issue => issue.id) });
  for (let index = 0; index < updates.length; index += 150) patches.push({ type: 'upsert', elements: updates.slice(index, index + 150) });
  const projected = new Map(elements.filter(element => !affected.has(element.id)).map(element => [element.id, element]));
  updates.forEach(element => projected.set(element.id, element));
  return { elements: [...projected.values()], patches, summary: { aggregated: issues.length - omitted, omitted } };
}
