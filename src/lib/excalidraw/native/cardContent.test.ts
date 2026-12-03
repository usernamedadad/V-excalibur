import { expect, it } from 'vitest';
import { expandSkeleton } from './expandSkeleton';
import { NativeSceneDecoder } from './sceneStream';
import { NativeDesign } from './design';
import { skeletonSchema, type NativeSkeleton } from './protocol';

const source = (id = 'a') => ({ id, type: 'rectangle', x: 40, y: 80, width: 220, height: 180,
  cardContent: { title: '处理主体', body: '校验并处理请求', footer: '归属数据',
    artwork: [{ type: 'rectangle', x: 0, y: 0, width: 40, height: 48 },
      { type: 'line', x: 4, y: 12, points: [[0, 0], [28, 0]] }] } });
it('does not tint stock artwork with the card border or an implicit transparent fill', () => {
  const card = { ...source(), strokeColor: '#ced4da', cardContent: { title: '数据', artwork: [
    { type: 'library', libraryItemId: 'lib-software-architecture-1', width: 80, height: 90 },
  ] } };
  const parts = expandSkeleton(card) as NativeSkeleton[];
  const stock = parts.find(part => part.type === 'library')!;
  expect(stock).not.toHaveProperty('strokeColor');
  expect(stock).not.toHaveProperty('backgroundColor');
  expect(parts[0].strokeColor).toBe('#ced4da');
});

it('compiles complete owned content without duplicate captions or model-authored inner IDs', () => {
  const input = source(), before = structuredClone(input), expanded = expandSkeleton(input) as NativeSkeleton[];
  expanded.forEach(element => expect(() => skeletonSchema.parse(element)).not.toThrow());
  const [card] = expanded;
  expect(card.label).toBeUndefined();
  expect(card.contentLayout).toBeUndefined();
  expect(card.children).toEqual(expanded.slice(1).map(element => element.id));
  expect(card.contentSlots).toMatchObject({ title: 'a__card_title', body: 'a__card_body', footer: 'a__card_footer', layout: 'icon-top' });
  expect(expanded.filter(element => element.type === 'text').map(element => element.text))
    .toEqual(['处理主体', '校验并处理请求', '归属数据']);
  expect(input).toEqual(before);
  expect(new Set(expanded.map(element => element.id)).size).toBe(expanded.length);
});

it('preserves detailed requested text exactly while concise cards do not acquire descriptions or resources', () => {
  const detailed = { ...source(), cardContent: { title: '处理', body: '检查每一项条件。\n'.repeat(100), footer: '不能遗漏的资源信息' } };
  const expanded = expandSkeleton(detailed) as NativeSkeleton[];
  expect(expanded.find(e => e.id === 'a__card_body')?.text).toBe(detailed.cardContent.body);
  const simple = expandSkeleton({ ...source('simple'), cardContent: { title: '处理' } }) as NativeSkeleton[];
  expect(simple.filter(e => e.type === 'text').map(e => e.text)).toEqual(['处理']);
  expect(simple[0].contentSlots?.layout).toBe('text');
  expect(simple[0].contentSlots?.footer).toBeUndefined();
});

it('rejects competing caption formats, missing pictures and unknown artwork fields', () => {
  expect(() => expandSkeleton({ ...source(), label: { text: '重复说明' } })).toThrow();
  expect(() => expandSkeleton({ ...source(), children: ['not-emitted'] })).toThrow();
  expect(() => expandSkeleton({ ...source(), cardContent: { title: '处理', layout: 'icon-top' } })).toThrow();
  expect(() => expandSkeleton({ ...source(), cardContent: { title: ' ', body: 'text' } })).toThrow();
  expect(() => expandSkeleton({ ...source(), cardContent: { title: '处理', artwork: [{ type: 'image', src: 'remote' }] } })).toThrow();
});

it('streams structured cards through the existing decoder and validates library identity normally', () => {
  const text = JSON.stringify({ action: 'create', note: '图文说明', title: '主体比较', elements: [source('one'), source('two')] });
  const decoder = new NativeSceneDecoder(true), design = new NativeDesign();
  for (const char of text) decoder.feed(char).forEach(record => design.accept(record));
  decoder.feed('', true).forEach(record => design.accept(record));
  expect(() => design.assertComplete()).not.toThrow();
  expect(design.changes.get('two__card_body')?.text).toBe('校验并处理请求');
  const stock = { ...source(), cardContent: { title: '产品', artwork: [{ type: 'library', libraryItemId: 'unknown', width: 80, height: 60 }] } };
  const elements = expandSkeleton(stock) as NativeSkeleton[];
  expect(() => new NativeDesign([], [], []).accept({ type: 'upsert', elements })).toThrow('候选');
});

it('keeps structured content compatible with ordinary source regions and exact peer rows', () => {
  const decoder = new NativeSceneDecoder(true), design = new NativeDesign();
  const elements = [{ id: 'scope', type: 'rectangle', x: 0, y: 0, width: 600, height: 300,
    children: ['a', 'b'], contentRows: [['a', 'b']] }, source('a'), source('b')];
  decoder.feed(JSON.stringify({ action: 'create', note: '同类主体', title: '并列', elements }), true).forEach(record => design.accept(record));
  expect(() => design.assertComplete()).not.toThrow();
  const unarranged = new NativeDesign();
  const missingRows = elements.map(element => element.id === 'scope' ? { ...element, contentRows: undefined } : element);
  const missingDecoder = new NativeSceneDecoder(true);
  expect(() => missingDecoder.feed(JSON.stringify({ action: 'create', note: '按坐标布局', title: '并列', elements: missingRows }), true)
    .forEach(record => { unarranged.accept(record); unarranged.assertRenderable(); })).not.toThrow();
  expect(() => unarranged.assertComplete()).not.toThrow();
  expect(unarranged.changes.get('scope')?.contentRows).toBeUndefined();
  const malformed = new NativeDesign();
  const malformedParts = (expandSkeleton(source()) as NativeSkeleton[]).filter(e => e.id !== 'a__card_title');
  malformed.accept({ type: 'upsert', elements: [...malformedParts, { id: 'a__card_title', type: 'rectangle', x: 0, y: 0, width: 20, height: 20 }] });
  expect(() => malformed.assertRenderable()).toThrow('角色');
});

it('accepts mixed text and illustrated cards in one authored row without forcing the same treatment', () => {
  const decoder = new NativeSceneDecoder(true), design = new NativeDesign();
  const elements = [{id:'scope',type:'rectangle',x:0,y:0,width:600,height:400,children:['a','b'],contentRows:[['a','b']]},
    source('a'),{...source('b'),x:320,cardContent:{title:'说明',layout:'text'}}];
  decoder.feed(JSON.stringify({action:'create',note:'混合图文',title:'并列说明',elements}),true)
    .forEach(record=>{design.accept(record);design.assertRenderable();});
  expect(()=>design.assertComplete()).not.toThrow();
  expect(design.changes.get('a')?.contentSlots?.layout).toBe('icon-top');
  expect(design.changes.get('b')?.contentSlots?.layout).toBe('text');
});
