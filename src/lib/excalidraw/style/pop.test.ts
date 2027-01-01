import { describe, expect, it } from 'vitest';
import { reconcileStyleDecorations } from './apply';
import { applySceneAppearance } from './appearance';
import { decorationOwner, isStyleDecoration, unstyleElements, type StyleElement } from './metadata';
import { popTextColor, popTypography } from './pop';
import { artworkWell } from './popDecorations';

const card = (id: string, extra: Record<string, unknown> = {}): StyleElement => ({
  id, type: 'rectangle', x: 20, y: 20, width: 160, height: 100, angle: 0,
  strokeColor: '#1971c2', backgroundColor: '#d0ebff', strokeWidth: 1.5,
  roughness: 1, fillStyle: 'solid', roundness: null, groupIds: [], ...extra,
});
const source = () => [card('blue'), card('gold', { x: 240, backgroundColor: '#fff3bf' }),
  card('title', { type: 'text', x: 30, y: 35, width: 100, height: 30, fontSize: 24, fontFamily: 5,
    text: '业务节点', containerId: 'blue', strokeColor: '#1e1e1e', backgroundColor: 'transparent' }),
  card('edge', { type: 'arrow', x: 185, y: 70, width: 50, height: 0, points: [[0, 0], [50, 0]],
    strokeColor: '#c92a2a', strokeStyle: 'dashed', startBinding: { elementId: 'blue' }, endBinding: { elementId: 'gold' } })];

