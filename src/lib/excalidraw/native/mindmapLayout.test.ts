import { describe, expect, it } from 'vitest';
import { layoutNativeMindmap, type MindmapLayoutState } from './mindmapLayout';
import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';

function sample() {
  const scene: SceneElement[] = [], declarations: NativeSkeleton[] = [];
  ['root', 'read', 'sort', 'use', 'review'].forEach((id, i) => {
    scene.push({ id, type: 'rectangle', x: 200, y: 200, width: 140, height: 80, opacity: 100 },
      { id: id + '-label', type: 'text', containerId: id, x: 210, y: 220, width: 100, height: 25,
        text: id, originalText: id, fontSize: 20 });
    declarations.push({ id, type: 'rectangle', x: 200, y: 200, width: 140, height: 80, label: { text: id } });
    if (i) {
      scene.push({ id: 'edge-' + id, type: 'arrow', x: 0, y: 0, points: [[0, 0], [100, 0]], endArrowhead: 'arrow' });
      declarations.push({ id: 'edge-' + id, type: 'arrow', x: 0, y: 0,
        connection: { start: { id: 'root', side: 'right' }, end: { id, side: 'left' } } } as NativeSkeleton);
    }
  });
  return { scene, declarations };
}
const measure = (e: SceneElement, width: number) => ({ ...e, width: Math.min(width, String(e.text).length * Number(e.fontSize) * .6), height: Number(e.fontSize) * 1.25 });
describe('native concept-tree composition', () => {
  it('keeps displayed branches when a separate child subtree arrives before its parent connection', () => {
    const { scene, declarations } = sample();
    const state: MindmapLayoutState = { branchSides: new Map() };
    const nodes = declarations.filter(d => d.type !== 'arrow');
    const early = [...nodes, ...declarations.filter(d => ['edge-read', 'edge-sort'].includes(d.id))];
    const partial = scene.filter(e => !['edge-use', 'edge-review'].includes(e.id));
    const before = layoutNativeMindmap(partial, early, 'mind map', measure, { partial: true, state });
    const leafEdge = { id: 'use-review', type: 'arrow', x: 0, y: 0,
      connection: { start: { id: 'use' }, end: { id: 'review' } } } as NativeSkeleton;
    const withSubtree = [...early, leafEdge];
    const during = layoutNativeMindmap([...partial, { id: 'use-review', type: 'arrow' }], withSubtree,
      'mind map', measure, { partial: true, state });
    expect(during).toEqual(before);
    const connected = [...withSubtree, declarations.find(d => d.id === 'edge-use')!];
    const grown = layoutNativeMindmap(scene.filter(e => e.id !== 'edge-review'), connected, 'mind map', measure,
      { partial: true, state });
    expect(grown.some(e => e.id === 'review')).toBe(true);
  });
  it('preserves authored positions if a branch has independent captions', () => {
    const { scene, declarations } = sample();
    scene.push({id:'note',type:'text',text:'Details',fontSize:16,x:350,y:80,width:60,height:20});
    for (const partial of [true,false]) {
      expect(layoutNativeMindmap(scene,declarations,'mind map',measure,{preserveComposition:true,partial})).toBe(scene);
    }
  });
  it('keeps a standalone annotation without reverting the streamed tree to raw coordinates', () => {
    const { scene, declarations } = sample();
    scene.push({ id: 'annotation', type: 'rectangle', x: 1100, y: 900, width: 200, height: 80 },
      { id: 'annotation-label', type: 'text', containerId: 'annotation', text: 'Review weekly', fontSize: 20, width: 100, height: 25 });
    const state: MindmapLayoutState = { branchSides: new Map() };
    const preview = layoutNativeMindmap(scene, declarations, 'mind map', measure, { partial: true, state });
    const final = layoutNativeMindmap(scene, declarations, 'mind map', measure, { state });
    expect(final.filter(e => e.id.startsWith('annotation'))).toEqual(scene.filter(e => e.id.startsWith('annotation')));
    for (const element of preview) expect(final.find(e => e.id === element.id)).toEqual(element);
    const direct = layoutNativeMindmap(scene, declarations, 'mind map', measure, { state: { branchSides: new Map() } });
    expect(direct).toEqual(final);
  });
  it('holds unconnected streamed topics and reveals measured branches without changing sides at finish', () => {
    const { scene, declarations } = sample();
    const nodes = declarations.filter(d => d.type !== 'arrow');
    const branchSides = new Map<string, number>();
    expect(layoutNativeMindmap(scene.filter(e => e.type !== 'arrow'), nodes, 'mind map', measure,
      { partial: true, branchSides })).toEqual([]);
    const partial = [...nodes, ...declarations.filter(d => ['edge-read', 'edge-sort'].includes(d.id))];
    const preview = layoutNativeMindmap(scene.filter(e => !['edge-use', 'edge-review'].includes(e.id)), partial,
      'mind map', measure, { partial: true, branchSides });
    expect(preview.some(e => ['use', 'review', 'use-label', 'review-label'].includes(e.id))).toBe(false);
    const root = preview.find(e => e.id === 'root')!;
    for (const id of ['read', 'sort']) {
      const card = preview.find(e => e.id === id)!;
      expect(Math.abs(Number(card.x) - Number(root.x))).toBeGreaterThan(140);
    }
    const grown = layoutNativeMindmap(scene, declarations, 'mind map', measure, { partial: true, branchSides });
    const final = layoutNativeMindmap(scene, declarations, 'mind map', measure, { branchSides });
    expect(grown).toEqual(final);
    const finalRoot = final.find(e => e.id === 'root')!;
    for (const id of ['read', 'sort']) expect(Math.sign(Number(final.find(e => e.id === id)!.x) - Number(finalRoot.x)))
      .toBe(Math.sign(Number(preview.find(e => e.id === id)!.x) - Number(root.x)));
  });
  it('does not mistake an unbound grouped topic label for a standalone preview heading', () => {
    const { scene, declarations } = sample();
    scene.forEach(e => {
      if (e.id === 'root' || e.id === 'root-label') e.groupIds = ['central-topic'];
      if (e.id === 'root-label') { delete e.containerId; e.fontSize = 32; }
    });
    const nodes = declarations.filter(d => d.type !== 'arrow');
    expect(layoutNativeMindmap(scene.filter(e => e.type !== 'arrow'), nodes, 'mind map', measure,
      { partial: true })).toEqual([]);
  });
  it('leaves explicitly excluded English mind maps unchanged during streaming', () => {
    const { scene, declarations } = sample();
    expect(layoutNativeMindmap(scene, declarations, 'Draw a flowchart, not a mind map', measure,
      { partial: true, state: { branchSides: new Map() } })).toBe(scene);
  });
  it('separates overlapping branches, keeps every relation and attaches curved editable edges', () => {
    const { scene, declarations } = sample();
    const result = layoutNativeMindmap(scene, declarations, '画一张知识管理思维导图', measure);
    const cards = result.filter(e => ['ellipse', 'rectangle'].includes(e.type));
    cards.forEach(a => cards.filter(b => a.id !== b.id).forEach(b => {
      expect(Number(a.x) < Number(b.x) + Number(b.width) && Number(a.x) + Number(a.width) > Number(b.x)
        && Number(a.y) < Number(b.y) + Number(b.height) && Number(a.y) + Number(a.height) > Number(b.y)).toBe(false);
    }));
    expect(result.map(e => e.id)).toEqual(scene.map(e => e.id));
    expect(result.filter(e => e.type === 'arrow').every(e => (e.points as unknown[]).length === 9 && e.endBinding)).toBe(true);
    expect(result.find(e => e.id === 'root-label')?.fontSize).toBe(32);
  });
  it('leaves pipelines and user-requested non-mindmaps intact', () => {
    const { scene, declarations } = sample();
    expect(layoutNativeMindmap(scene, declarations, 'RAG 离线索引与在线检索', measure)).toBe(scene);
    expect(layoutNativeMindmap(scene, declarations, '不要思维导图，画流程图', measure)).toBe(scene);
  });
  it('places declared concept nodes before path construction can reject overlapping endpoints', () => {
    const { scene, declarations } = sample();
    const beforePaths = scene.filter(e => e.type !== 'arrow');
    const result = layoutNativeMindmap(beforePaths, declarations, '思维导图', measure);
    expect(result).not.toBe(beforePaths);
    expect(new Set(result.filter(e => e.type !== 'text').map(e => `${e.x},${e.y}`)).size).toBe(5);
    expect(result.some(e => e.type === 'arrow')).toBe(false);
  });
  it('moves a grouped free caption with its topic and preserves English word boundaries', () => {
    const { scene, declarations } = sample();
    scene.forEach(e => {
      if (e.id === 'root' || e.id === 'root-label') e.groupIds = ['root-subject'];
      if (e.id === 'root-label') { delete e.containerId; e.text = 'Personal\nknowledge'; e.originalText = e.text; }
    });
    const result = layoutNativeMindmap(scene, declarations, 'mind map', measure);
    const root = result.find(e => e.id === 'root')!, label = result.find(e => e.id === 'root-label')!;
    expect(label.originalText).toBe('Personal knowledge');
    expect(Number(label.x)).toBeGreaterThan(Number(root.x));
    expect(Number(label.y)).toBeGreaterThan(Number(root.y));
  });
  it('does not guess a tree for missing relations or a cycle', () => {
    const { scene, declarations } = sample();
    expect(layoutNativeMindmap(scene, declarations.filter(d => d.id !== 'edge-read'), '思维导图', measure)).toBe(scene);
    declarations.push({ id: 'cycle', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'read' }, end: { id: 'root' } } } as NativeSkeleton);
    scene.push({ id: 'cycle', type: 'arrow' });
    expect(layoutNativeMindmap(scene, declarations, '思维导图', measure)).toBe(scene);
  });
  it('keeps a translucent central wash with the topic instead of stranding it in the old position', () => {
    const { scene, declarations } = sample();
    scene.push({ id: 'wash', type: 'ellipse', x: 180, y: 180, width: 180, height: 120,
      strokeColor: 'transparent', backgroundColor: '#ffefaa', opacity: 30, groupIds: ['heading'] });
    const result = layoutNativeMindmap(scene, declarations, '思维导图', measure);
    const root = result.find(e => e.id === 'root')!, wash = result.find(e => e.id === 'wash')!;
    expect(Number(wash.y) - Number(root.y)).toBe(-20);
    expect(wash.groupIds).toEqual(['autoflow-mindmap-root-root']);
    expect(root.groupIds).toContain('autoflow-mindmap-root-root');
    const label = result.find(e => e.id === 'root-label')!;
    expect(Number(label.x) + Number(label.width) / 2).toBeCloseTo(Number(root.x) + Number(root.width) / 2, 6);
    expect(Number(label.y) + Number(label.height) / 2).toBeCloseTo(Number(root.y) + Number(root.height) / 2, 6);
  });
});
