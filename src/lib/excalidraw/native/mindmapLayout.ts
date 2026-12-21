import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { mindmapTree, type MindTree } from './mindmapGraph';

export const isMindmapIntent = (intent: string) => /思维导图|心智图|\bmind\s*map\b/i.test(intent)
  && !/不[要是].{0,6}(思维导图|心智图|mind\s*map)|\b(?:not|without|instead of)\s+(?:(?:a|an|the)\s+)?mind\s*map\b/i.test(intent);

export interface MindmapLayoutState {
  root?: string;
  branchSides: Map<string, number>;
  preview?: SceneElement[];
}

/** A concept tree gets its own measured layout. Do not force architecture,
 * pipelines or arbitrary diagrams into the same visual structure. */
export function layoutNativeMindmap(scene: SceneElement[], declarations: readonly NativeSkeleton[], intent: string,
  measure: (e: SceneElement, width: number) => SceneElement,
  options: { preserveComposition?: boolean; partial?: boolean; branchSides?: Map<string, number>; state?: MindmapLayoutState } = {}): SceneElement[] {
  if (!isMindmapIntent(intent)) return scene;
  if (/单侧|单边|从左到右|从上到下|自上而下|left.to.right|top.to.bottom|(?:全部|所有).{0,8}(?:左侧|右侧)/i.test(intent)) return scene;
  const tree = mindmapTree(scene, declarations, options.partial || Boolean(options.state), options.state?.root);
  // A partial tree does not yet describe which captions and artwork move with it.
  if (options.preserveComposition && options.partial) return scene;
  if (!tree) return options.partial ? structuredClone(options.state?.preview
    ?? scene.filter(e => previewHeader(e, scene, declarations))) : scene;
  // Labelled concept relations need their authored caption composition.
  if (tree.edges.some(edge => declarations.some(d => d.id === edge.element.id && d.label)
    || scene.some(e => e.type === 'text' && e.containerId === edge.element.id))) return scene;
  if (options.state) options.state.root = tree.root;
  // Stream only the connected concept tree. Unrelated pending subjects must not
  // flash at raw coordinates while their relationships are still arriving.
  const ready = new Set([...tree.nodes.values()].flatMap(node => [...node.ids]));
  tree.edges.forEach(edge => ready.add(edge.element.id));
  // Moving only connected nodes would leave independent labels and artwork behind.
  if (options.preserveComposition && scene.some(e => !ready.has(e.id) && !previewHeader(e, scene, declarations))) return scene;
  const result = scene.filter(e => !options.partial || ready.has(e.id)
    || previewHeader(e, scene, declarations)).map(e => ({ ...e }));
  const byId = new Map(result.map(e => [e.id, e]));
  const simpleTopics = new Set<string>();
  const children = (id: string) => tree.edges.filter(e => e.from === id).map(e => e.to);
  const depths = new Map([[tree.root, 0]]), pending = [tree.root];
  while (pending.length) {
    const id = pending.shift()!;
    children(id).forEach(child => { depths.set(child, depths.get(id)! + 1); pending.push(child); });
  }
  tree.nodes.forEach((node, id) => {
    const shape = byId.get(id)!, labels = result.filter(e => e.type === 'text' && node.ids.has(e.id));
    // Full illustrated cards retain their internal design and readable prose.
    if (labels.length !== 1 || [...node.ids].some(member => {
      const part = byId.get(member)!;
      return member !== id && part.type !== 'text' && !topicWash(part, shape);
    })) return;
    simpleTopics.add(id);
    const label = labels[0], depth = depths.get(id)!;
    const fontSize = Math.max(Number(label.fontSize), depth === 0 ? 32 : depth === 1 ? 24 : 20);
    const originalText = String(label.originalText ?? label.text).replace(/([A-Za-z0-9])\r?\n(?=[A-Za-z0-9])/g, '$1 ').replace(/\r?\n/g, '');
    const width = Math.max(Number(shape.width), Math.min(420, [...originalText].reduce((n, c) => n + (/[\u2e80-\uffff]/u.test(c) ? 1 : .65), 0) * fontSize + (depth === 0 ? 90 : 40)));
    Object.assign(label, measure({ ...label, originalText, text: originalText, fontSize }, width - 32));
    Object.assign(shape, { width, height: Math.max(Number(shape.height), Number(label.height) + (depth === 0 ? 44 : 24)),
      roundness: { type: 3 }, strokeWidth: depth < 2 ? 2 : 1.5,
      ...(depth === 0 ? { type: 'ellipse' } : {}) });
  });
  // A small translucent wash around the central topic is decoration belonging
  // to that topic, even if the author accidentally grouped it with the heading.
  const originalRoot = tree.nodes.get(tree.root)!.element;
  const rootCenter = [Number(originalRoot.x) + Number(originalRoot.width) / 2, Number(originalRoot.y) + Number(originalRoot.height) / 2];
  const endpoints = new Set(tree.edges.flatMap(e => [e.from, e.to]));
  result.filter(e => ['rectangle', 'ellipse'].includes(e.type) && !endpoints.has(e.id) && !e.angle
    && e.backgroundColor && !['transparent', 'none'].includes(String(e.backgroundColor))
    && (e.strokeColor === 'transparent' || Number(e.opacity) <= 50)
    && !declarations.find(d => d.id === e.id)?.label && !declarations.find(d => d.id === e.id)?.children?.length
    && Number(e.x) <= rootCenter[0] && Number(e.x) + Number(e.width) >= rootCenter[0]
    && Number(e.y) <= rootCenter[1] && Number(e.y) + Number(e.height) >= rootCenter[1]
    && Number(e.width) <= Number(originalRoot.width) * 3 && Number(e.height) <= Number(originalRoot.height) * 3)
    .forEach(e => {
      const rootNode = tree.nodes.get(tree.root)!, group = `autoflow-mindmap-root-${tree.root}`;
      rootNode.ids.add(e.id); e.groupIds = [];
      rootNode.ids.forEach(id => {
        const part = byId.get(id)!;
        part.groupIds = [...new Set([...(part.groupIds as string[] || []), group])];
      });
    });
  const footprint = new Map([...tree.nodes].map(([id, node]) => {
    const shape = byId.get(id)!, parts = [...node.ids].map(member => byId.get(member)!).filter(Boolean);
    const left = Math.min(...parts.map(e => Number(e.x))), right = Math.max(...parts.map(e => Number(e.x) + Number(e.width)));
    const top = Math.min(...parts.map(e => Number(e.y))), bottom = Math.max(...parts.map(e => Number(e.y) + Number(e.height)));
    return [id, node.ids.size === 2 ? { left: 0, right: 0, vertical: Number(shape.height) }
      : { left: Math.max(0, Number(shape.x) - left), right: Math.max(0, right - Number(shape.x) - Number(shape.width)),
        vertical: Number(shape.height) + 2 * Math.max(0, Number(shape.y) - top, bottom - Number(shape.y) - Number(shape.height)) }];
  }));
  const height = new Map<string, number>();
  const subtreeHeight = (id: string): number => {
    const list = children(id), own = footprint.get(id)!.vertical;
    const size = Math.max(own, list.reduce((sum, child) => sum + subtreeHeight(child), 0) + Math.max(0, list.length - 1) * 22);
    height.set(id, size); return size;
  };
  subtreeHeight(tree.root);
  const sides: string[][] = [[], []], used = [0, 0];
  children(tree.root).forEach(id => {
    const key = `${tree.root}\0${id}`;
    const branchSides = options.state?.branchSides ?? options.branchSides;
    const side = branchSides?.get(key) ?? (used[0] <= used[1] ? 0 : 1);
    branchSides?.set(key, side);
    sides[side].push(id); used[side] += height.get(id)! + 50;
  });
  const branchSpan = (ids: string[]) => ids.reduce((sum, id) => sum + height.get(id)!, 0) + Math.max(0, ids.length - 1) * 50;
  const root = byId.get(tree.root)!, rootX = Number(root.x), contentTop = headerBottom(result, tree) + 64;
  const centerY = contentTop + Math.max(Number(root.height), ...sides.map(branchSpan)) / 2;
  const positions = new Map<string, [number, number]>([[tree.root, [rootX, centerY - Number(root.height) / 2]]]);
  const place = (id: string, parent: string, side: number, y: number) => {
    const shape = byId.get(id)!, p = byId.get(parent)!, [px] = positions.get(parent)!;
    const x = side === 0 ? px + Number(p.width) + footprint.get(parent)!.right + 90 + footprint.get(id)!.left
      : px - footprint.get(parent)!.left - 90 - footprint.get(id)!.right - Number(shape.width);
    positions.set(id, [x, y - Number(shape.height) / 2]);
    const list = children(id); let cursor = y - (list.reduce((sum, child) => sum + height.get(child)!, 0) + Math.max(0, list.length - 1) * 22) / 2;
    list.forEach(child => { place(child, id, side, cursor + height.get(child)! / 2); cursor += height.get(child)! + 22; });
  };
  sides.forEach((ids, side) => {
    let cursor = centerY - branchSpan(ids) / 2;
    ids.forEach(id => { place(id, tree.root, side, cursor + height.get(id)! / 2); cursor += height.get(id)! + 50; });
  });
  const minX = Math.min(...[...positions.values()].map(p => p[0]));
  const offsetX = Math.max(0, 48 - minX);
  tree.nodes.forEach((node, id) => {
    const shape = byId.get(id)!, [x, y] = positions.get(id)!;
    const dx = x + offsetX - Number(shape.x), dy = y - Number(shape.y);
    node.ids.forEach(member => {
      const e = byId.get(member); if (e) { e.x = Number(e.x) + dx; e.y = Number(e.y) + dy; }
    });
    result.filter(e => e.type === 'text' && simpleTopics.has(id) && node.ids.has(e.id)).forEach(label => Object.assign(label, {
      x: Number(shape.x) + (Number(shape.width) - Number(label.width)) / 2,
      y: Number(shape.y) + (Number(shape.height) - Number(label.height)) / 2,
      textAlign: 'center', verticalAlign: 'middle', autoResize: false,
    }));
  });
  tree.edges.forEach(edge => {
    const a = byId.get(edge.from)!, b = byId.get(edge.to)!, line = byId.get(edge.element.id);
    if (!line) return; // Measured nodes are placed before declarative paths exist.
    const right = Number(b.x) > Number(a.x), x = Number(a.x) + (right ? Number(a.width) + 5 : -5);
    const y = Number(a.y) + Number(a.height) / 2, endX = Number(b.x) + (right ? -5 : Number(b.width) + 5);
    const dy = Number(b.y) + Number(b.height) / 2 - y, dx = endX - x;
    const points = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8, s = 1 - t;
      return [3 * s * s * t * dx * .45 + 3 * s * t * t * dx * .55 + t ** 3 * dx, (3 * s * t * t + t ** 3) * dy];
    });
    Object.assign(line, { type: 'arrow', x, y, width: Math.abs(dx), height: Math.abs(dy), points,
      roundness: { type: 2 }, elbowed: false, strokeWidth: 2,
      startBinding: { elementId: edge.from, focus: 0, gap: 5, fixedPoint: null },
      endBinding: { elementId: edge.to, focus: 0, gap: 5, fixedPoint: null },
      startArrowhead: line.startArrowhead ?? null, endArrowhead: line.type === 'line' ? null : line.endArrowhead ?? null });
  });
  const members = new Set([...tree.nodes.values()].flatMap(n => [...n.ids]));
  const headers = result.filter(e => !members.has(e.id) && e.type === 'text' && Number(e.fontSize) >= 28 && !e.containerId);
  const left = Math.min(...[...tree.nodes.keys()].map(id => Number(byId.get(id)!.x)));
  const right = Math.max(...[...tree.nodes.keys()].map(id => Number(byId.get(id)!.x) + Number(byId.get(id)!.width)));
  headers.forEach(header => {
    const dx = (left + right - Number(header.width)) / 2 - Number(header.x);
    const groups = header.groupIds as string[] || [];
    result.filter(e => e.id === header.id || !members.has(e.id) && groups.some(g => (e.groupIds as string[] || []).includes(g)))
      .forEach(e => { e.x = Number(e.x) + dx; });
  });
  if (options.partial && options.state) options.state.preview = structuredClone(result);
  return result;
}

