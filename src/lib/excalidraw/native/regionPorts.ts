import { resolveConnection } from './connection';
import { elementBox, regionOwnership, shortOuterNodes } from './regionGeometry';
import { overviewRegions, regionAdjacency, shortRegionNodes } from './regionTopology';
import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import type { ArrowLabelLayout } from './arrowLabelRouting';
import {sceneObstacles,unrelatedObstacles} from './pathObstacles';
import {pathHits,pathPoints} from './pathGeometry';

/** Preserve intentional facing ports after SDK measurement, for both local
 * neighbours and short layer connections. Authored corridors remain separate. */
export function restoreRegionPorts(scene: SceneElement[], changes: NativeSkeleton[], layoutLabel?: ArrowLabelLayout) {
  const regions = overviewRegions(changes), indices = new Map(regions.map((region, index) => [region.id, index]));
  const owner = regionOwnership(changes, regions);
  const measured = new Map(scene.map(e => [e.id, e]));
  const measuredRegions = regions.map(region => elementBox(measured.get(region.id)) || region);
  const replacements = new Map<string, SceneElement>(), locked = new Set<string>();
  for (const change of changes) {
    const connection = change.connection;
    if (!connection || connection.channels?.length) continue;
    const a = indices.get(connection.start.id), b = indices.get(connection.end.id);
    const boundary = a !== undefined && b !== undefined && regionAdjacency(regions[a], regions[b], regions);
    const local = regions.length && owner(connection.start.id) !== undefined && owner(connection.start.id) === owner(connection.end.id);
    const from = owner(connection.start.id), to = owner(connection.end.id);
    const adjacent = from !== undefined && to !== undefined
      && shortRegionNodes(elementBox(measured.get(connection.start.id)), elementBox(measured.get(connection.end.id)), regions[from], regions[to], regions);
    const outer = (from === undefined || to === undefined)
      && shortOuterNodes(elementBox(measured.get(connection.start.id)), elementBox(measured.get(connection.end.id)), measuredRegions);
    if (!boundary && !local && !adjacent && !outer) continue;
    if (boundary && (connection.start.side !== boundary.start || connection.end.side !== boundary.end)) continue;
    const arrow = scene.find(element => element.id === change.id);
    if (!arrow) continue;
    const path = resolveConnection(change.id, connection, scene);
    const points = path.points as number[][];
    if (!boundary && (points.length !== 2 || points[1][0] !== 0 && points[1][1] !== 0)) continue;
    const updated = { ...arrow, x: path.x, y: path.y, points,
      width: Math.max(...points.map(p => p[0])) - Math.min(...points.map(p => p[0])),
      height: Math.max(...points.map(p => p[1])) - Math.min(...points.map(p => p[1])),
      // SDK gap=0 binds to the internal focus point on a native move, rather
      // than intersecting the outline. Keep a positive native binding gap.
      startBinding: { ...(arrow.startBinding as object), elementId: connection.start.id, focus: 0, gap: 1 },
      endBinding: { ...(arrow.endBinding as object), elementId: connection.end.id, focus: 0, gap: 1 } };
    // A short or aligned path is not necessarily clear. Leave an obstructed
    // node connection eligible for the final router instead of locking it.
    const absolute=pathPoints(updated);
    if(!boundary&&absolute&&unrelatedObstacles(updated,sceneObstacles(scene)).some(box=>pathHits(absolute,box)))continue;
    replacements.set(change.id, updated); locked.add(change.id);
    const label = scene.find(element => element.containerId === change.id && element.type === 'text');
    if (label && layoutLabel) { const next = layoutLabel(updated, label); if (next) replacements.set(next.id, next); }
  }
  return { elements: scene.map(element => replacements.get(element.id) || element), locked };
}
