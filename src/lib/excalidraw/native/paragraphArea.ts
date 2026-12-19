import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';

/** Recover a paragraph's existing text area, not a new semantic owner. Exact
 * membership wins, then an unambiguous group, then a compact enclosing box. */
export function paragraphArea(text: SceneElement, scene: SceneElement[], changes: readonly NativeSkeleton[], lineHeight: number) {
  const declared = new Map(changes.map(e => [e.id, e]));
  const candidates = scene.filter(e => e.type === 'rectangle' && !e.angle && !libraryInstanceId(e)
    && !e.isDeleted && e.opacity !== 0 && Number(e.height) >= lineHeight * 2);
  const explicit = candidates.filter(e => declared.get(e.id)?.children?.includes(text.id));
  const groups = new Set((text.groupIds as string[] || []));
  const grouped = candidates.filter(e => (e.groupIds as string[] || []).some(id => groups.has(id)));
  const inside = (e: SceneElement) => Number(text.x) >= Number(e.x) + 4 && Number(text.y) >= Number(e.y) + 4
    && Number(text.x) < Number(e.x) + Number(e.width) - 12
    && Number(text.y) + lineHeight < Number(e.y) + Number(e.height);
  const geometric = candidates.filter(inside).filter(e => !candidates.some(child => child.id !== e.id
    && Number(child.x) >= Number(e.x) && Number(child.y) >= Number(e.y)
    && Number(child.x) + Number(child.width) <= Number(e.x) + Number(e.width)
    && Number(child.y) + Number(child.height) <= Number(e.y) + Number(e.height)));
  // Artwork rectangles in the same group are not competing containers
  // unless they also enclose the caption's origin.
  const enclosing = grouped.filter(inside);
  const owners = explicit.length ? explicit : enclosing.length === 1 ? enclosing : geometric;
  const owner = [...owners].filter(inside).sort((a, b) => Number(a.width) * Number(a.height) - Number(b.width) * Number(b.height))[0];
  const source = declared.get(text.id);
  const widthOnly = source?.height == null && Number(source?.width) > 0;
  const freeHeight = (width: number, limit: number, members?: readonly string[]) => {
    const x = Number(text.x), y = Number(text.y);
    for (const other of scene) {
      if (other === owner || other.isDeleted || other.opacity === 0 || Number(other.y) <= y
        || (members?.length && !members.includes(other.id))
        || Number(other.x) >= x + width || Number(other.x) + Number(other.width) <= x) continue;
      limit = Math.min(limit, Number(other.y) - y - 4);
    }
    return limit;
  };
  if (!owner) {
    // An aligned peer distinguishes independent columns from loose labels.
    if (!widthOnly) return;
    const width = Number(source?.width), x = Number(text.x), y = Number(text.y);
    const peer = changes.some(e => e.id !== text.id && e.type === 'text' && Number(e.width) > 0
      && Math.abs(e.y - y) < lineHeight / 2 && (e.x >= x + width || e.x + Number(e.width) <= x));
    if (!peer) return;
    return {width, height: freeHeight(width, Number.MAX_SAFE_INTEGER), slack: 0};
  }
  const padding = Math.min(20, Math.max(8, Number(text.x) - Number(owner.x)));
  const width = Number(owner.x) + Number(owner.width) - padding - Number(text.x);
  let height = Number(owner.y) + Number(owner.height) - (explicit.includes(owner)?8:padding) - Number(text.y);
  if (widthOnly) height = freeHeight(Math.min(width, Number(source?.width)), height, declared.get(owner.id)?.children);
  if(width<=20 || height<lineHeight*2)return;
  // A caption may reclaim unused space above it inside an explicit panel.
  // Never displace the illustration, its neighbours, or an unowned label.
  let slack=0;
  if(explicit.includes(owner)){
    const children=new Set(declared.get(owner.id)?.children);
    const obstacles=scene.filter(e=>children.has(e.id)&&e.id!==text.id&&!e.isDeleted
      && Number(e.x)<Number(text.x)+width && Number(e.x)+Number(e.width)>Number(text.x));
    if(obstacles.every(e=>!e.angle && Number(e.y)+Number(e.height)<=Number(text.y))){
      const floor=Math.max(Number(owner.y)+padding,...obstacles.map(e=>Number(e.y)+Number(e.height)+6));
      slack=Math.max(0,Number(text.y)-floor);
    }
  }
  return {width,height,slack};
}
