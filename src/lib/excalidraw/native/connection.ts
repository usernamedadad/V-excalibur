import { z } from 'zod';
import {libraryInstanceId} from '../library/catalog';
import type { SceneElement } from './design';
import { endpointSafePath } from './connectionPath';
import { hasConnectionOutline, isClosedOutline, closedOutlinePort } from './connectionOutline';
import {crossesObstacle} from './pathGeometry';
import {NativeSceneFailure} from './failure';

const id = z.string().min(1).max(120);
const port = z.object({ id, side: z.enum(['left', 'right', 'top', 'bottom','auto']).optional() }).strict();
export const connectionSchema = z.object({
  start: port, end: port,
  evidence: z.string().min(1).max(800).optional(),
  channels: z.array(z.object({
    axis: z.enum(['x', 'y']), side: z.enum(['min', 'max']),
    of: z.union([z.literal('scene'), z.array(id).min(1).max(20)]),
    gap: z.number().finite().min(12).max(200),
  }).strict()).max(4).optional(),
}).strict();
export type Connection = z.infer<typeof connectionSchema>;
type Point = [number, number];
type Side='left'|'right'|'top'|'bottom';
type FixedConnection=Omit<Connection,'start'|'end'>&{start:{id:string;side:Side};end:{id:string;side:Side}};
const normals: Record<Side, Point> = {
  left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1],
};
const bindable = new Set(['rectangle', 'ellipse', 'diamond', 'text']);

export function connectionSide(port:Connection['start'],from:SceneElement,to:SceneElement):Side{
  if(port.side&&port.side!=='auto')return port.side;
  const a=bounds(from),b=bounds(to),dx=(b.x+b.right-a.x-a.right)/2,dy=(b.y+b.bottom-a.y-a.bottom)/2;
  return Math.abs(dx)/(a.width+b.width)>=Math.abs(dy)/(a.height+b.height)
    ?dx>=0?'right':'left':dy>=0?'bottom':'top';
}

export function connectionReferences(connection?: Connection): string[] {
  return connection ? [connection.start.id, connection.end.id,
    ...(connection.channels || []).flatMap(channel => channel.of === 'scene' ? [] : channel.of)] : [];
}

function bounds(element: SceneElement) {
  if (isClosedOutline(element)) {
    const points = element.points as Point[];
    const x = Number(element.x) + Math.min(...points.map(point => point[0]));
    const y = Number(element.y) + Math.min(...points.map(point => point[1]));
    const right = Number(element.x) + Math.max(...points.map(point => point[0]));
    const bottom = Number(element.y) + Math.max(...points.map(point => point[1]));
    return { x, y, right, bottom, width: right - x, height: bottom - y };
  }
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(key => Number(element[key]));
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || element.angle) {
    throw new Error(`连线引用 ${element.id} 缺少可用的非旋转尺寸`);
  }
  return { x, y, right: x + width, bottom: y + height, width, height };
}

function anchor(id: string, side: Side, elements: Map<string, SceneElement>): Point {
  const element = elements.get(id);
  if (!element || !hasConnectionOutline(element)) throw new Error(`连线端点 ${id} 不可绑定`);
  if (isClosedOutline(element)) return closedOutlinePort(element, side);
  const b = bounds(element);
  if (side === 'left') return [b.x, b.y + b.height / 2];
  if (side === 'right') return [b.right, b.y + b.height / 2];
  return side === 'top' ? [b.x + b.width / 2, b.y] : [b.x + b.width / 2, b.bottom];
}

// Scope bounds may contain rotated artwork. That does not make the artwork a
// bindable endpoint; endpoint geometry retains the strict bounds contract.
function scopeBounds(element:SceneElement){
  const b=bounds({...element,angle:0}),angle=Number(element.angle)||0;
  if(!angle)return b;
  const width=Math.abs(Math.cos(angle))*b.width+Math.abs(Math.sin(angle))*b.height;
  const height=Math.abs(Math.sin(angle))*b.width+Math.abs(Math.cos(angle))*b.height;
  const x=b.x+(b.width-width)/2,y=b.y+(b.height-height)/2;
  return {x,y,right:x+width,bottom:y+height,width,height};
}

function channelPosition(channel: NonNullable<Connection['channels']>[number], elements: Map<string, SceneElement>) {
  const refs = channel.of === 'scene' ? [...elements.values()].filter(element =>
    bindable.has(element.type) && !element.isDeleted && element.opacity !== 0
      && elements.get(String(element.containerId))?.type !== 'arrow'
      && !(libraryInstanceId(element)&&libraryInstanceId(element)!==element.id&&elements.has(libraryInstanceId(element)!))) : channel.of.map(id => elements.get(id));
  if (!refs.length || refs.some(element => !element)) throw new Error('连线通道缺少有效引用');
  const minimum = channel.side === 'min';
  const key = channel.axis === 'x' ? (minimum ? 'x' : 'right') : (minimum ? 'y' : 'bottom');
  const edges = refs.map(element => (channel.of==='scene'?scopeBounds(element!):bounds(element!))[key]);
  return (minimum ? Math.min(...edges) : Math.max(...edges)) + (minimum ? -channel.gap : channel.gap);
}

