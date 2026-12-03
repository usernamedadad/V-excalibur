import type { SceneElement } from './design';
import type { Obstacle } from './pathGeometry';

export type ArrowLabelLayout = (arrow: SceneElement, label: SceneElement) => SceneElement | undefined;

/** A relocated owned label must fit without covering another node or label. */
export function labelFits(label: SceneElement, obstacles: Obstacle[]): boolean {
  const [x,y,width,height]=['x','y','width','height'].map(field=>Number(label[field]));
  if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)return false;
  return !obstacles.some(box=>box.id!==label.id&&x<box.right+3&&x+width>box.x-3&&y<box.bottom+3&&y+height>box.y-3);
}
