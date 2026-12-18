import type { NativeSkeleton } from './protocol';

// A cut moves a whole rank, including unbound captions, before the SDK builds
// any paths. Never split a card, a group or an authored path across a cut.
export function reserveCaptionSpace(input: NativeSkeleton[], width: (label: NonNullable<NativeSkeleton['label']>) => number) {
  const links = input.filter(e => e.connection);
  if (links.length < 3 || links.length > 80 || input.some(e => e.angle || e.type === 'frame' ||
      (e.type === 'line' && (!e.points?.length || (!e.groupIds?.length && !input.some(owner=>owner.children?.includes(e.id))))) ||
      (e.type === 'arrow' && !e.connection))) return input;
  // Long mixed-language captions can fit the outer box but cover artwork.
  // Wrap at grapheme/word boundaries against the actual icon column.
  let scene = alignReadingAxis(input).map(e => {
    if (!e.label || e.contentLayout !== 'icon-left' || !e.width || !e.height || e.children?.length !== 1) return e;
    const icon = input.find(child => child.id === e.children![0]);
    if (!icon?.width || icon.type !== 'library') return e;
    const available = e.width - icon.width - 36;
    const label = e.label;
    if (available < 80 || width(label) <= available) return e;
    const lines = label.text.split('\n').flatMap(line => {
      const result = [''];
      for (const token of line.match(/[a-zA-Z0-9_.-]+|./gu) ?? []) {
        const next = result.at(-1)! + token;
        if (result.at(-1) && width({...label, text:next}) > available) result.push(token.trimStart());
        else result[result.length-1] = next;
      }
      return result.map(t => t.trimEnd()).filter(Boolean);
    });
    if (lines.length * (label.fontSize ?? 20) * 1.3 > e.height - 16) return e;
    return {...e, label:{...label, text:lines.join('\n')}};
  });
  const anchors = new Set(links.flatMap(e => [e.connection!.start.id, e.connection!.end.id]));
  const shapes = input.filter(e => anchors.has(e.id));
  const top = Math.min(...shapes.map(e => e.y));
  const frames = new Set(input.filter(e => e.type === 'rectangle' &&
    (e.children?.filter(id => anchors.has(id)).length ?? 0) >= 2).map(e => e.id));
  for (const edge of links) {
    if (!edge.label || !edge.connection) continue;
    const a = scene.find(e => e.id === edge.connection!.start.id);
    const b = scene.find(e => e.id === edge.connection!.end.id);
    if (!a?.width || !b?.width || !a.height || !b.height) continue;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const gap = right.x - left.x - left.width!;
    if (gap < 0 || gap > 300) continue;
    const facing = [edge.connection.start, edge.connection.end].every(p => !p.side || ['auto', 'left', 'right'].includes(p.side));
    if (!facing || Math.abs(a.y + a.height / 2 - b.y - b.height / 2) > Math.max(a.height,b.height) * 1.6) continue;
    // Prefer a balanced two-line verb phrase to widening an entire stack
    // of panels for a single long edge. Preserve spelling and token order.
    let label = edge.label;
    const measured = width(label);
    if (measured + 32 > gap && measured > 64 && !label.text.includes('\n')) {
      const splits = [...label.text.matchAll(/ (?=\S)/gu)].slice(0,12);
      const candidates = splits.map(m => {
        const i = m.index!;
        const text = label.text.slice(0,i)+'\n'+label.text.slice(i+1);
        const span = Math.max(...text.split('\n').map(t=>width({...label,text:t})));
        return {text,span};
      }).sort((a,b)=>a.span-b.span);
      if (candidates.length && candidates[0].span < measured*.78) {
        label = {...label,text:candidates[0].text};
        scene = scene.map(e=>e.id===edge.id ? {...e,label} : e);
      }
    }
    const extra = Math.ceil(Math.min(290, width(label) + 36) - gap);
    if (extra < 5) continue;
    const cut = right.x - gap / 2;
    // A line may be local artwork with negative points. Keep the whole
    // stroke together and reject any cut across an authored wire.
    if (scene.some(e=>e.type==='line' && e.points?.some(([x])=>(e.x+x>=cut)!==(e.x>=cut)))) continue;
    // Multiple independent panels may use different column widths. Expand
    // only the continuous horizontal band containing the two endpoints.
    let lo = Math.min(a.y,b.y), hi = Math.max(a.y+a.height,b.y+b.height);
    // Keep fan-out targets on their original shared column even if the
    // whitespace between rows would otherwise form separate panels.
    const peers = new Set(links.flatMap(e => {
      const { start, end } = e.connection!;
      return start.id === left.id ? [end.id] : end.id === left.id ? [start.id] : [];
    }));
    for (const peer of scene) {
      if (!peers.has(peer.id) || Math.abs(peer.x-right.x)>2) continue;
      lo = Math.min(lo,peer.y);
      hi = Math.max(hi,peer.y+(peer.height || 0));
    }
    const blocks = scene.filter(e => !e.connection && e.type !== 'text');
    for (let pass=0; pass<blocks.length; pass++) {
      const span = blocks.filter(e => e.y < hi && e.y + (e.height || 0) > lo);
      const min = Math.min(lo,...span.map(e=>e.y)), max = Math.max(hi,...span.map(e=>e.y+(e.height||0)));
      if (min === lo && max === hi) break;
      lo = min; hi = max;
    }
    const eligible = scene.filter(e => !e.connection && e.y < hi + 28 && e.y + (e.height || 0) >= Math.max(top,lo-20));
    const split = eligible.filter(e => e.x < cut && e.x + (e.width || 0) > cut);
    if (split.some(e => !frames.has(e.id) && e.type !== 'text')) continue;
    const grow = new Set(split.filter(e => frames.has(e.id)).map(e => e.id));
    const move = new Set(eligible.filter(e => e.x + (e.type === 'text' ? (e.width ?? 0)/2 : 0) >= cut).map(e => e.id));
    if (scene.some(e=>e.children?.length && !grow.has(e.id) && !frames.has(e.id) &&
      e.children.some(id=>move.has(id)!==move.has(e.id)))) continue;
    const groups = new Set(scene.filter(e => move.has(e.id)).flatMap(e => e.groupIds || []));
    if (scene.some(e => !move.has(e.id) && e.groupIds?.some(id => groups.has(id)))) continue;
    scene = scene.map(e => !e.connection && move.has(e.id) ? { ...e, x: e.x + extra }
      : !e.connection && grow.has(e.id) ? {...e, width:e.width! + extra} : e);
  }
  return scene;
}