function simplify(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const b = result.at(-1), a = result.at(-2);
    if (b && Math.hypot(point[0] - b[0], point[1] - b[1]) < 1e-8) continue;
    if (a && b && Math.abs((b[0] - a[0]) * (point[1] - b[1]) - (b[1] - a[1]) * (point[0] - b[0])) < 1e-8
      && (b[0] - a[0]) * (point[0] - b[0]) + (b[1] - a[1]) * (point[1] - b[1]) >= 0) result.pop();
    result.push(point);
  }
  return result;
}

/** Compile declared intent after measurement; no obstacle search or node movement. */
function resolveFixedConnection(id: string, connection: FixedConnection, measured: SceneElement[]) {
  const elements = new Map(measured.map(element => [element.id, element]));
  const start = anchor(connection.start.id, connection.start.side, elements);
  const end = anchor(connection.end.id, connection.end.side, elements);
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  if (!connection.channels?.length && opposite[connection.start.side] === connection.end.side) {
    const a = bounds(elements.get(connection.start.id)!), b = bounds(elements.get(connection.end.id)!);
    const vertical = ['top', 'bottom'].includes(connection.start.side);
    const low = Math.max(vertical ? a.x : a.y, vertical ? b.x : b.y) + 8;
    const high = Math.min(vertical ? a.right : a.bottom, vertical ? b.right : b.bottom) - 8;
    if (low <= high) {
      const axis = vertical ? 0 : 1;
      const movable = (id: string) => ['rectangle', 'text'].includes(elements.get(id)!.type);
      const moveStart = movable(connection.start.id), moveEnd = movable(connection.end.id);
      const preferred = moveStart && moveEnd ? ((vertical ? a.width : a.height) <= (vertical ? b.width : b.height) ? start : end)
        : moveStart ? end : start;
      if ((moveStart || moveEnd) && preferred[axis] >= low && preferred[axis] <= high)
        start[axis] = end[axis] = preferred[axis];
      else if (moveStart && moveEnd) {
        // Staggered rectangles can share a clear contact coordinate even when
        // neither centre is in the overlap. Only slide along truly facing edges.
        const gap = { right: b.x - a.right, left: a.x - b.right, top: a.y - b.bottom, bottom: b.y - a.bottom }[connection.start.side];
        if (gap > 0) start[axis] = end[axis] = (low + high) / 2;
      }
    }
  }
  // Measured text can narrow a positive gap below the usual 12px stub. Keep
  // facing stubs inside that gap instead of entering the other endpoint.
  const first = bounds(elements.get(connection.start.id)!), last = bounds(elements.get(connection.end.id)!);
  const gap = { right: last.x - first.right, left: first.x - last.right,
    bottom: last.y - first.bottom, top: first.y - last.bottom }[connection.start.side];
  const outsetSize = !connection.channels?.length && opposite[connection.start.side] === connection.end.side && gap > 0
    ? Math.min(12, gap / 3) : 12;
  const contains=(a:ReturnType<typeof bounds>,b:ReturnType<typeof bounds>)=>a.x<=b.x&&a.y<=b.y
    &&a.right>=b.right&&a.bottom>=b.bottom&&(a.width>b.width||a.height>b.height);
  const outset = (p: Point, port: FixedConnection['start']): Point => {
    const target = elements.get(port.id)!;
    const own=bounds(target),other=port.id===connection.start.id?last:first;
    // A boundary connected to one of its contents is entered from the inside.
    // Treating that enclosing area as an opaque node makes every route fail.
    if(!connection.channels?.length&&contains(own,other))
      return [p[0]-normals[port.side][0]*outsetSize,p[1]-normals[port.side][1]*outsetSize];
    if (isClosedOutline(target)) {
      const box = bounds(target);
      if (port.side === 'left' || port.side === 'right') return [port.side === 'left' ? box.x - outsetSize : box.right + outsetSize, p[1]];
      return [p[0], port.side === 'top' ? box.y - outsetSize : box.bottom + outsetSize];
    }
    return [p[0] + normals[port.side][0] * outsetSize, p[1] + normals[port.side][1] * outsetSize];
  };
  const a = outset(start, connection.start), b = outset(end, connection.end), points = [start, a];
  const endpointBoxes=[first,last].filter((box,index)=>!contains(box,index===0?last:first));
  if (!connection.channels?.length) {
    const path = simplify([start, ...endpointSafePath(a, b,
      endpointBoxes), end]);
    if(path.length<2)throw new Error(`连线 ${id} 的端点重合，尚无可显示路径`);
    const [x, y] = path[0];
    return { id, type: 'arrow' as const, x, y, points: path.map(([px, py]): Point => [px - x, py - y]),
      start: { id: connection.start.id }, end: { id: connection.end.id } };
  }
  for (const channel of connection.channels || []) {
    const p: Point = [...points.at(-1)!];
    p[channel.axis === 'x' ? 0 : 1] = channelPosition(channel, elements);
    const leg=simplify(endpointSafePath(points.at(-1)!,p,endpointBoxes,{previous:points.at(-2)}));
    points.push(...leg.slice(1));
  }
  const cursor = points.at(-1)!;
  points.push(...endpointSafePath(cursor,b,endpointBoxes,{previous:points.at(-2),next:end}).slice(1),end);
  const path = simplify(points), [x, y] = path[0];
  if (path.length < 2 || !path.flat().every(Number.isFinite)) throw new Error(`连线 ${id} 路径无效`);
  const backtracks=path.slice(2).some((p,i)=>{
    const a=path[i],b=path[i+1];
    return Math.abs((b[0]-a[0])*(p[1]-b[1])-(b[1]-a[1])*(p[0]-b[0]))<.01
      &&(b[0]-a[0])*(p[0]-b[0])+(b[1]-a[1])*(p[1]-b[1])<0;
  });
  const crossesEndpoint=[first,last].some((box,index)=>{
    if(contains(box,index===0?last:first))return false;
    const element=elements.get(index===0?connection.start.id:connection.end.id)!;
    if(isClosedOutline(element))return false;
    return path.slice(1).some((p,i)=>crossesObstacle(path[i],p,{...box,id:element.id,kind:'node',element}));
  });
  if(backtracks||crossesEndpoint)throw new NativeSceneFailure(`连线 ${id} 的通道会折返或穿过端点主体`,
    {stage:'render',code:'invalid-connection-channel',elementId:id});
  return { id, type: 'arrow' as const, x, y, points: path.map(([px, py]): Point => [px - x, py - y]),
    start: { id: connection.start.id }, end: { id: connection.end.id } };
}

