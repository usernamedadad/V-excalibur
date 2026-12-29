import { expect, it } from 'vitest';
import { skeletonSchema, recordSchema } from './protocol';
import { NativeDesign } from './design';
import { NativeSceneDecoder } from './sceneStream';
import { resolveConnection, type Connection } from './connection';
import {crossesBox} from './pathGeometry';

const connection: Connection = { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'top' },
  channels: [{ axis: 'x', side: 'max', of: ['a', 'region'], gap: 30 }] };
const arrow = { id: 'return', type: 'arrow', connection, label: { text: '返回审核' }, strokeStyle: 'dashed' };
const subjects = [
  { id: 'a', type: 'rectangle', x: 10, y: 100, width: 100, height: 100 },
  { id: 'b', type: 'diamond', x: 10, y: 300, width: 100, height: 100 },
  { id: 'region', type: 'rectangle', x: 0, y: 0, width: 500, height: 500 },
];
it('accepts geometry-free intent, remains idempotent across SSE validation and rejects conflicting/unknown geometry', () => {
  const parsed = skeletonSchema.parse(arrow);
  expect(parsed.x).toBe(0); expect(skeletonSchema.parse(parsed)).toEqual(parsed);
  expect(recordSchema.parse({ type: 'upsert', elements: [parsed] })).toEqual({ type: 'upsert', elements: [parsed] });
  for (const extra of [{ points: [[0, 0], [1, 1]] }, { start: { id: 'a' } }, { x: 42 },
    { connection: { ...connection, mystery: true } }, { connection: { ...connection, end: connection.start } }]) {
    expect(skeletonSchema.safeParse({ ...arrow, ...extra }).success).toBe(false);
  }
  expect(skeletonSchema.safeParse({ id: 'bad', type: 'rectangle', width: 100, height: 100 }).success).toBe(false);
});
it('waits for both endpoint and corridor forward references and rejects incomplete or invalid references', () => {
  const design = new NativeDesign(), parsed = skeletonSchema.parse(arrow);
  design.accept({ type: 'upsert', elements: [parsed] }); expect(design.ready(parsed)).toBe(false);
  design.accept({ type: 'upsert', elements: subjects.slice(0, 2).map(e => skeletonSchema.parse(e)) });
  expect(design.ready(parsed)).toBe(false);
  expect(() => design.accept({ type: 'finish', title: 'missing region' })).toThrow(/无效引用/);
  const complete = new NativeDesign(); complete.accept({ type: 'upsert', elements: [parsed, ...subjects.map(e => skeletonSchema.parse(e))] });
  expect(complete.ready(parsed)).toBe(true); expect(() => complete.accept({ type: 'finish', title: 'ok' })).not.toThrow();
  const invalid = new NativeDesign(); invalid.accept({ type: 'upsert', elements: [parsed,
    ...subjects.map(e => skeletonSchema.parse(e.id === 'region' ? { ...e, angle: 1 } : e))] });
  expect(() => invalid.accept({ type: 'finish', title: 'rotated' })).toThrow(/通道引用/);
});
it('streams declarative arrows without waiting for the root JSON and retains the independent native drawing path', () => {
  const records: unknown[] = [], stream = new NativeSceneDecoder();
  const content = JSON.stringify({ action: 'create', note: 'preview', title: 'test', removeIds: [],
    elements: [arrow, ...subjects, { id: 'sketch', type: 'line', x: 1, y: 2, points: [[0, 0], [20, 30], [40, 0]] }] });
  const firstEnd = content.indexOf('},{"id":"a"') + 1;
  expect(firstEnd).toBeGreaterThan(0);
  records.push(...stream.feed(content.slice(0, firstEnd + 1)));
  expect(records).toContainEqual({ type: 'upsert', elements: [skeletonSchema.parse(arrow)] });
  records.push(...stream.feed(content.slice(firstEnd + 1)), ...stream.feed('', true));
  expect(records).toContainEqual({ type: 'finish', title: 'test' });
});
it('uses measured expanded bounds and recalculates under translation without moving subjects', () => {
  const before = structuredClone(subjects), measured = subjects.map(e => e.id === 'a' ? { ...e, width: 200, height: 120 } : e);
  const result = resolveConnection('return', connection, measured);
  const world = (value: typeof result) => value.points.map(([x, y]) => [value.x + x, value.y + y]);
  expect(world(result)[0]).toEqual([210, 160]); expect(world(result).at(-1)).toEqual([60, 300]);
  expect(world(result)).toContainEqual([530, 160]); expect(subjects).toEqual(before);
  expect(world(result)).toContainEqual([530, 288]); // use the vertical corridor, rather than retracing its outward leg
  const shifted = resolveConnection('return', connection, measured.map(e => ({ ...e, x: e.x + 80, y: e.y - 40 })));
  expect(world(shifted)).toEqual(world(result).map(([x, y]) => [x + 80, y - 40]));
  expect(skeletonSchema.safeParse(result).success).toBe(true);
});
it('keeps same-side and perpendicular returns outside their own subjects', () => {
  const nodes = [
    { id: 'a', type: 'rectangle', x: 0, y: 100, width: 100, height: 80 },
    { id: 'b', type: 'diamond', x: 250, y: 100, width: 160, height: 100 },
  ];
  const result = resolveConnection('return', { start: { id: 'a', side: 'top' }, end: { id: 'b', side: 'left' } }, nodes);
  const world = result.points.map(([x, y]) => [x + result.x, y + result.y]);
  expect(world).toContainEqual([238, 88]);
  expect(world).not.toContainEqual([50, 150]); // would cross through source text
  const bottom = resolveConnection('return', { start: { id: 'a', side: 'bottom' }, end: { id: 'b', side: 'bottom' } }, nodes);
  const points = bottom.points.map(([x, y]) => [x + bottom.x, y + bottom.y]);
  expect(points.some(point => point[1] >= 212)).toBe(true);
  expect(nodes[0].x).toBe(0);
});
it('fits facing connection stubs into a small measured gap without moving or dropping either endpoint', () => {
  for (const gap of [1, 7, 17]) for (const vertical of [false, true]) for (const reverse of [false, true]) {
    const nodes = [
      { id: 'a', type: 'rectangle', x: 300, y: 120, width: 100, height: 80 },
      { id: 'b', type: 'rectangle', x: vertical ? 300 : 400 + gap, y: vertical ? 200 + gap : 120, width: 100, height: 80 },
    ];
    const snapshot = structuredClone(nodes);
    const declared = { start: { id: 'a', side: vertical ? 'bottom' as const : 'right' as const },
      end: { id: 'b', side: vertical ? 'top' as const : 'left' as const } };
    const connection = reverse ? { start: declared.end, end: declared.start } : declared;
    const result = resolveConnection('close-facing', connection, nodes);
    const world = result.points.map(([x, y]) => [x + result.x, y + result.y]);
    expect(result.start.id).toBe(connection.start.id); expect(result.end.id).toBe(connection.end.id);
    expect(nodes).toEqual(snapshot);
    expect(world).toHaveLength(2);
    expect(Math.hypot(world[1][0] - world[0][0], world[1][1] - world[0][1])).toBe(gap);
  }
});
it('connects a self-drawn closed polygon at its actual contour without substituting an icon', () => {
  const nodes = [
    { id: 'a', type: 'rectangle', x: 0, y: 100, width: 100, height: 80 },
    { id: 'b', type: 'line', x: 200, y: 100, points: [[0, 0], [150, 0], [110, 80], [40, 80], [0, 0]] },
  ];
  const declared = { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'left' } } as const;
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: [...nodes, { id: 'edge', type: 'arrow', connection: declared }].map(e => skeletonSchema.parse(e)) });
  expect(() => design.assertRenderable()).not.toThrow();
  const result = resolveConnection('edge', declared, nodes);
  const world = result.points.map(([x, y]) => [x + result.x, y + result.y]);
  expect(world[0]).toEqual([100, 140]);
  expect(world.at(-1)).toEqual([220, 140]);
  expect(nodes[1].type).toBe('line');
});

