import type { SceneElement } from './design';
import { crossesBox, pathPoints } from './pathGeometry';
import { sceneObstacles } from './pathObstacles';
import { placeRouteLabel } from './routeLabelPlacement';

type CaptionLink = { arrowId: string; captionId: string; deletedWithArrow?: boolean };
function captionLink(text: SceneElement) {
  return (text.customData as { autoFlowConnectorCaption?: CaptionLink } | undefined)?.autoFlowConnectorCaption;
}

/** Excalidraw can mutate elements in place during a gesture. Retain only the
 * small geometry snapshot needed by captions, never references to live paths. */
export function sideArrowCaptionSnapshot(scene: readonly SceneElement[]): SceneElement[] {
  return scene.filter(e => e.type === 'arrow' || captionLink(e)).map(e => ({ ...e,
    ...(Array.isArray(e.points) ? { points: (e.points as number[][]).map(p => [...p]) } : {}) }));
}

function anchor(arrow: SceneElement) {
  const points = pathPoints(arrow); if (!points || points.length < 2) return;
  const segments = points.slice(1).map((b, i) => ({ a: points[i], b, length: Math.hypot(b[0] - points[i][0], b[1] - points[i][1]) }));
  const { a, b } = segments.sort((a, b) => b.length - a.length)[0];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Native bound arrow text is always recentered by the renderer/exporter.
 * Preserve a genuinely side-placed caption as editable text, with a runtime
 * association used when its connector subsequently moves. */
export function detachSideArrowCaptions(scene: SceneElement[], eligible: ReadonlySet<string>) {
  const detached = new Set<string>();
  const result = scene.map(text => {
    if (text.type !== 'text' || !eligible.has(String(text.containerId))) return text;
    const arrow = scene.find(e => e.id === text.containerId), path = arrow && pathPoints(arrow);
    if (!path || path.slice(1).some((p, i) => crossesBox(path[i], p, { x: Number(text.x), y: Number(text.y),
      right: Number(text.x) + Number(text.width), bottom: Number(text.y) + Number(text.height) }))) return text;
    detached.add(text.id);
    return { ...text, containerId: null, groupIds: [], customData: { ...text.customData as object,
      autoFlowConnectorCaption: { arrowId: String(text.containerId), captionId: text.id } } };
  });
  return result.map(e => e.type !== 'arrow' || !eligible.has(e.id)
    || !(e.boundElements as { id: string }[] | null)?.some(b => detached.has(b.id)) ? e : { ...e,
    boundElements: (e.boundElements as { id: string; type: string }[] | null)?.filter(b => !detached.has(b.id)) || null });
}

/** Follow ordinary native editing without fighting a manually moved caption.
 * New/imported/duplicated elements are left at their saved coordinates. */
export function followSideArrowCaptions(previous: readonly SceneElement[], scene: readonly SceneElement[]): readonly SceneElement[] {
  const before = new Map(previous.map(e => [e.id, e])), current = new Map(scene.map(e => [e.id, e]));
  let changed = false;
  const result = scene.map(text => {
    const link = captionLink(text), oldText = before.get(text.id);
    if (!link || link.captionId !== text.id || !oldText) return text;
    const arrow = current.get(link.arrowId), oldArrow = before.get(link.arrowId);
    if (!arrow || !oldArrow) return text;
    const deleted = arrow.isDeleted && !oldArrow.isDeleted && !text.isDeleted;
    const restored = !arrow.isDeleted && oldArrow.isDeleted && text.isDeleted && link.deletedWithArrow;
    if (deleted || restored) {
      changed = true;
      return { ...text, isDeleted: Boolean(deleted), version: Number(text.version || 0) + 1, updated: Date.now(),
        customData: { ...text.customData as object, autoFlowConnectorCaption: { ...link, deletedWithArrow: Boolean(deleted) } } };
    }
    if (text.isDeleted || arrow.isDeleted || text.locked || oldText.locked || text.x !== oldText.x || text.y !== oldText.y
      || ['x', 'y', 'points'].every(k => JSON.stringify(arrow[k]) === JSON.stringify(oldArrow[k]))) return text;
    const path=pathPoints(arrow),oldPath=pathPoints(oldArrow);
    // SDK hydration may merely replace the relative origin with [0,0].
    // Do not re-place captions when the world-space route did not move.
    if(path&&oldPath&&path.length===oldPath.length&&path.every(([x,y],i)=>Math.abs(x-oldPath[i][0])<=1e-8&&Math.abs(y-oldPath[i][1])<=1e-8))return text;
    const center = anchor(arrow), oldCenter = anchor(oldArrow); if (!center || !oldCenter) return text;
    const proposal = { ...text, x: Number(text.x) + center[0] - oldCenter[0], y: Number(text.y) + center[1] - oldCenter[1] };
    const placed = placeRouteLabel(arrow, proposal, sceneObstacles(scene), [...scene], { beside: true });
    if (!placed || placed.x === text.x && placed.y === text.y) return text;
    changed = true;
    return { ...placed, version: Number(text.version || 0) + 1, updated: Date.now() };
  });
  return changed ? result : scene;
}
