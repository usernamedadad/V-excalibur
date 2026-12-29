import { expect, it } from 'vitest';
import { expandSkeleton } from './expandSkeleton';
import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
import { layoutCardContents } from './cardContentLayout';
import { fitNativeLayout } from './layoutConstraints';

const card = (id: string, body: string, width = 220) => ({ id, type: 'rectangle', x: id === 'a' ? 40 : 330, y: 90, width, height: 180,
  cardContent: { title: '主体 ' + id, body, footer: '资源 ' + id,
    artwork: [{ type: 'rectangle', x: 0, y: 0, width: 20, height: 16, strokeColor: '#3784ac' }] } });
const declarations = (detailed = false) => [
  { id: 'scope', type: 'rectangle', x: 0, y: 0, width: 620, height: 300, children: ['a', 'b'], contentRows: [['a', 'b']] },
  ...expandSkeleton(card('a', '简短职责')),
  ...expandSkeleton(card('b', detailed ? '必须完整保留的详细说明。'.repeat(40) : '另一项简短职责', 240)),
] as NativeSkeleton[];
const bounds = (e: SceneElement) => [Number(e.x), Number(e.y), Number(e.x) + Number(e.width), Number(e.y) + Number(e.height)];
const measureText = (e: SceneElement, width: number) => ({ ...e, width,
  height: Math.ceil(String(e.originalText ?? e.text).length / Math.max(1, Math.floor(width / 8))) * Number(e.fontSize) * 1.25 });
const scene = (d: NativeSkeleton[]) => d.map(e => ({ ...e, ...(e.type === 'text' ? { originalText: e.text, width: 180, height: Number(e.fontSize) * 1.25 } : {}) })) as SceneElement[];

it('reserves measured growth without row declarations and moves complete sibling scopes with their content', () => {
  const first = { ...card('a', '必须保留的完整职责。'.repeat(75), 160), x: 40, y: 40, height: 90 };
  const second = { ...card('b', '简短职责', 160), x: 40, y: 150, height: 90 };
  const d = [{ id: 'scope', type: 'rectangle', x: 0, y: 0, width: 240, height: 280, children: ['a', 'b'] },
    ...expandSkeleton(first), ...expandSkeleton(second),
    { id: 'next-scope', type: 'rectangle', x: 0, y: 320, width: 240, height: 140, children: ['note'] },
    { id: 'note', type: 'text', x: 20, y: 350, text: '下一个区域', fontSize: 16 },
  ] as NativeSkeleton[];
  const before = scene(d), composed = layoutCardContents(before, d, measureText, bounds);
  const after = fitNativeLayout(composed, d, bounds), get = (id: string) => after.find(e => e.id === id)!;
  expect(Number(get('b').y)).toBeGreaterThanOrEqual(Number(get('a').y) + Number(get('a').height) + 20);
  expect(get('b').x).toBe(40);
  expect(Number(get('b__card_title').y)).toBeGreaterThan(Number(get('b').y));
  expect(get('a__card_body').originalText).toBe(first.cardContent.body);
  expect(Number(get('next-scope').y)).toBeGreaterThanOrEqual(Number(get('scope').y) + Number(get('scope').height));
  expect(Number(get('note').y) - Number(get('next-scope').y)).toBe(30);
  expect(after.map(e => e.id)).toEqual(before.map(e => e.id));
  expect(fitNativeLayout(after, d, bounds)).toEqual(after);
  expect(fitNativeLayout(layoutCardContents(after, d, measureText, bounds), d, bounds)).toEqual(after);
});

it('aligns one explicitly comparable family, grows tiny artwork, preserves content and remains stable', () => {
  const d = declarations(), before = scene(d), snapshot = structuredClone(before);
  const after = layoutCardContents(before, d, measureText, bounds);
  const get = (id: string) => after.find(e => e.id === id)!;
  expect(get('a').width).toBe(get('b').width);
  expect(get('a').height).toBe(get('b').height);
  expect(get('a__card_title').y).toBe(get('b__card_title').y);
  expect(get('a__card_body').y).toBe(get('b__card_body').y);
  expect(get('a__card_footer').y).toBe(get('b__card_footer').y);
  expect(Number(get('a__card_art0').width)).toBeGreaterThan(20);
  expect(Number(get('a__card_title').y)).toBeLessThan(Number(get('a__card_body').y));
  expect(get('b__card_body').text).toBe('另一项简短职责');
  expect(after.map(e => e.id)).toEqual(before.map(e => e.id));
  expect(before).toEqual(snapshot);
  expect(layoutCardContents(after, d, measureText, bounds)).toEqual(after);
});

