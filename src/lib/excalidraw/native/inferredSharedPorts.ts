import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
import {connectionSide} from './connection';

/** Recover an omitted portLayout only for an already elongated functional
 * component with a declared fan of at least three aligned, external peers.
 * Regions containing other cards and arbitrary sketches do not qualify. */
export function inferredSharedPorts(node: NativeSkeleton, elements: readonly SceneElement[]): 'row' | 'column' | undefined {
  if (node.type !== 'rectangle' || node.angle || node.portLayout) return;
  const width = Number(node.width), height = Number(node.height);
  const axis = width >= height * 2.5 ? 'row' : height >= width * 2.5 ? 'column' : undefined;
  if (!axis || !(width > 0 && height > 0)) return;
  const byId = new Map(elements.map(element => [element.id, element]));
  const owned = (node.children || []).map(id => byId.get(id)).filter(Boolean);
  if (owned.some(child => ['rectangle', 'frame'].includes(child!.type))) return;
  if (!node.label?.text && !owned.some(child => child!.type === 'text')) return;
  const sides = axis === 'row' ? ['top', 'bottom'] : ['left', 'right'];
  const peers = new Map<string, Set<string>>();
  for (const edge of elements) {
    const c = edge.connection as NativeSkeleton['connection'];
    if (!c || c.channels?.length) continue;
    const port = c.start.id === node.id ? c.start : c.end.id === node.id ? c.end : undefined;
    const other = c.start.id === node.id ? c.end : c.start;
    const peer = byId.get(other.id);
    if (!port || !peer || peer.angle
      || !['rectangle', 'ellipse', 'diamond'].includes(peer.type) || node.children?.includes(peer.id)) continue;
    const side=connectionSide(port,node,peer),otherSide=connectionSide(other,peer,node);
    if(!sides.includes(side)||!sides.includes(otherSide))continue;
    if (!peers.has(side)) peers.set(side, new Set());
    peers.get(side)!.add(peer.id);
  }
  const aligned = [...peers.values()].some(ids => {
    if (ids.size < 3) return false;
    const dimension = axis === 'row' ? 'height' : 'width', origin = axis === 'row' ? 'y' : 'x';
    const items = [...ids].map(id => byId.get(id)!);
    const sizes = items.map(item => Number(item[dimension]));
    const centers = items.map((item, index) => Number(item[origin]) + sizes[index] / 2);
    return [...sizes, ...centers].every(Number.isFinite) && Math.min(...sizes) > 0
      && Math.max(...centers) - Math.min(...centers) <= Math.min(...sizes) / 2;
  });
  return aligned ? axis : undefined;
}
