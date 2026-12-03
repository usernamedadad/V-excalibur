import { expect, it } from 'vitest';
import { layoutSubjectCards } from './subjectLayout';
import { fitSubjectContents } from './subjectContents';
import { recordSchema, skeletonSchema } from './protocol';
import { NativeDesign, type SceneElement } from './design';
import { subjectArtwork } from './subjectCaptions';

const card = (id = 'card', x = 100): SceneElement => ({ id, type: 'rectangle', x, y: 100, width: 220, height: 130 });
const label = (id = 'label', containerId = 'card', x = 160): SceneElement => ({ id, type: 'text', containerId,
  x, y: 150, width: 100, height: 26, text: '业务组件', originalText: '业务组件', fontSize: 20 });
const artwork = (): SceneElement[] => [
  { id: 'icon', type: 'rectangle', x: 140, y: 85, width: 70, height: 70,
    customData: { autoFlowLibrary: { instanceId: 'icon' } } },
  { id: 'part', type: 'text', x: 148, y: 130, width: 52, height: 20, text: 'Generic', fontSize: 16,
    customData: { autoFlowLibrary: { instanceId: 'icon' } } },
];
const declaration = (contentLayout: 'icon-left' | 'icon-top') => skeletonSchema.parse({ ...card(),
  label: { text: '业务组件', fontSize: 20 }, children: ['icon'], contentLayout });
const inside = (outer: SceneElement, inner: SceneElement) => Number(inner.x) >= Number(outer.x)
  && Number(inner.y) >= Number(outer.y) && Number(inner.x) + Number(inner.width) <= Number(outer.x) + Number(outer.width)
  && Number(inner.y) + Number(inner.height) <= Number(outer.y) + Number(outer.height);

it.each(['icon-left', 'icon-top'] as const)('executes %s with intact artwork, text and card, without mutating source', layout => {
  const before = [card(), label(), ...artwork()], snapshot = structuredClone(before);
  const after = layoutSubjectCards(before, [declaration(layout)]);
  const art = after.find(e => e.id === 'icon')!, text = after.find(e => e.id === 'label')!;
  expect(before).toEqual(snapshot); expect(after[0]).toEqual(before[0]);
  expect(inside(after[0], art)).toBe(true); expect(inside(after[0], text)).toBe(true);
  if (layout === 'icon-left') expect(Number(art.x) + Number(art.width)).toBeLessThanOrEqual(Number(text.x) - 10);
  else expect(Number(art.y) + Number(art.height)).toBeLessThanOrEqual(Number(text.y) - 10);
  expect(text).toMatchObject({ text: '业务组件', fontSize: 20 });
  // Bound text must describe its durable SDK position, not merely have moved
  // x/y coordinates that the editor will recenter during restore.
  expect(text.textAlign).toBe(layout === 'icon-left' ? 'right' : 'center');
  expect(text.verticalAlign).toBe(layout === 'icon-left' ? 'middle' : 'bottom');
  expect(after.find(e => e.id === 'part')!.text).toBe('Generic');
  expect(layoutSubjectCards(after, [declaration(layout)])).toEqual(after);
});

it('protects undeclared, crowded, rotated and ambiguous cards rather than dropping requested content', () => {
  const scene = [card(), label(), ...artwork()];
  expect(layoutSubjectCards(scene, [])).toBe(scene);
  expect(layoutSubjectCards([{ ...card(), width: 45 }, ...scene.slice(1)], [declaration('icon-left')]))
    .toEqual([{ ...card(), width: 45 }, ...scene.slice(1)]);
  expect(layoutSubjectCards([{ ...card(), angle: .3 }, ...scene.slice(1)], [declaration('icon-left')]))
    .toEqual([{ ...card(), angle: .3 }, ...scene.slice(1)]);
  const blocked = [...scene, { id: 'extra', type: 'rectangle', x: 112, y: 112, width: 196, height: 106 }];
  expect(layoutSubjectCards(blocked, [declaration('icon-left')])).toEqual(blocked);
});

it('reserves declared card content before a connector caption, without changing the connector', () => {
  const arrow: SceneElement = { id: 'edge', type: 'arrow', x: 110, y: 130, width: 180, height: 0, points: [[0, 0], [180, 0]] };
  const caption: SceneElement = { id: 'edge-caption', type: 'text', containerId: 'edge',
    x: 150, y: 124, width: 80, height: 20, text: '关系' };
  const before = [card(), label(), ...artwork(), arrow, caption];
  const after = layoutSubjectCards(before, [declaration('icon-top')]);
  expect(after.find(e => e.id === 'label')!.verticalAlign).toBe('bottom');
  expect(after.find(e => e.id === 'edge')).toEqual(arrow);
  expect(after.find(e => e.id === 'edge-caption')).toEqual(caption);
});