it('uses an existing gap for opposing ports on diagonal subjects without moving or crossing either subject', () => {
  const cases = [
    { transpose: false, reverse: false }, { transpose: false, reverse: true },
    { transpose: true, reverse: false }, { transpose: true, reverse: true },
  ];
  for (const { transpose, reverse } of cases) {
    const original = [
      { id: 'a', type: 'rectangle', x: 320, y: 230, width: 160, height: 150 },
      { id: 'b', type: 'rectangle', x: 540, y: 137.5, width: 160, height: 142.5 },
    ];
    const nodes = original.map(node => transpose
      ? { ...node, x: node.y, y: node.x, width: node.height, height: node.width } : node);
    const before = structuredClone(nodes);
    const start = { id: 'a', side: transpose ? 'left' as const : 'top' as const };
    const end = { id: 'b', side: transpose ? 'right' as const : 'bottom' as const };
    const connection = reverse ? { start: end, end: start } : { start, end };
    const result = resolveConnection('diagonal', connection, nodes);
    const points = result.points.map(([x, y]) => [x + result.x, y + result.y]);
    expect(result.start.id).toBe(connection.start.id); expect(result.end.id).toBe(connection.end.id);
    expect(nodes).toEqual(before);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      expect(a[0] === b[0] || a[1] === b[1]).toBe(true);
      for (const node of nodes) {
        const crosses = a[0] === b[0]
          ? a[0] > node.x && a[0] < node.x + node.width
            && Math.max(a[1], b[1]) > node.y && Math.min(a[1], b[1]) < node.y + node.height
          : a[1] > node.y && a[1] < node.y + node.height
            && Math.max(a[0], b[0]) > node.x && Math.min(a[0], b[0]) < node.x + node.width;
        expect(crosses).toBe(false);
      }
    }
  }
});

