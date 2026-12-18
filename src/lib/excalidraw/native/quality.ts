import { libraryInstanceId } from '../library/catalog';
import type { SceneElement } from './design';
import { connectorConflict } from './connectorConflicts';
import { inspectNativeReadability } from './inspection';
import { endpointIds, sceneObstacles } from './pathObstacles';
import { pathPoints } from './pathGeometry';

export function sceneQuality(scene: SceneElement[]) {
  const visible = scene.filter(e => !e.isDeleted);
  const ids = new Set(visible.map(e => e.id));
  const arrows = visible.filter(e => e.type === 'arrow' && !libraryInstanceId(e) && e.opacity !== 0);
  const routes = arrows.flatMap(e => {
    const path = pathPoints(e);
    return path ? [{ id: e.id, path }] : [];
  });
  const conflicts = routes.flatMap(({ id, path }, i) => routes.slice(0, i).flatMap(other =>
    connectorConflict(path, other.path) > 0 ? [[id, other.id]] : []));
  const dangling = visible.flatMap(e => [...endpointIds(e), e.containerId, e.frameId,
    ...(Array.isArray(e.boundElements) ? e.boundElements.map(item => item.id) : [])]
    .flatMap(id => typeof id === 'string' && !ids.has(id) ? [[e.id, id]] : []));
  const nodes = sceneObstacles(visible).filter(e => e.kind === 'node');
  const arrowIds = new Set(arrows.map(e => e.id));
  // A label may hide the arrowhead or cross a border without hitting node text.
  const captionOverlaps = visible.flatMap(e => {
    if (e.type !== 'text' || e.opacity === 0) return [];
    const owner = (e.customData as {autoFlowConnectorCaption?:{arrowId:string}})?.autoFlowConnectorCaption?.arrowId;
    if (!arrowIds.has(String(e.containerId ?? owner))) return [];
    return nodes.filter(n => Number(e.x)+3 < n.right && Number(e.y)+3 < n.bottom &&
      Number(e.x)+Number(e.width)-3 > n.x && Number(e.y)+Number(e.height)-3 > n.y).map(n => [e.id,n.id]);
  });
  const issues = inspectNativeReadability(visible);
  const count = (kind: string) => issues.filter(issue => issue.kind === kind).length;
  return {
    metrics: {
      elements: visible.length, libraryInstances: new Set(visible.map(libraryInstanceId).filter(Boolean)).size,
      arrows: arrows.length, measured: routes.length, bound: arrows.filter(e => endpointIds(e).every(Boolean)).length,
      textOverlap: count('text-overlap'), lineText: count('line-over-text'), lineNode: count('line-over-node'),
      captionNode: captionOverlaps.length, conflictPairs: conflicts.length, dangling: dangling.length,
    },
    conflicts, captionOverlaps, dangling, issues,
  };
}