it('keeps a wide shared bar caption centered when its illustration fits beside it', () => {
  const wide = { ...card(), width: 400 };
  const after = layoutSubjectCards([wide, label(), ...artwork()], [{ ...declaration('icon-left'), width: 400 }]);
  const caption = after.find(e => e.id === 'label')!, art = after.find(e => e.id === 'icon')!;
  expect(caption.textAlign).toBe('center');
  expect(caption.x).toBe(250);
  expect(Number(art.x) + Number(art.width)).toBeLessThanOrEqual(Number(caption.x) - 10);
});

it('recovers one mostly-inside boundary-straddling compound icon and separates it from the SDK label', () => {
  const scene: SceneElement[] = [{ ...card(), width: 160, height: 60 }, { ...label(), x: 130, y: 117, width: 100 },
    ...artwork().map(e => ({ ...e, x: Number(e.x) + 5, width: Number(e.width) / 2, height: Number(e.height) / 2 }))];
  scene[2].y = 95; scene[3].y = 116;
  const after = fitSubjectContents(scene), art = after[2], caption = after[1];
  expect(after).not.toEqual(scene); expect(after[0]).toEqual(scene[0]);
  expect(inside(after[0], art)).toBe(true); expect(inside(after[0], caption)).toBe(true);
  expect(Number(art.x) + Number(art.width)).toBeLessThanOrEqual(Number(caption.x) - 8);
  expect(caption.fontSize).toBe(20); expect(after[3].text).toBe('Generic');
  expect(fitSubjectContents(after)).toEqual(after);
});

it('does not infer ownership for ambiguous overlaps or independently connected/free illustrations', () => {
  const scene = [card(), label(), ...artwork()];
  const ambiguous = [...scene, { ...card('other', 120), width: 200 }, label('other-label', 'other')];
  expect(fitSubjectContents(ambiguous)).toEqual(ambiguous);
  const connected = [...scene, { id: 'edge', type: 'arrow', startBinding: { elementId: 'icon' }, endBinding: { elementId: 'elsewhere' } }];
  expect(fitSubjectContents(connected)).toEqual(connected);
  const free = [card(), label(), ...artwork().map(e => ({ ...e, y: Number(e.y) - 70 }))];
  expect(fitSubjectContents(free)).toEqual(free);
});

it('supports explicitly owned self-drawn groups without interpreting business labels', () => {
  const scene = [card(), label(), ...artwork().map(e => ({ ...e, customData: undefined, groupIds: ['sketch'],
    ...(e.id === 'part' ? { type: 'ellipse', text: undefined } : {}) }))];
  const declared = { ...declaration('icon-left'), children: ['icon', 'part'] };
  const after = layoutSubjectCards(scene, [declared]);
  expect(after[0]).toEqual(scene[0]); expect(inside(after[0], after[2])).toBe(true);
  expect(Number(after[2].x) + Number(after[2].width)).toBeLessThan(Number(after[1].x));
});

it('fits declared ungrouped sketch parts, including negative line vertices, without changing text or unrelated subjects',()=>{
  const frame={...card(),width:500,height:100};
  const text:SceneElement={...label(),x:105,y:130,width:200};
  const parts:SceneElement[]=[{id:'body',type:'rectangle',x:120,y:112,width:36,height:48},
    {id:'mark',type:'line',x:130,y:140,width:20,height:20,points:[[0,0],[-10,-15],[10,5]]}];
  const other={id:'unrelated',type:'ellipse',x:800,y:100,width:60,height:60};
  const scene=[frame,text,...parts,other],snapshot=structuredClone(scene);
  const declarations=[{...declaration('icon-left'),width:500,height:100,children:['body','mark']}];
  const after=layoutSubjectCards(scene,declarations),caption=after[1];
  expect(scene).toEqual(snapshot);expect(after[0]).toEqual(frame);expect(after.at(-1)).toEqual(other);
  expect(after[1]).toMatchObject({text:text.text,fontSize:text.fontSize});
  for(const art of after.slice(2,4))expect(Number(art.x)+Number(art.width)).toBeLessThanOrEqual(Number(caption.x)-10);
  expect(layoutSubjectCards(after,declarations)).toEqual(after);
  const connected=[...scene,{id:'external',type:'arrow',startBinding:{elementId:'body'},endBinding:{elementId:'unrelated'}}];
  expect(layoutSubjectCards(connected,declarations)).toEqual(connected);
});

