import type { SceneElement } from './design';
import { libraryInstanceId } from '../library/catalog';
import type { Box, Obstacle } from './pathGeometry';

const encloses = (a: Box, b: Box) => a.x <= b.x && a.y <= b.y && a.right >= b.right && a.bottom >= b.bottom;

export function sceneObstacles(scene: readonly SceneElement[]): Obstacle[] {
  const connectedIds = new Set(scene.filter(element => element.type === 'arrow').flatMap(endpointIds).filter(Boolean));
  const measured = scene.filter(element => !element.isDeleted && (element.opacity !== 0
    || connectedIds.has(element.id)&&['rectangle','ellipse','diamond'].includes(element.type))).flatMap(element => {
    if (!['text', 'rectangle', 'ellipse', 'diamond', 'image'].includes(element.type)) return [];
    const instance = libraryInstanceId(element);
    if (instance && instance !== element.id) return []; // One complete compound icon, not every internal stroke/word.
    if (element.type === 'text' && !String(element.text ?? '').trim()) return [];
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(field => Number(element[field]));
    if (![x, y, width, height].every(Number.isFinite) || width <= 4 || height <= 4) return [];
    const halfX = (Math.abs(width * Math.cos(Number(element.angle || 0))) + Math.abs(height * Math.sin(Number(element.angle || 0)))) / 2;
    const halfY = (Math.abs(width * Math.sin(Number(element.angle || 0))) + Math.abs(height * Math.cos(Number(element.angle || 0)))) / 2;
    return [{ id: element.id, element, kind: element.type === 'text' ? 'text' as const : 'node' as const,
      x: x + width / 2 - halfX, y: y + height / 2 - halfY, right: x + width / 2 + halfX, bottom: y + height / 2 + halfY }];
  });
  return measured.filter(obstacle => {
    if (obstacle.element.type !== 'rectangle' || libraryInstanceId(obstacle.element)) return true;
    const labels = obstacle.element.boundElements as { id?: string; type: string }[] | undefined;
    // A plain rectangle enclosing other nodes is a region, not a solid obstacle.
    const children = measured.filter(child => child.id !== obstacle.id && child.element.containerId !== obstacle.id && encloses(obstacle, child)
      && (child.right - child.x) * (child.bottom - child.y) < (obstacle.right - obstacle.x) * (obstacle.bottom - obstacle.y) * .9);
    const heading = labels?.some(label => measured.some(item => item.id === label.id && item.element.verticalAlign === 'top'));
    // A titled layer containing independently connected subjects is still a
    // region. Its heading remains an obstacle; its background is not a wall.
    const endpoints = children.filter(child => child.kind === 'node' && connectedIds.has(child.id)).length;
    if (heading && (endpoints >= 2 || (endpoints === 1 && !connectedIds.has(obstacle.id)))) return false;
    // A connected illustrated subject remains solid even if its own artwork
    // contains small shapes. Multiple independently connected children still
    // establish a region containing a real local graph.
    if (connectedIds.has(obstacle.id) && endpoints < 2) return true;
    if (labels?.some(label => label.type === 'text')) return true;
    return !children.some(child => child.kind === 'node') && children.filter(child => child.kind === 'text').length < 2;
  });
}

export function endpointIds(arrow: SceneElement) {
  const binding = (side: string) => (arrow[`${side}Binding`] as { elementId?: string } | null)?.elementId;
  return [binding('start'), binding('end')];
}

export function unrelatedObstacles(arrow: SceneElement, obstacles: Obstacle[]) {
  const endpoints = new Set(endpointIds(arrow));
  return obstacles.filter(obstacle => !endpoints.has(obstacle.id) && obstacle.id !== arrow.id
    && obstacle.element.containerId !== arrow.id && !endpoints.has(String(obstacle.element.containerId)));
}