it('keeps detailed text and font sizes, expands the whole peer family and reserves room before following scopes', () => {
  const d = declarations(true);
  d.push({ id: 'next', type: 'rectangle', x: 0, y: 340, width: 620, height: 100, children: ['note'] },
    { id: 'note', type: 'text', x: 24, y: 370, text: '后续范围', fontSize: 16 });
  const before = scene(d), composed = layoutCardContents(before, d, measureText, bounds);
  const after = fitNativeLayout(composed, d, bounds);
  const get = (id: string) => after.find(e => e.id === id)!;
  expect(Number(get('a').height)).toBeGreaterThan(300);
  expect(get('a').height).toBe(get('b').height);
  expect(get('b__card_body').originalText).toBe(card('b', '必须完整保留的详细说明。'.repeat(40)).cardContent.body);
  expect(get('b__card_body').fontSize).toBe(14);
  expect(Number(get('next').y)).toBeGreaterThanOrEqual(Number(get('scope').y) + Number(get('scope').height));
  expect(get('note').text).toBe('后续范围');
});

it('does not force mixed roles, unrelated cards or older drawings into a family', () => {
  const d = declarations();
  d[0].contentRows = [['a'], ['b']];
  const b = d.find(e => e.id === 'b')!;
  b.contentSlots!.layout = 'icon-left';
  const before = scene(d), after = layoutCardContents(before, d, measureText, bounds);
  expect(after.find(e => e.id === 'a')!.width).not.toBe(after.find(e => e.id === 'b')!.width);
  const ordinary: SceneElement[] = [{ id: 'old', type: 'rectangle', x: 1, y: 2, width: 50, height: 60 }];
  expect(layoutCardContents(ordinary, [], measureText, bounds)).toBe(ordinary);
  expect(after.find(e => e.id === 'a')!.x).toBe(before.find(e => e.id === 'a')!.x);
});

it('fits full library parts without losing labels, brand colours or rotations', () => {
  const d = expandSkeleton({ ...card('a', '用途'),
    cardContent: { title: '指定产品', artwork: [{ type: 'library', libraryItemId: 'brand', width: 120, height: 90 }] } }) as NativeSkeleton[];
  const before = scene(d);
  const anchor = before.find(e => e.type === 'library')!;
  Object.assign(anchor, { type: 'rectangle', opacity: 0 });
  before.push({ id: 'brand-part', type: 'rectangle', x: Number(anchor.x), y: Number(anchor.y), width: 120, height: 90,
    strokeColor: '#f36c28', angle: .1, customData: { autoFlowLibrary: { instanceId: anchor.id } } });
  const after = layoutCardContents(before, d, measureText, bounds), part = after.find(e => e.id === 'brand-part')!;
  expect(part.strokeColor).toBe('#f36c28');
  expect(part.angle).toBe(.1);
  expect(after.find(e => e.id === 'a__card_title')!.text).toBe('指定产品');
  expect(Number(part.x)).toBeGreaterThan(Number(after[0].x));
});

it('reserves readable text width for a narrow icon-left card instead of failing rendering', () => {
  const raw = card('a', '必须可读的完整职责', 160);
  const d = expandSkeleton({ ...raw, cardContent: { ...raw.cardContent, layout: 'icon-left' } }) as NativeSkeleton[];
  const after = layoutCardContents(scene(d), d, measureText, bounds);
  expect(after.find(e => e.id === 'a')!.width).toBe(160);
  expect(Number(after.find(e => e.id === 'a__card_body')!.width)).toBeGreaterThanOrEqual(64);
  expect(after.find(e => e.id === 'a__card_body')!.originalText).toBe(raw.cardContent.body);
});

it('separates coincident stock marks on replay and keeps their individual strokes and authored offsets',()=>{
  const artwork=[0,1].map(i=>({type:'library',libraryItemId:'brand-'+i,width:80,height:50,x:0,y:0}));
  const draw=()=>{
    const d=expandSkeleton({...card('a',''),cardContent:{title:'Stack',artwork}}) as NativeSkeleton[];
    const original=scene(d);
    const anchor=original[1];
    original.push({...anchor,id:'part',type:'rectangle',customData:{autoFlowLibrary:{instanceId:anchor.id}}});
    const rendered=layoutCardContents(original,d,measureText,bounds);
    const [a,b]=rendered.slice(1,3);
    expect(bounds(rendered.at(-1)!)).toEqual(bounds(a));
    expect(layoutCardContents(rendered,d,measureText,bounds)).toEqual(rendered);
    return Number(b.x)-Number(a.x)-Number(a.width);
  };
  expect(draw()).toBeGreaterThan(0);
  artwork[1].x=25;
  expect(draw()).toBeLessThan(0);
});