it('validates the layout contract and forward references with the same native protocol', () => {
  expect(() => skeletonSchema.parse({ ...declaration('icon-left'), children: undefined })).toThrow();
  expect(() => skeletonSchema.parse({ ...declaration('icon-left'), contentRows: [['icon']] })).toThrow();
  const design = new NativeDesign([], [], ['fixture']);
  design.accept(recordSchema.parse({ type: 'upsert', elements: [declaration('icon-left')] }));
  expect(design.ready(declaration('icon-left'))).toBe(false);
  design.accept(recordSchema.parse({ type: 'upsert', elements: [{ id: 'icon', type: 'library', libraryItemId: 'fixture', x: 140, y: 85, width: 70, height: 70 }] }));
  expect(design.ready(declaration('icon-left'))).toBe(true);
  expect(() => design.accept({ type: 'finish', title: '原生图文卡片' })).not.toThrow();
});

it('measures normalized negative-vertex artwork before separating it from bound text', () => {
  const book: SceneElement[] = [
    { id: 'cover', type: 'line', x: 150, y: 210, width: 70, height: 50,
      points: [[0, 0], [0, -40], [35, -30], [70, -40], [70, 0], [35, 10], [0, 0]], groupIds: ['book'] },
    { id: 'page', type: 'line', x: 152, y: 208, width: 31, height: 44,
      points: [[0, 0], [0, -34], [31, -26], [31, 10]], groupIds: ['book'] },
  ];
  const scene = [{ ...card(), height: 300 }, { ...label(), y: 105, height: 100, width: 100 }, ...book];
  const before = subjectArtwork(scene)[0];
  expect(before).toMatchObject({ x: 150, y: 170, right: 220, bottom: 220 });
  const after = fitSubjectContents(scene, [skeletonSchema.parse({ ...card(), height: 300,
    children: ['cover', 'page'] })]);
  const bounds = subjectArtwork(after)[0];
  expect(bounds.y).toBeGreaterThanOrEqual(Number(after[1].y) + Number(after[1].height) + 8);
  expect(after.slice(2).map(e => e.points)).toEqual(book.map(e => e.points));
  expect(fitSubjectContents(after)).toEqual(after);
});

it('fits the full self-drawn group including its free caption above the separate card label', () => {
  const scene: SceneElement[] = [card(), label(),
    { id: 'a', type: 'rectangle', x: 150, y: 115, width: 40, height: 24, groupIds: ['art'] },
    { id: 'b', type: 'rectangle', x: 160, y: 140, width: 40, height: 24, groupIds: ['art'] },
    { id: 'caption', type: 'text', x: 140, y: 170, width: 100, height: 20, text: 'Caption', fontSize: 16, groupIds: ['art'] }];
  expect(subjectArtwork(scene)[0].bottom).toBe(190);
  const after = layoutSubjectCards(scene, [{ ...declaration('icon-top'), children: ['a', 'b', 'caption'] }]);
  const caption = after.find(e => e.id === 'caption')!, title = after.find(e => e.id === 'label')!;
  expect(Number(caption.y) + Number(caption.height)).toBeLessThanOrEqual(Number(title.y) - 10);
  expect(caption.text).toBe('Caption');
  expect(inside(after[0], caption)).toBe(true);
});

it('moves a library instance and its explicitly owned free caption as one composition', () => {
  const scene = [card(), label(), ...artwork(), { id: 'caption', type: 'text', x: 130, y: 160, width: 100, height: 20, text: 'Caption', fontSize: 16 }];
  const after = layoutSubjectCards(scene, [{ ...declaration('icon-top'), children: ['icon', 'caption'] }]);
  const caption = after.find(e => e.id === 'caption')!, title = after.find(e => e.id === 'label')!;
  expect(Number(caption.y) + Number(caption.height)).toBeLessThanOrEqual(Number(title.y) - 10);
  expect(after.find(e => e.id === 'part')!.text).toBe('Generic');
  expect(inside(after[0], caption)).toBe(true);
});