describe('pop sketch appearance', () => {
  it('styles a connected composite card while preserving its compact grouped illustration', () => {
    const shell = card('node', { backgroundColor: '#ffffff', groupIds: ['node-group'], boundElements: [{ id: 'flow', type: 'arrow' }] });
    const parts = [card('glyph-body', { x: 30, y: 40, width: 25, height: 25 }),
      card('glyph-panel', { x: 35, y: 45, width: 6, height: 6 }),
      card('glyph-stem', { type: 'line', x: 42, y: 30, width: 0, height: 10, points: [[0, 0], [0, 10]] })]
      .map(e => ({ ...e, groupIds: ['node-group'] }));
    const label = card('name', { type: 'text', x: 75, y: 45, width: 80, height: 20,
      text: '监测站', fontSize: 16, groupIds: ['node-group'] });
    const input = [shell, ...parts, label], result = applySceneAppearance(input, 'pop');
    expect(result.find(e => e.id === 'node')?.backgroundColor).toBe('#315bfa');
    parts.forEach(e => expect(result.find(part => part.id === e.id)).toEqual(e));
    expect(result.some(e => e.customData?.vexStyleDecoration?.kind === 'artwell')).toBe(true);
    expect(applySceneAppearance(result, 'original').filter(e => !e.isDeleted)).toMatchObject(input);
    const legacy = applySceneAppearance(parts, 'pop');
    const migrated = applySceneAppearance([shell, ...legacy, label], 'original');
    parts.forEach(e => expect(migrated.find(part => part.id === e.id)).toMatchObject(e));
    const second = input.map(e => ({ ...e, id: `${e.id}-second`, x: e.x + 240 }));
    const tombstone = card('deleted-art', { x: 140, y: 50, width: 30, height: 30, isDeleted: true, groupIds: ['node-group'] });
    const multiple = applySceneAppearance([...input, ...second, tombstone], 'pop');
    parts.forEach(e => expect(multiple.find(part => part.id === `${e.id}-second`)).toEqual(second.find(part => part.id === `${e.id}-second`)));
    expect(multiple.find(e => e.id === 'glyph-body')).toEqual(parts[0]);
  });
  it('gives neutral white nodes strong accents from their pale enclosing region', () => {
    const region=card('scope',{x:0,y:0,width:600,height:260,strokeColor:'#d0e0ee',backgroundColor:'#edf5fc'});
    const white=card('white',{x:30,y:50,strokeColor:'#697580',backgroundColor:'#ffffff'});
    const peer=card('peer',{x:260,y:50,strokeColor:'#697580',backgroundColor:'#ffffff'});
    const input=[region,white,peer],styled=applySceneAppearance(input,'pop');
    expect(styled.find(e=>e.id==='white')).toMatchObject({backgroundColor:'#315bfa',strokeColor:'#161616'});
    expect(styled.find(e=>e.id==='peer')?.backgroundColor).toBe('#315bfa');
    expect(applySceneAppearance(styled,'original').filter(e=>!e.isDeleted)).toMatchObject(input);
  });
  it('does not freeze grouped subcards that contain their own unbound labels', () => {
    const shell = card('shell', { width: 240, height: 120, groupIds: ['g'], boundElements: [{ id: 'flow', type: 'arrow' }] });
    const badges = [40, 75].flatMap((y, i) => [
      card(`badge-${i}`, { x: 40, y, width: 70, height: 20, backgroundColor: '#ffffff', groupIds: ['g'] }),
      card(`label-${i}`, { type: 'text', x: 45, y: y + 2, width: 40, height: 15, text: '状态', fontSize: 12, groupIds: ['g'] }),
    ]);
    const result = applySceneAppearance([shell, ...badges], 'pop');
    expect(result.find(e => e.id === 'badge-0')?.backgroundColor).toBe('#315bfa');
    expect(result.find(e => e.id === 'label-0')?.strokeColor).toBe('#ffffff');
  });
  it('inherits a white region outline and treats a single substantial lane node as its card', () => {
    const child=card('child',{x:30,y:25,strokeColor:'#697580',backgroundColor:'#ffffff'});
    const lane=card('lane',{x:0,y:0,width:500,height:150,backgroundColor:'#edf5fc'});
    const result=applySceneAppearance([lane,child],'pop');
    expect(result.find(e=>e.id==='lane')?.backgroundColor).toBe('#faf9f5');
    expect(result.find(e=>e.id==='child')?.backgroundColor).toBe('#315bfa');
    const white=applySceneAppearance([{...lane,backgroundColor:'#ffffff',height:300},child,{...child,id:'second',x:260}],'pop');
    expect(white.find(e=>e.id==='child')?.backgroundColor).toBe('#315bfa');
    expect(popTextColor('#8861e8')).toBe('#000000');
  });
  it('keeps negative line vertices inside the artwork light well', () => {
    const roof = card('roof', { type: 'line', x: 50, y: 70, width: 60, height: 18, points: [[0, 0], [30, -18], [60, 0]] });
    const well = artworkWell(card('owner', { width: 200, height: 150 }), [roof], new Set(['roof']));
    expect(well!.y).toBeLessThan(52);
    expect(well!.y + well!.height).toBeGreaterThan(70);
  });
  it('separates bright fills, readable lettering and hard shadows while preserving the real connection', () => {
    const original = source(), styled = applySceneAppearance(original, 'pop');
    expect(styled.find(e => e.id === 'blue')).toMatchObject({ backgroundColor: '#315bfa', strokeColor: '#161616', roughness: .65 });
    expect(styled.find(e => e.id === 'gold')?.backgroundColor).toBe('#ffcf24');
    expect(styled.find(e => e.id === 'title')).toMatchObject({ strokeColor: '#ffffff', fontFamily: 5, fontSize: 24 });
    expect(styled.find(e => e.id === 'edge')).toMatchObject({ points: original[3].points, startBinding: original[3].startBinding,
      endBinding: original[3].endBinding, strokeColor: '#d8371f', strokeStyle: 'dashed' });
    expect(styled.find(e => decorationOwner(e) === 'blue')).toMatchObject({ x: 25, y: 26, boundElements: null });
    expect(applySceneAppearance(styled, 'pop')).toEqual(styled);
  });
  it('uses a small light artwork well inside a strong card and quiet enclosing region', () => {
    const input = [card('region', { x: 0, y: 0, width: 500, height: 200 }), ...source(),
      card('brand', { x: 30, y: 75, width: 30, height: 30, groupIds: ['brand__instance'] })];
    const styled = applySceneAppearance(input, 'pop');
    expect(styled.find(e => e.id === 'region')).toMatchObject({ backgroundColor: '#faf9f5', strokeWidth: 1.5 });
    expect(styled.some(e => decorationOwner(e) === 'region')).toBe(false);
    expect(styled.find(e => e.id === 'blue')?.backgroundColor).toBe('#315bfa');
    expect(styled.find(e => e.customData?.vexStyleDecoration?.kind === 'artwell')).toMatchObject({ backgroundColor: '#fffef8' });
    expect(styled.find(e => e.id === 'brand')).toEqual(input.at(-1));
  });
  it('gives the main title a measured editable accent and restores it without changing the source text', () => {
    const title = { ...source()[2], id: 'main', x: 0, y: -70, width: 400, height: 50, fontSize: 40, text: '系统架构', containerId: null };
    const result = applySceneAppearance([title, ...source()], 'pop');
    const accent = result.find(e => e.customData?.vexStyleDecoration?.kind === 'title-accent');
    expect(accent?.backgroundColor).toBe('#ffcf24');
    expect(accent!.width).toBeLessThan(title.width);
    expect(result.find(e => e.id === 'main')?.text).toBe(title.text);
    expect(applySceneAppearance(result, 'original').filter(e => !e.isDeleted)).toHaveLength(source().length + 1);
  });
  it('moves title accents and artwork wells with native edits and hides them with their owners', () => {
    const title = { ...source()[2], id: 'main', x: 0, y: -70, fontSize: 40, containerId: null };
    const art = card('brand', { x: 30, y: 75, width: 30, height: 30, groupIds: ['brand__instance'] });
    const initial = applySceneAppearance([title, ...source(), art], 'pop');
    const accent = initial.find(e => e.customData?.vexStyleDecoration?.kind === 'title-accent')!;
    const well = initial.find(e => e.customData?.vexStyleDecoration?.kind === 'artwell')!;
    const moved = reconcileStyleDecorations(initial.map(e => ['main', 'blue', 'brand'].includes(e.id) ? { ...e, x: e.x + 10 } : e));
    expect(moved.find(e => e.id === accent.id)?.x).toBe(accent.x + 10);
    expect(moved.find(e => e.id === well.id)?.x).toBe(well.x + 10);
    expect(reconcileStyleDecorations(moved)).toEqual(moved);
    const hidden = reconcileStyleDecorations(moved.map(e => ['main', 'blue'].includes(e.id) ? { ...e, isDeleted: true } : e));
    expect(hidden.find(e => e.id === accent.id)?.isDeleted).toBe(true);
    expect(hidden.find(e => e.id === well.id)?.isDeleted).toBe(true);
    const restored = reconcileStyleDecorations(hidden.map(e => ['main', 'blue'].includes(e.id) ? { ...e, isDeleted: false } : e));
    expect(restored.find(e => e.id === accent.id)?.isDeleted).toBe(false);
    expect(restored.find(e => e.id === well.id)?.isDeleted).toBe(false);
  });
  it('recovers a pale fill color from its colored outline instead of bleaching it to neutral', () => {
    const styled = applySceneAppearance([card('pale', { backgroundColor: '#f1f6ff' })], 'pop');
    expect(styled.find(e => e.id === 'pale')?.backgroundColor).toBe('#315bfa');
  });
  it('follows native movement, survives JSON reload and reverses without extra shadows or corner changes', () => {
    const original = source();
    let styled = applySceneAppearance(original, 'pop', 'rounded');
    styled = reconcileStyleDecorations(styled.map(e => e.id === 'blue' ? { ...e, x: 60, width: 180 } : e));
    expect(styled.find(e => decorationOwner(e) === 'blue')).toMatchObject({ x: 65, y: 26, width: 180 });
    styled = applySceneAppearance(JSON.parse(JSON.stringify(styled)), 'comic', 'rounded');
    expect(styled.filter(e => !e.isDeleted && isStyleDecoration(e))).toHaveLength(2);
    expect(styled.find(e => decorationOwner(e) === 'blue')).toMatchObject({ x: 66, y: 27 });
    const restored = applySceneAppearance(styled, 'original', 'original').filter(e => !e.isDeleted);
    expect(restored).toHaveLength(original.length);
    expect(restored[0]).toMatchObject({ x: 60, width: 180, roundness: null, backgroundColor: '#d0ebff' });
    expect(unstyleElements(restored).find(e => e.id === 'title')?.fontFamily).toBe(5);
  });
  it('does not pretend to bold Chinese glyphs or small captions', () => {
    expect(popTypography({ ...source()[2], fontSize: 44 })).toEqual({});
    expect(popTextColor('#ffcf24')).toBe('#161616');
    expect(popTextColor('#315bfa')).toBe('#ffffff');
    expect(popTextColor('#ff603b')).toBe('#161616');
  });
  it('does not stack heavy shadows on small labels inside a card', () => {
    const styled = applySceneAppearance([card('outer'), card('badge', { x: 35, y: 80, width: 100, height: 22 })], 'pop');
    expect(styled.find(e => e.id === 'badge')?.strokeWidth).toBe(1.5);
    expect(styled.filter(e => !e.isDeleted && isStyleDecoration(e))).toHaveLength(1);
    expect(styled.some(e => decorationOwner(e) === 'badge')).toBe(false);
  });
});

