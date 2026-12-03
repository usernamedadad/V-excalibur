import type { SceneElement } from './design';
import { sceneObstacles } from './pathObstacles';
import { placeRouteLabel } from './routeLabelPlacement';

/** Give ordinary connector captions space beside the route before treating
 * them as obstacles for neighbouring routes. Geometry and relationships stay put. */
export function coordinateArrowLabels(scene: SceneElement[], eligible: ReadonlySet<string>) {
  let working = scene;
  for (const arrow of scene) {
    if (arrow.type !== 'arrow' || !eligible.has(arrow.id)) continue;
    const labels = working.filter(e => e.type === 'text' && e.containerId === arrow.id);
    if (labels.length !== 1) continue;
    const placed = placeRouteLabel(arrow, labels[0], sceneObstacles(working), working, { beside: true });
    if (placed) working = working.map(e => e.id === placed.id ? placed : e);
  }
  return working;
}
