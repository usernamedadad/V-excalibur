import { describe, expect, it } from 'vitest';
import { applySceneStyle, protectedStyleIds, reconcileStyleDecorations } from './apply';
import { decorationOwner, isStyleDecoration, sceneStyle, STYLE_FIELDS, styleMetadata, unstyleElements, type StyleElement } from './metadata';
import { SCENE_STYLES } from './profiles';

const box = (id: string, extra: Record<string, unknown> = {}): StyleElement => ({ id, type: 'rectangle', x: 30, y: 40,
  width: 140, height: 90, strokeColor: '#1e1e1e', backgroundColor: '#fff9c4', fillStyle: 'solid',
  strokeWidth: 2, roughness: 1, opacity: 100, groupIds: [], angle: 0, isDeleted: false,
  version: 1, versionNonce: 4, updated: 1, ...extra });
const source = () => [box('a'), box('b', { x: 240 }), box('label', { type: 'text', text: '原始说明',
  x: 50, y: 65, width: 90, height: 30, containerId: 'a', backgroundColor: 'transparent' }),
box('arrow', { type: 'arrow', x: 180, y: 85, width: 50, height: 0, points: [[0, 0], [50, 0]],
  startBinding: { elementId: 'a', focus: 0, gap: 10 }, endBinding: { elementId: 'b', focus: 0, gap: 10 } })];
const geometry = (elements: StyleElement[]) => unstyleElements(elements).filter(e => !e.isDeleted).map(e =>
  Object.fromEntries(['id','type','x','y','width','height','angle','text','points','containerId','startBinding','endBinding'].map(key => [key, e[key]])));

