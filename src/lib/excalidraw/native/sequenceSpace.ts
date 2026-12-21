import { arrowWithPath } from './routingCandidates';
import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';

type Point = [number, number];
const pointsOf = (element: SceneElement): Point[] => (element.points as Point[] || [])
  .map(([x, y]) => [Number(element.x) + x, Number(element.y) + y]);

/** Only an explicitly titled sequence scene with multiple header-backed lifelines.
 * Preserve time rows and participants; do not infer message order or delete edges. */
export function coordinateSequenceSpace(elements: SceneElement[], title: string, preserveComposition = false): { elements: SceneElement[]; messageIds: Set<string> } {
  const messageIds = new Set<string>();
  if (!/时序|序列图|sequence/i.test(title)) return { elements, messageIds };
  // Thin rectangles are bindable lifelines. Routing their messages like
  // graph edges collapses multiple time rows onto a handful of side ports.
  const rails = new Set(elements.filter(e => e.type === 'rectangle' && !e.angle &&
    Number(e.width) > 0 && Number(e.width) <= 12 && Number(e.height) >= 80 &&
    (preserveComposition || ['dashed','dotted'].includes(String(e.strokeStyle)))).map(e => e.id));
  if (rails.size >= 2) {
    for (const arrow of elements) {
      if (arrow.type !== 'arrow' || arrow.angle) continue;
      const start = (arrow.startBinding as {elementId:string} | null)?.elementId;
      const end = (arrow.endBinding as {elementId:string} | null)?.elementId;
      if (start && end && rails.has(start) && rails.has(end)) messageIds.add(arrow.id);
    }
  }
  const lines = elements.filter(element => {
    if (element.type !== 'line' || element.angle || !['dashed', 'dotted'].includes(String(element.strokeStyle))) return false;
    const points = pointsOf(element);
    if (points.length !== 2 || Math.abs(points[0][0] - points[1][0]) > 1 || points[1][1] - points[0][1] < 80) return false;
    return elements.some(header => header.type === 'rectangle' && !header.angle
      && Math.abs(Number(header.x) + Number(header.width) / 2 - points[0][0]) < 12
      && Math.abs(Number(header.y) + Number(header.height) - points[0][1]) < 18);
  });
  if (lines.length < 2) return { elements, messageIds };
  const columns = lines.map(line => pointsOf(line)[0][0]);
  const messages = elements.filter(element => {
    if (element.type !== 'arrow' || element.angle) return false;
    const points = pointsOf(element);
    if (points.length !== 2 || Math.abs(points[0][1] - points[1][1]) > 2) return false;
    const touches = points.every(point => columns.some(x => Math.abs(x - point[0]) < 16));
    if (touches) messageIds.add(element.id);
    return touches;
  });
  if (!messages.length) return { elements, messageIds };
  const bottom = Math.max(...messages.flatMap(message => pointsOf(message).map(point => point[1]))) + 32;
  const fragments = elements.filter(element => element.type === 'rectangle' && !element.angle
    && element.strokeStyle === 'dashed' && Number(element.height) > 60
    && columns.some(x => x >= Number(element.x) && x <= Number(element.x) + Number(element.width)));
  const backgrounds = new Set(fragments.map(element => element.id));
  const lifeIds = new Set(lines.map(line => line.id));
  const ordered = [...fragments.sort((a, b) => Number(b.width) * Number(b.height) - Number(a.width) * Number(a.height)),
    ...elements.filter(element => !backgrounds.has(element.id))];
  return { messageIds, elements: ordered.map(element => {
    const copy = { ...element, index: undefined };
    if (!lifeIds.has(element.id) || pointsOf(element)[1][1] >= bottom) return copy;
    const points = element.points as Point[];
    return { ...copy, height: bottom - Number(element.y),
      points: [points[0], [points[1][0], bottom - Number(element.y)]] };
  }) };
}

