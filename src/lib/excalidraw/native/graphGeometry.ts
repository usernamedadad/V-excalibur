import type { NativeSkeleton } from './protocol';
import {NativeSceneFailure} from './failure';

function iconContact(assets: NativeSkeleton[], endpoint: number[], neighbor?: number[]) {
  if (!neighbor) return;
  const [x, y] = endpoint, [nextX, nextY] = neighbor;
  const matches = assets.filter(icon => {
    const left = icon.x, top = icon.y, right = left + icon.width!, bottom = top + icon.height!;
    // Accept coordinate rounding, not proximity to a nearby subject. The
    // adjoining segment must also point out of the icon, not through it.
    const epsilon = Math.min(2, icon.width! / 10, icon.height! / 10);
    return (y >= top && y <= bottom && (
      (Math.abs(x - left) <= epsilon && nextX < x) || (Math.abs(x - right) <= epsilon && nextX > x)
    )) || (x >= left && x <= right && (
      (Math.abs(y - top) <= epsilon && nextY < y) || (Math.abs(y - bottom) <= epsilon && nextY > y)
    ));
  });
  return matches.length === 1 ? matches[0] : undefined;
}

function regionHoldsIcon(region: NativeSkeleton, icon?: NativeSkeleton) {
  return !!icon && region.type === 'rectangle' && !region.angle
    && icon.x >= region.x && icon.y >= region.y
    && icon.x + icon.width! <= region.x + region.width! && icon.y + icon.height! <= region.y + region.height!
    && icon.width! < region.width! && icon.height! < region.height!;
}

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
  // Library items are source-level subjects, not rectangles until the browser
  // expands them. A region with icons but no child rectangles looks like a
  // leaf above. An explicit arrow can nevertheless land correctly on an icon
  // inside that region. Recognize its visible edge, never invent a binding.
  const artwork = subjects.filter(s => s.type === 'library' && !s.angle && s.width! > 0 && s.height! > 0);
  const inside = ([x, y]: number[], shape: NativeSkeleton) => {
    const dx = Math.abs((x - shape.x - shape.width! / 2) / (shape.width! / 2));
    const dy = Math.abs((y - shape.y - shape.height! / 2) / (shape.height! / 2));
    if (shape.angle) return false;
    return shape.type === 'diamond' ? dx + dy < .9
      : shape.type === 'ellipse' ? dx * dx + dy * dy < .81 : Math.max(dx, dy) < .9;
  };
  // The model gets one correction turn. Report several independent bad edges
  // together rather than asking it to fix just the first and rejecting the next.
  const conflicts: {id:string; code:'unbound-connector-inside'|'unbound-connector-outside'; reason:string}[] = [];
  for (const element of elements) {
    if (conflicts.length === 8) break;
    if (element.type !== 'arrow' || element.connection || element.start || element.end
      || !element.points || element.groupIds?.length || element.angle || element.opacity === 0) continue;
    const endpoints = [element.points[0], element.points.at(-1)!]
      .map(([x, y]) => [element.x + x, element.y + y]);
    if (endpoints.some(outside)) {
      const reason=`连线 ${element.id} 的端点远离全部主体。请检查 x/y 与相对 points 是否混淆；关系线须改用 connection 声明真实节点、边和必要的外侧通道，不能删除关系。`;
      conflicts.push({id:element.id,code:'unbound-connector-outside',reason});
      continue;
    }
    const path = element.points.map(([x,y]) => [element.x+x,element.y+y]);
    const neighbor = (i: number) => (i === 0 ? path : [...path].reverse())
      .find(([x,y]) => Math.hypot(x-endpoints[i][0],y-endpoints[i][1]) > .01);
    const contacts = endpoints.map((point, i) => iconContact(artwork, point, neighbor(i)));
    if (leaves.some(shape => {
      const first=inside(endpoints[0],shape), last=inside(endpoints[1],shape);
      if(first===last) return false;
      const i=first?0:1;
      return !regionHoldsIcon(shape,contacts[i]);
    })) {
      const reason=`连线 ${element.id} 穿入节点内部却没有声明端点。请保留关系并改用 connection 的节点 ID 和边；不要把箭头画进文字或节点中心。`;
      conflicts.push({id:element.id,code:'unbound-connector-inside',reason});
    }
  }
  if (conflicts.length) {
    const first = conflicts[0], reason = conflicts.map(issue => issue.reason).join('\n');
    throw new NativeSceneFailure(reason,{stage:'format',code:first.code,elementId:first.id,reason});
  }
}