describe.each(['comic', 'pop'] as const)('%s visual hierarchy', style => {
  it('keeps muted cells distinct from active cells and gives neither cells nor regions hard shadows', () => {
    const panel = card('panel', { x: 0, y: 0, width: 640, height: 180, backgroundColor: '#f8fafc' });
    const active = card('active', { width: 84, height: 62, strokeColor: '#2563eb', backgroundColor: '#dbeafe' });
    const excluded = { ...active, x: 108, id: 'excluded', strokeColor: '#94a3b8', backgroundColor: '#f1f5f9', strokeStyle: 'dashed' };
    const key = { ...excluded, id: 'legend', x: 220, width: 24, height: 20 };
    const result = applySceneAppearance([panel, active, excluded, key, card('main', { x: 300 })], style);
    const fill = (id: string) => result.find(e => e.id === id)?.backgroundColor;
    expect(fill('excluded')).not.toBe(fill('active'));
    expect(fill('legend')).toBe(fill('excluded'));
    expect(result.filter(isStyleDecoration).map(decorationOwner)).toEqual(['main']);
  });

  it('keeps six branch colors distinct and resolves bound labels before overlapping frames', () => {
    const cards = ['#d0bfff', '#99e9f2', '#ffec99', '#b2f2bb', '#a5d8ff', '#ffd8a8']
      .map((backgroundColor, i) => card(String(i), { x: i * 200, backgroundColor }));
    const label = { ...source()[2], id: 'bound', containerId: '4', x: 795, width: 172 };
    const result = applySceneAppearance([...cards, label], style);
    const fills = result.filter(e => e.type === 'rectangle' && !isStyleDecoration(e)).map(e => e.backgroundColor);
    expect(new Set(fills).size).toBe(6);
    expect(result.find(e => e.id === 'bound')?.strokeColor).toBe(style === 'pop' ? '#ffffff' : '#fffaf0');
  });

  it('leaves transparent paths, illustration shadows and outer groups intact across switches', () => {
    const path = card('path', { type: 'line', strokeColor: 'transparent', backgroundColor: 'transparent' });
    const shade = card('shade', { x: 260, type: 'ellipse', strokeColor: 'transparent', opacity: 65 });
    const node = card('node', { groupIds: ['original-group'] });
    const result = applySceneAppearance([path, shade, node], style);
    expect(result.find(e => e.id === 'path')?.strokeColor).toBe('transparent');
    expect(result.find(e => e.id === 'shade')).toMatchObject(shade);
    expect(result.find(e => e.id === 'node')?.groupIds.at(-1)).toBe('original-group');
    expect(result.filter(isStyleDecoration).map(decorationOwner)).toEqual(['node']);
    expect(applySceneAppearance(result, 'original').filter(e => !e.isDeleted)).toMatchObject([path, shade, node]);
  });
});