it('aligns title/body baselines for illustrated cards in one declared column without changing boxes or icons',()=>{
  const authored = (id: string, y: number, title: string, body: string, x = 40) => {
    const initial = card(id,body,236);
    return expandSkeleton({...initial,x,y,height:138,
      cardContent:{...initial.cardContent,layout:'icon-left',title,footer:undefined}});
  };
  const d = [
    {id:'scope',type:'rectangle',x:20,y:40,width:276,height:480,children:['a','b']},
    ...authored('a',90,'Short','Short'),
    ...authored('b',290,'Longer name','And a longer explanation'),
    ...authored('c',490,'Other lane','Not a child'),
  ] as NativeSkeleton[];
  const raw=scene(d);
  const unrelated=d.map(e=>e.id==='scope'?{...e,children:undefined}:e);
  const before=layoutCardContents(raw,unrelated,measureText,bounds), after=layoutCardContents(raw,d,measureText,bounds);
  const get=(id:string, values=after)=>values.find(e=>e.id===id)!;
  const top=(id:string,part:string,values=after)=>Number(get(id+'__card_'+part,values).y)-Number(get(id,values).y);
  expect(top('a','title',before)).not.toBe(top('b','title',before));
  expect(top('a','title')).toBe(top('b','title'));
  expect(top('a','body')).toBe(top('b','body'));
  for(const id of ['a','b','a__card_art0','b__card_art0','c','c__card_title','c__card_body'])
    expect(get(id)).toEqual(get(id,before));
  for(const id of ['a','b']) {
    expect(top(id,'title')).toBeGreaterThanOrEqual(18);
    const body=get(id+'__card_body');
    expect(Number(body.y)+Number(body.height)).toBeLessThanOrEqual(Number(get(id).y)+Number(get(id).height)-18);
  }
});

it('does not coerce text-only or differently sized cards to match a related illustration',()=>{
  const shape = (id:string, x:number, y:number, width:number, illustrated:boolean) => {
    const d=card(id,'A description',width);
    return expandSkeleton({...d,x,y,height:100,
      cardContent:{...d.cardContent,layout:illustrated?'icon-left':'text',
        artwork:illustrated?d.cardContent.artwork:[],footer:undefined}});
  };
  const make=(otherIllustrated:boolean,width:number)=> [
    {id:'scope',type:'rectangle',x:20,y:30,width:280,height:420,children:['a','b']},
    ...shape('a',40,90,236,true),...shape('b',40,270,width,otherIllustrated),
  ] as NativeSkeleton[];
  for (const d of [make(false,236),make(true,210)]) {
    const raw=scene(d);
    const unrelated=d.map(e=>e.id==='scope'?{...e,children:undefined}:e);
    expect(layoutCardContents(raw,d,measureText,bounds)).toEqual(layoutCardContents(raw,unrelated,measureText,bounds));
  }
});

it('preserves room for labels and artwork in compact new diagrams without changing legacy layout', () => {
  const raw = card('a', 'Details', 180);
  const d = expandSkeleton({ ...raw, height:80, cardContent:{
    title:'Support', body:'Details', layout:'icon-left', artwork:raw.cardContent.artwork,
  }}) as NativeSkeleton[];
  const original = layoutCardContents(scene(d), d, measureText, bounds);
  const compact = layoutCardContents(scene(d), d, measureText, bounds, undefined, true);
  expect(compact.find(e=>e.id==='a')?.height).toBe(80);
  expect(Number(original.find(e=>e.id==='a')?.height)).toBeGreaterThan(80);
  expect(compact.find(e=>e.text==='Support')?.width).toBeGreaterThan(100);
  expect(compact.map(e=>e.id)).toEqual(original.map(e=>e.id));
});


it('auto-widens ultra-narrow composite cards instead of throwing a layout error', () => {
  const raw = card('narrow', '简短说明', 80);
  const d = expandSkeleton({ ...raw, cardContent: { ...raw.cardContent, layout: 'icon-left' } }) as NativeSkeleton[];
  const after = layoutCardContents(scene(d), d, measureText, bounds);
  expect(Number(after.find(e => e.id === 'narrow')?.width)).toBeGreaterThan(80);
  expect(Number(after.find(e => e.id === 'narrow__card_body')?.width)).toBeGreaterThanOrEqual(64);
});
