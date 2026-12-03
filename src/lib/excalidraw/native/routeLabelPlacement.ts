import type { SceneElement } from './design';
import { labelFits } from './arrowLabelRouting';
import { crossesBox, pathPoints, type Obstacle } from './pathGeometry';

export function placeRouteLabel(arrow: SceneElement, measured: SceneElement, obstacles: Obstacle[], scene: SceneElement[],
  options: { beside?: boolean } = {}) {
  const points = pathPoints(arrow); if (!points) return;
  const width = Number(measured.width), height = Number(measured.height);
  const segments = points.slice(1).map((b, i) => ({ a: points[i], b,
    length: Math.hypot(b[0] - points[i][0], b[1] - points[i][1]) })).sort((a, b) => b.length - a.length);
  const candidates = [measured];
  for (const { a, b, length } of segments) {
    const horizontal = Math.abs(a[1] - b[1]) < .01, vertical = Math.abs(a[0] - b[0]) < .01;
    if (!horizontal && !vertical || length < (options.beside?16:(horizontal ? width : height) + 12)) continue;
    for (const fraction of [.5, .33, .67]) {
      const x = a[0] + (b[0] - a[0]) * fraction, y = a[1] + (b[1] - a[1]) * fraction;
      candidates.push(...[-1, 1].map(side => ({ ...measured,
        x: x - width / 2 + (vertical ? side * (width / 2 + 8) : 0),
        y: y - height / 2 + (horizontal ? side * (height / 2 + 8) : 0) })));
    }
  }
  return candidates.find(label => labelFits(label, obstacles) && !scene.some(original => {
    const element=original.id===arrow.id?arrow:original;
    if (element.type !== 'arrow' || element.id === arrow.id && !options.beside) return false;
    const path = pathPoints(element); if (!path) return false;
    return path.slice(1).some((point, i) => crossesBox(path[i], point,
      { x: Number(label.x) - 2, y: Number(label.y) - 2, right: Number(label.x) + width + 2, bottom: Number(label.y) + height + 2 }));
  }));
}