/** Resolve default ports from measured geometry. An impossible model-selected
 * side or deadlocked corridor falls back cleanly so one edge never aborts a drawing. */
export function resolveConnection(id:string,connection:Connection,measured:SceneElement[]){
  const sides:Side[]=['right','left','bottom','top'];
  const fixed=(side:Connection['start']['side']):side is Side=>!!side&&side!=='auto';
  const preferred={starts:fixed(connection.start.side)?[connection.start.side]:sides,
    ends:fixed(connection.end.side)?[connection.end.side]:sides};
  const constrained=fixed(connection.start.side)||fixed(connection.end.side);
  const tryPasses=(conn:Connection)=>{
    const passes=constrained?[preferred,{starts:sides,ends:sides}]:[preferred];
    let error:unknown;
    for(const {starts,ends} of passes){
      let best:ReturnType<typeof resolveFixedConnection>|undefined,bestCost=Infinity;
      for(const [start,end] of starts.flatMap(start=>ends.map(end=>[start,end] as const))){
        try{
          const result=resolveFixedConnection(id,{...conn,start:{id:conn.start.id,side:start},end:{id:conn.end.id,side:end}},measured);
          const distance=result.points.slice(1).reduce((sum,p,i)=>sum+Math.abs(p[0]-result.points[i][0])+Math.abs(p[1]-result.points[i][1]),0);
          const cost=distance+Math.max(0,result.points.length-2)*18;
          if(cost<bestCost){best=result;bestCost=cost;}
        }catch(err){error=err;}
      }
      if(best)return {result:best};
    }
    return {error};
  };
  const primary=tryPasses(connection);
  if(primary.result)return primary.result;
  let lastError=primary.error;
  const invalidChannelTarget=lastError instanceof Error
    && (lastError.message.includes('连线通道缺少有效引用') || lastError.message.includes('缺少可用的非旋转尺寸'));
  // If an explicit outer corridor deadlocks geometrically, drop channels and route directly.
  if(connection.channels?.length && !invalidChannelTarget){
    const {channels:unused,...direct}=connection;void unused;
    const withoutChannels=tryPasses(direct);
    if(withoutChannels.result)return withoutChannels.result;
    lastError=withoutChannels.error;
  }
  // Last-resort straight edge between valid measured endpoints (e.g. overlapping nodes)
  // so rendering never aborts an otherwise complete diagram.
  if(!invalidChannelTarget){
    const elements=new Map(measured.map(element=>[element.id,element]));
    const from=elements.get(connection.start.id),to=elements.get(connection.end.id);
    if(from&&to&&hasConnectionOutline(from)&&hasConnectionOutline(to)&&!from.angle&&!to.angle){
      try{
        const startSide=connectionSide(connection.start,from,to);
        const endSide=connectionSide(connection.end,to,from);
        const start=anchor(connection.start.id,startSide,elements);
        const end=anchor(connection.end.id,endSide,elements);
        const [x,y]=start;
        const dx=end[0]-x,dy=end[1]-y;
        const tip:Point=Math.hypot(dx,dy)<1?[16,0]:[dx,dy];
        return {id,type:'arrow' as const,x,y,points:[[0,0],tip] as Point[],
          start:{id:connection.start.id},end:{id:connection.end.id}};
      }catch{ /* fall through to original error */ }
    }
  }
  throw lastError||new Error(`连线 ${id} 尚无可用的端点几何`);
}