// Lifelines and dashed fragment dividers sit behind headings and activation
// bars. Keep their visible segments grouped and leave every message intact.
export function clearSequenceGuides(scene: SceneElement[]) {
  const ids = new Set(scene.map(e => e.id));
  const blockers = scene.filter(e => !e.angle && !e.isDeleted && e.opacity !== 0 &&
    (e.type === 'text' || (e.type === 'rectangle' && e.backgroundColor !== 'transparent'
      && e.backgroundColor && (Number(e.width) < 36 || Number(e.height) < 96))));
  return scene.flatMap((line): SceneElement[] => {
    if (line.type !== 'line' || line.angle || line.locked || line.startBinding || line.endBinding ||
        line.startArrowhead || line.endArrowhead || (Array.isArray(line.boundElements) && line.boundElements.length)
        || !['dotted','dashed'].includes(String(line.strokeStyle))) return [line];
    const points = pointsOf(line);
    if (points.length !== 2) return [line];
    const [a,b] = points;
    const vertical = a[0] === b[0];
    if (!vertical && a[1] !== b[1]) return [line];
    const [start, end] = vertical ? [a[1], b[1]] : [a[0], b[0]];
    if (end - start < 80) return [line];
    let ranges = [[start, end]];
    for (const box of blockers) {
      const x=Number(box.x), y=Number(box.y), right=x+Number(box.width), bottom=y+Number(box.height);
      if (vertical ? a[0] <= x || a[0] >= right : a[1] <= y || a[1] >= bottom) continue;
      const lo=(vertical ? y : x)-3, hi=(vertical ? bottom : right)+3;
      if (!Number.isFinite(lo+hi) || hi <= start || lo >= end) continue;
      ranges = ranges.flatMap(([s,e]) => [[s, Math.min(lo,e)], [Math.max(hi,s), e]]).filter(([s,e])=>e-s>=5);
    }
    if (!ranges.length || ranges.length>32 || (ranges.length===1 && ranges[0][0]===start && ranges[0][1]===end)) return [line];
    if (ranges.some((_,i)=>ids.has(line.id+'__gap_'+i))) return [line];
    return ranges.map(([s,e],i) => ({
      ...line, index:undefined, id:i ? line.id+'__gap_'+i : line.id,
      groupIds:[line.id+'__guide', ...Array.isArray(line.groupIds) ? line.groupIds : []],
      x:vertical?a[0]:s, y:vertical?s:a[1], width:vertical?0:e-s, height:vertical?e-s:0,
      points:[[0,0],vertical?[0,e-s]:[e-s,0]],
    }));
  });
}

// The SDK initially connects the centers of two rectangles. On a sequence
// diagram the authored vertical offset is time, so recover it after binding.
export function restoreMessageRows(scene: SceneElement[], messages: Set<string>, changes: NativeSkeleton[]) {
  if (!messages.size) return scene;
  const map = new Map(scene.map(e => [e.id,e]));
  for (const change of changes) {
    if (!messages.has(change.id) || !change.points || !change.start || !change.end) continue;
    const a = map.get(change.start.id), b = map.get(change.end.id), arrow = map.get(change.id);
    if (!arrow || !a || !b || [a,b].some(e => e.type !== 'rectangle' || Number(e.width)>12)) continue;
    const points = change.points.map(([x,y]):Point => [x+change.x,y+change.y]);
    const last = points.length-1;
    if (last < 1 || (a===b && last<3)) continue;
    const binding = (rail: SceneElement, i:number, neighbor:number) => {
      const dx = points[neighbor][0] - points[i][0];
      const fraction = (points[i][1] - Number(rail.y))/Number(rail.height);
      if (Math.abs(dx)<1 || !(fraction>=0 && fraction<=1)) return;
      points[i][0] = Number(rail.x) + (dx>0 ? Number(rail.width)+1 : -1);
      return {elementId:rail.id,focus:(fraction*2-1)*Math.sign(dx),gap:1};
    };
    const startBinding = binding(a,0,1), endBinding = binding(b,last,last-1);
    if (!startBinding || !endBinding) continue;
    map.set(change.id,{...arrowWithPath(arrow,points),startBinding,endBinding});
    const label = scene.find(e=>e.containerId===change.id);
    if (label && last===1) map.set(label.id,{...label,
      x:(points[0][0]+points[1][0]-Number(label.width))/2,
      y:(points[0][1]+points[1][1]-Number(label.height))/2});
  }
  return scene.map(e=>map.get(e.id)!);
}