it('chooses facing measured ports without requiring the model to calculate sides',()=>{
  const nodes=[{id:'a',type:'rectangle',x:0,y:0,width:100,height:80},{id:'b',type:'rectangle',x:240,y:0,width:100,height:80}];
  const before=structuredClone(nodes);
  const result=resolveConnection('edge',{start:{id:'a'},end:{id:'b'}},nodes);
  expect(result.points).toEqual([[0,0],[140,0]]);
  expect([result.x,result.y]).toEqual([100,40]);expect(nodes).toEqual(before);
});
it('recovers impossible declared faces and handles a region connected to its own content',()=>{
  const nodes=[{id:'a',type:'rectangle',x:0,y:0,width:100,height:100},{id:'b',type:'rectangle',x:80,y:0,width:100,height:100}];
  expect(resolveConnection('edge',{start:{id:'a',side:'right'},end:{id:'b',side:'left'}},nodes).points.length).toBeGreaterThan(1);
  const nested=[{id:'outer',type:'rectangle',x:0,y:0,width:400,height:400},{id:'inner',type:'rectangle',x:100,y:100,width:100,height:80}];
  const edge=resolveConnection('nested',{start:{id:'outer'},end:{id:'inner'}},nested);
  expect(edge.start.id).toBe('outer');expect(edge.end.id).toBe('inner');expect(edge.points.length).toBeGreaterThan(1);
});
it('honours a feasible single explicit face before considering a shorter alternative',()=>{
  const nodes=[{id:'a',type:'rectangle',x:0,y:0,width:100,height:80},{id:'b',type:'rectangle',x:240,y:0,width:100,height:80}];
  const edge=resolveConnection('edge',{start:{id:'a',side:'top'},end:{id:'b'}},nodes);
  expect([edge.x,edge.y]).toEqual([50,0]);
});
it('rejects automatic channel candidates that backtrack through either endpoint',()=>{
  const nodes=[{id:'a',type:'rectangle',x:0,y:0,width:100,height:60},{id:'b',type:'rectangle',x:0,y:70,width:100,height:60}];
  const edge=resolveConnection('edge',{start:{id:'a'},end:{id:'b'},channels:[{axis:'y',side:'min',of:['a','b'],gap:32}]},nodes);
  const points=edge.points.map(([x,y])=>[x+edge.x,y+edge.y] as [number,number]);
  for(const node of nodes)expect(points.slice(1).some((p,i)=>crossesBox(points[i],p,
    {x:node.x,y:node.y,right:node.x+node.width,bottom:node.y+node.height}))).toBe(false);
  expect(points.some(point=>point[1]===-32)).toBe(true);
});
it.each([false,true].flatMap(transpose=>['top','bottom'].map(side=>({transpose,side}))))
('preserves a clear explicit $side outer corridor, transpose=$transpose',({transpose,side})=>{
  const vertical=side==='top',port=transpose?(vertical?'left':'right'):side;
  const nodes=[{id:'a',type:'rectangle',x:0,y:0,width:100,height:80},{id:'b',type:'rectangle',x:240,y:0,width:100,height:80}]
    .map(n=>transpose?{...n,x:n.y,y:n.x,width:n.height,height:n.width}:n);
  const edge=resolveConnection('edge',{start:{id:'a',side:port as 'top'},end:{id:'b',side:port as 'top'},
    channels:[{axis:transpose?'x':'y',side:vertical?'min':'max',of:['a','b'],gap:32}]},nodes);
  const points=edge.points.map(([x,y])=>[x+edge.x,y+edge.y] as [number,number]);
  expect(points).toHaveLength(4);
  for(const n of nodes)expect(points.slice(1).some((p,i)=>crossesBox(points[i],p,
    {x:n.x,y:n.y,right:n.x+n.width,bottom:n.y+n.height}))).toBe(false);
});