function headerBottom(scene: SceneElement[], tree: MindTree) {
  const members = new Set([...tree.nodes.values()].flatMap(n => [...n.ids]));
  const headers = scene.filter(e => !members.has(e.id) && e.type === 'text' && Number(e.fontSize) >= 28 && !e.containerId);
  return headers.length ? Math.max(...headers.map(e => Number(e.y) + Number(e.height))) : 0;
}

function previewHeader(e: SceneElement, scene: SceneElement[], declarations: readonly NativeSkeleton[]) {
  if (e.type !== 'text' || e.containerId || Number(e.fontSize) < 28
    || declarations.some(d => d.children?.includes(e.id))) return false;
  const groups = e.groupIds as string[] || [];
  return !scene.some(part => ['rectangle', 'ellipse', 'diamond'].includes(part.type)
    && (part.groupIds as string[] || []).some(group => groups.includes(group)));
}

function topicWash(e: SceneElement, topic: SceneElement) {
  return ['rectangle', 'ellipse'].includes(e.type) && e.backgroundColor
    && !['transparent', 'none'].includes(String(e.backgroundColor))
    && (e.strokeColor === 'transparent' || Number(e.opacity) <= 50)
    && Number(e.width) >= Number(topic.width) * .65 && Number(e.height) >= Number(topic.height) * .65;
}