// Align a nearly straight run as a whole. Do not move a single endpoint
// independently of its artwork, enclosing panel or explicit waypoints.
export function alignReadingAxis(input: NativeSkeleton[]) {
  const links = input.filter(e => e.connection);
  if (links.some(e => e.connection?.channels?.length) || input.some(e => e.groupIds?.length ||
      e.children?.length || e.frameId || e.type === 'library' || e.type === 'line' || e.angle)) return input;
  const nodes = input.filter(e => !e.connection);
  const byId = new Map(nodes.map(e => [e.id, e]));
  const result = new Map(byId);
  for (const axis of ['x','y'] as const) {
    const size = axis === 'x' ? 'width' : 'height';
    const center = (e: NativeSkeleton) => e[axis] + (e[size] ?? 0)/2;
    const runs = new Map<string,Set<string>>();
    for (const link of links) {
      const a = byId.get(link.connection!.start.id), b = byId.get(link.connection!.end.id);
      if (!a?.label || !b?.label || !a[size] || !b[size] ||
          Math.abs(center(a)-center(b)) > 16) continue;
      const run = new Set([...(runs.get(a.id) ?? [a.id]), ...(runs.get(b.id) ?? [b.id])]);
      for (const id of run) runs.set(id,run);
    }
    for (const run of new Set(runs.values())) {
      if (run.size < 3) continue;
      const positions = [...run].map(id => center(byId.get(id)!)).sort((a,b) => a-b);
      if (positions.at(-1)! - positions[0] > 16) continue;
      const median = positions[Math.floor(positions.length/2)];
      const moved = [...run].map(id => {
        const node = result.get(id)!;
        return {...node, [axis]: median - node[size]! / 2};
      });
      const obstacles = [...result.values()].filter(e => !run.has(e.id));
      if (moved.some(a => [...obstacles,...moved].some(b => a.id !== b.id &&
          a.x < b.x + (b.width ?? 0) + 12 && b.x < a.x + (a.width ?? 0) + 12 &&
          a.y < b.y + (b.height ?? 0) + 12 && b.y < a.y + (a.height ?? 0) + 12))) continue;
      for (const node of moved) result.set(node.id,node);
    }
  }
  return input.map(e => result.get(e.id) ?? e);
}