it.each([false,true])('joins staggered facing rectangles without an unnecessary jog (transpose=%s)',transpose=>{
  const pair=[{id:'a',type:'rectangle',x:0,y:0,width:100,height:100},{id:'b',type:'rectangle',x:200,y:70,width:100,height:100}];
  const nodes=pair.map(n=>transpose?{...n,x:n.y,y:n.x,width:n.height,height:n.width}:n);
  const result=resolveConnection('edge',{start:{id:'a',side:transpose?'bottom':'right'},end:{id:'b',side:transpose?'top':'left'}},nodes);
  expect([result.start.id,result.end.id]).toEqual(['a','b']);
  expect([result.x,result.y]).toEqual(transpose?[85,100]:[100,85]);
  expect(result.points).toEqual(transpose?[[0,0],[0,100]]:[[0,0],[100,0]]);
});

it.each([false,true].flatMap(transpose=>[false,true].map(reverse=>({transpose,reverse}))))
('recovers a blocked declared face without dropping its outer channel, transpose=$transpose reverse=$reverse',({transpose,reverse})=>{
  const nodes=[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:100},
    {id:'b',type:'rectangle',x:108,y:0,width:100,height:100},
  ].map(n=>transpose?{...n,x:n.y,y:n.x,width:n.height,height:n.width}:n);
  const before=structuredClone(nodes);
  const ports={start:{id:'a',side:transpose?'bottom':'right'},end:{id:'b',side:transpose?'top':'left'}} as const;
  const connection:Connection={...(reverse?{start:ports.end,end:ports.start}:ports),
    channels:[{axis:transpose?'x':'y',side:'min',of:['a','b'],gap:40}]};
  const edge=resolveConnection('narrow-gap-return',connection,nodes);
  const path=edge.points.map(([x,y])=>[x+edge.x,y+edge.y] as [number,number]);
  expect(edge.start.id).toBe(connection.start.id);expect(edge.end.id).toBe(connection.end.id);
  expect(path.some(point=>point[transpose?0:1]===-40)).toBe(true);
  expect(path.length).toBeLessThanOrEqual(6);
  for(const node of nodes)expect(path.slice(1).some((p,i)=>crossesBox(path[i],p,
    {x:node.x,y:node.y,right:node.x+node.width,bottom:node.y+node.height}))).toBe(false);
  expect(nodes).toEqual(before);
});

it('does not invent a route when a declared channel has no known scope',()=>{
  const nodes=[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:100},
    {id:'b',type:'rectangle',x:108,y:0,width:100,height:100},
  ];
  expect(()=>resolveConnection('unknown-scope',{start:{id:'a',side:'right'},end:{id:'b',side:'left'},
    channels:[{axis:'y',side:'min',of:['not-present'],gap:40}]},nodes)).toThrow();
});

it('keeps ordered multi-channel detours after recovering blocked ports',()=>{
  const nodes=[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:100},
    {id:'b',type:'rectangle',x:108,y:0,width:100,height:100},
    {id:'zone',type:'rectangle',x:-20,y:-20,width:260,height:180},
  ];
  const edge=resolveConnection('outer-detour',{start:{id:'a',side:'right'},end:{id:'b',side:'left'},
    channels:[{axis:'y',side:'min',of:['zone'],gap:32},{axis:'x',side:'max',of:['zone'],gap:40}]},nodes);
  const path=edge.points.map(([x,y])=>[x+edge.x,y+edge.y] as [number,number]);
  const first=path.findIndex(p=>p[1]===-52);
  const second=path.findIndex(p=>p[0]===280);
  expect(first).toBeGreaterThan(0);expect(second).toBeGreaterThanOrEqual(first);
  for(const node of nodes.slice(0,2))expect(path.slice(1).some((p,i)=>crossesBox(path[i],p,
    {x:node.x,y:node.y,right:node.x+node.width,bottom:node.y+node.height}))).toBe(false);
});


it('falls back gracefully when nodes overlap completely or a channel deadlocks',()=>{
  const overlapping=[
    {id:'a',type:'rectangle',x:100,y:100,width:120,height:80},
    {id:'b',type:'rectangle',x:100,y:100,width:120,height:80},
  ];
  const straight=resolveConnection('overlap',{start:{id:'a',side:'right'},end:{id:'b',side:'left'}},overlapping);
  expect(straight.start.id).toBe('a');
  expect(straight.end.id).toBe('b');
  expect(straight.points.length).toBeGreaterThanOrEqual(2);
  const deadlocked=[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:60},
    {id:'b',type:'rectangle',x:220,y:0,width:100,height:60},
  ];
  // Channel passes directly through node b horizontally, deadlocking every side pair with channels active.
  const recovered=resolveConnection('deadlock',{start:{id:'a',side:'right'},end:{id:'b',side:'left'},
    channels:[{axis:'y',side:'min',of:['a'],gap:12},{axis:'y',side:'max',of:['a'],gap:12}]},deadlocked);
  expect(recovered.start.id).toBe('a');
  expect(recovered.end.id).toBe('b');
  expect(recovered.points.length).toBeGreaterThanOrEqual(2);
});
