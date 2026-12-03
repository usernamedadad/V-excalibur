import type { NativeSkeleton } from './protocol';
import {NativeSceneFailure} from './failure';

/** A narrowly bounded source check, not inferred relationships or an auto-layout.
 * Only applies to new graphs already using declared connections. Illustrations
 * without that graph contract retain their complete coordinate freedom. */
export function assertNativeGraphGeometry(elements: readonly NativeSkeleton[]) {
  if (!elements.some(element => element.connection)) return;
  const subjects = elements.filter(element => !['arrow', 'line'].includes(element.type)
    && element.opacity !== 0);
  if (!subjects.length) return;
  const left = Math.min(...subjects.map(element => element.x));
  const top = Math.min(...subjects.map(element => element.y));
  const right = Math.max(...subjects.map(element => element.x + (element.width || 0)));
  const bottom = Math.max(...subjects.map(element => element.y + (element.height || 0)));
  const outside = ([x, y]: number[]) => x < left - 64 || y < top - 64 || x > right + 64 || y > bottom + 64;
  const shapes = subjects.filter(element => ['rectangle', 'ellipse', 'diamond'].includes(element.type)
    && Number(element.width) > 0 && Number(element.height) > 0);
  const leaves = shapes.filter(shape => !shapes.some(child => child.id !== shape.id
    && child.x >= shape.x && child.y >= shape.y
    && child.x + child.width! <= shape.x + shape.width! && child.y + child.height! <= shape.y + shape.height!));
  const inside = ([x, y]: number[], shape: NativeSkeleton) => {
    const dx = Math.abs((x - shape.x - shape.width! / 2) / (shape.width! / 2));
    const dy = Math.abs((y - shape.y - shape.height! / 2) / (shape.height! / 2));
    if (shape.angle) return false;
    return shape.type === 'diamond' ? dx + dy < .9
      : shape.type === 'ellipse' ? dx * dx + dy * dy < .81 : Math.max(dx, dy) < .9;
  };
  for (const element of elements) {
    if (element.type !== 'arrow' || element.connection || element.start || element.end
      || !element.points || element.groupIds?.length || element.angle || element.opacity === 0) continue;
    const endpoints = [element.points[0], element.points.at(-1)!]
      .map(([x, y]) => [element.x + x, element.y + y]);
    if (endpoints.some(outside)) {
      const reason=`连线 ${element.id} 的端点远离全部主体。请检查 x/y 与相对 points 是否混淆；关系线须改用 connection 声明真实节点、边和必要的外侧通道，不能删除关系。`;
      throw new NativeSceneFailure(reason,{stage:'format',code:'unbound-connector-outside',elementId:element.id,reason});
    }
    if (leaves.some(shape => inside(endpoints[0], shape) !== inside(endpoints[1], shape))) {
      const reason=`连线 ${element.id} 穿入节点内部却没有声明端点。请保留关系并改用 connection 的节点 ID 和边；不要把箭头画进文字或节点中心。`;
      throw new NativeSceneFailure(reason,{stage:'format',code:'unbound-connector-inside',elementId:element.id,reason});
    }
  }
}