describe('native scene style lifecycle', () => {
  it.each(SCENE_STYLES)('%s keeps all original geometry, text and bindings', style => {
    const original = source(), copy = structuredClone(original);
    expect(geometry(applySceneStyle(original, style))).toEqual(geometry(original));
    expect(original).toEqual(copy);
  });
  it('restores every original style field after repeated switching, without multiplying shadows', () => {
    const original = source(); let current = original;
    for (let i = 0; i < 5; i++) for (const style of SCENE_STYLES) current = applySceneStyle(current, style);
    current = applySceneStyle(current, 'comic');
    expect(current.filter(e => !e.isDeleted && isStyleDecoration(e))).toHaveLength(2);
    const restored = applySceneStyle(current, 'original').filter(e => !e.isDeleted);
    original.forEach(e => STYLE_FIELDS.forEach(key => expect(restored.find(r => r.id === e.id)?.[key]).toEqual(e[key])));
    expect(sceneStyle(restored)).toBe('original');
  });
  it('does not change versions when reapplying the same style', () => {
    const comic = applySceneStyle(source(), 'comic');
    expect(applySceneStyle(comic, 'comic')).toEqual(comic);
  });
  it('retains edited text, moved nodes and manual colors on restoration', () => {
    const comic = applySceneStyle(source(), 'comic').map(e => e.id === 'a' ? { ...e, x: 99, strokeColor: '#aabbcc' }
      : e.id === 'label' ? { ...e, text: '用户修改' } : e);
    const restored = applySceneStyle(comic, 'original');
    expect(restored.find(e => e.id === 'a')).toMatchObject({ x: 99, strokeColor: '#aabbcc' });
    expect(restored.find(e => e.id === 'label')?.text).toBe('用户修改');
  });
  it('moves and resizes the shadow with its owner without creating connections', () => {
    const comic = applySceneStyle(source(), 'comic').map(e => e.id === 'a' ? { ...e, x: 70, y: 120, width: 200 } : e);
    const updated = reconcileStyleDecorations(comic), shadow = updated.find(e => decorationOwner(e) === 'a');
    expect(shadow).toMatchObject({ x: 76, y: 127, width: 200, boundElements: null });
    expect(reconcileStyleDecorations(updated)).toEqual(updated);
  });
  it('hides orphaned shadows, restores them with their owner and never resurrects retired shadows', () => {
    const comic = applySceneStyle(source(), 'comic');
    const deleted = reconcileStyleDecorations(comic.map(e => e.id === 'a' ? { ...e, isDeleted: true } : e));
    expect(deleted.find(e => decorationOwner(e) === 'a')?.isDeleted).toBe(true);
    const revived = reconcileStyleDecorations(deleted.map(e => e.id === 'a' ? { ...e, isDeleted: false } : e));
    expect(revived.find(e => decorationOwner(e) === 'a')?.isDeleted).toBe(false);
    const plain = reconcileStyleDecorations(applySceneStyle(revived, 'original'));
    expect(plain.filter(e => !e.isDeleted && isStyleDecoration(e))).toHaveLength(0);
  });
  it('preserves library colors, images and model-drawn grouped illustrations', () => {
    const artwork = [box('library', { groupIds: ['library__instance'], backgroundColor: '#0091e2' }),
      box('image', { type: 'image' }), ...[0,1,2].map(i => box(`truck-${i}`, { groupIds: ['self-drawn-truck'], x: 20 + i * 10, width: 10, height: 10 }))];
    expect(protectedStyleIds(artwork).size).toBe(5);
    expect(applySceneStyle(artwork, 'comic')).toEqual(artwork);
  });
  it('styles the editable parts of a library template without treating its cells as cards', () => {
    const customData = { autoFlowLibrary: { instanceId: 'table', libraryItemId: 'lib-periodic-table-0' } };
    const groupIds = ['table__instance'];
    const anchor = box('table', { customData, groupIds, strokeColor: 'transparent', backgroundColor: 'transparent' });
    const cell = box('table__part_0', { customData, groupIds, fillStyle: 'hachure', roughness: 2 });
    const label = box('table__part_1', { customData, groupIds, type: 'text', text: 'H', fontSize: 24 });
    const logo = box('logo__part_0', { customData: { autoFlowLibrary: {
      instanceId: 'logo', libraryItemId: 'lib-architecture-0',
    } } });
    const original = [anchor, cell, label, logo];
    const comic = applySceneStyle(original, 'comic');
    expect(comic).toHaveLength(original.length);
    expect(comic[0]).toBe(anchor);
    expect(comic[1]).toMatchObject({ fillStyle: 'solid', roughness: 1.8, strokeWidth: 2.9, groupIds });
    expect(comic[2]).toBe(label);
    expect(comic[3]).toBe(logo);
    expect(geometry(comic)).toEqual(geometry(original));
    const pop = applySceneStyle(comic, 'pop');
    expect(pop[1]).toMatchObject({ fillStyle: 'solid', roughness: 1.35, strokeWidth: 3.6 });
    const clean = applySceneStyle(pop, 'clean');
    expect(clean[1]).toMatchObject({ fillStyle: 'solid', roughness: 0, strokeWidth: 1.7 });
    expect(sceneStyle(clean)).toBe('clean');
    const modern = applySceneStyle(clean, 'modern');
    expect(modern[1]).toMatchObject({ fillStyle: 'solid', roughness: 0, roundness: { type: 3 } });
    expect(new Set([comic, pop, clean, modern].map(items => items[1].backgroundColor)).size).toBe(4);
    const restored = applySceneStyle(modern, 'original');
    expect(restored[1]).toMatchObject({ customData, groupIds, ...Object.fromEntries(STYLE_FIELDS
      .filter(key => cell[key] !== undefined).map(key => [key, cell[key]])) });
    expect(sceneStyle(restored)).toBe('original');
  });
  it('keeps white text legible on dark cards and semantic connection colors', () => {
    const comic = applySceneStyle(source().map(e => e.id === 'a' ? { ...e, backgroundColor: '#d0ebff' }
      : e.id === 'arrow' ? { ...e, strokeColor: '#c92a2a' } : e), 'comic');
    expect(comic.find(e => e.id === 'label')?.strokeColor).toBe('#fffaf0');
    expect(comic.find(e => e.id === 'arrow')?.strokeColor).toBe('#b84938');
  });
  it('sends only unstyled primary elements to model planning', () => {
    const comic = applySceneStyle(source(), 'comic'), base = unstyleElements(comic);
    expect(base).toHaveLength(source().length);
    expect(base.some(e => styleMetadata(e) || isStyleDecoration(e))).toBe(false);
    expect(base.some(e => e.groupIds.some((g: string) => g.startsWith('vex-style-pair-')))).toBe(false);
  });
  it('redirects accidental manual arrow bindings from a shadow to the visible owner', () => {
    const comic = applySceneStyle(source(), 'comic').map(e => e.id === 'arrow'
      ? { ...e, startBinding: { ...e.startBinding, elementId: 'vex-style-shadow-a' } } : e);
    const reconciled = reconcileStyleDecorations(comic);
    expect(reconciled.find(e => e.id === 'arrow')?.startBinding.elementId).toBe('a');
    expect(reconciled.find(e => e.id === 'a')?.boundElements).toContainEqual({ id: 'arrow', type: 'arrow' });
  });
  it('keeps switching styled cards after the user groups them together', () => {
    const original = [box('one'), box('two', {x:220}), box('three', {x:410})];
    const grouped = applySceneStyle(original, 'comic').map(e => ({...e, groupIds:[...e.groupIds,'user-group']}));
    const clean = applySceneStyle(grouped, 'clean');
    expect(clean.filter(e => !e.isDeleted && !isStyleDecoration(e)).every(e => styleMetadata(e)?.style === 'clean')).toBe(true);
    expect(clean.filter(e => !e.isDeleted && isStyleDecoration(e))).toHaveLength(0);
  });
});
