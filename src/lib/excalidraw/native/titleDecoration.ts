import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';

const box = (e: SceneElement) => ({ x: Number(e.x), y: Number(e.y),
  right: Number(e.x) + Number(e.width), bottom: Number(e.y) + Number(e.height) });
const filled = (e: SceneElement) => typeof e.backgroundColor === 'string'
  && !['transparent', 'none'].includes(e.backgroundColor) && e.opacity !== 0;
const sameGroup = (a: SceneElement, b: SceneElement) =>
  (a.groupIds as string[] | undefined)?.some(id => (b.groupIds as string[] | undefined)?.includes(id));

/** Align a lone floating title with the measured graph. Leave left-aligned
 * headings, decorated titles, and multi-part headers exactly as authored. */
export function alignGraphTitle(scene: SceneElement[], prompt: string) {
  if (/标题.{0,12}(左|右|位置|坐标)|title.{0,12}(left|right|position)/i.test(prompt)) return scene;
  const visible = scene.filter(e => !e.isDeleted && e.opacity !== 0);
  const title = visible.reduce((a, b) => Number(a.y) < Number(b.y) ? a : b, visible[0]);
  if (!title || title.type !== 'text' || title.containerId || title.locked || title.angle || title.frameId ||
      (title.groupIds as string[])?.length || !(Number(title.fontSize) >= 26)) return scene;
  const rest = visible.filter(e => e !== title);
  if (!rest.length || rest.some(e => Number(e.y) < box(title).bottom + 10 || e.angle)) return scene;
  const left = Math.min(...rest.map(e => Number(e.x)));
  const right = Math.max(...rest.map(e => box(e).right));
  const center = (left + right) / 2;
  const x = center - Number(title.width) / 2;
  if (!Number.isFinite(x) || Math.abs(Number(title.x) - x) > (right - left) * .25
      || Number(title.x) < left + 40 || box(title).right > right - 40) return scene;
  return scene.map(e => e === title ? { ...title, x } : e);
}

/** Fit an authored header backdrop to its measured text fragment. No invented
 * titles, font shrinking, diagram reflow or conversion of highlights to badges. */
export function fitTitleDecorations(scene: SceneElement[], declarations: readonly NativeSkeleton[]): SceneElement[] {
  const source = new Map(declarations.map(e => [e.id, e]));
  const endpoints = new Set(declarations.flatMap(e => e.connection
    ? [e.connection.start.id, e.connection.end.id] : [e.start?.id, e.end?.id]).filter(Boolean));
  const lettering = scene.filter(e => e.type === 'text' && !e.containerId && !e.angle && !e.isDeleted
    && Number(e.fontSize) >= 28 && source.has(e.id));
  const headerTop = Math.min(...lettering.map(e => Number(source.get(e.id)!.y)));
  const display = lettering.filter(e => Number(source.get(e.id)!.y) <= headerTop + Number(e.fontSize) * 1.5);
  const updates = new Map<string, SceneElement>();
  for (const backdrop of scene) {
    const original = source.get(backdrop.id);
    if (!original || backdrop.type !== 'rectangle' || backdrop.angle || !filled(backdrop)
      || original.label || original.contentLayout || original.contentSlots || endpoints.has(backdrop.id)) continue;
    const before = box(original as SceneElement);
    const matches = display.filter(text => {
      const authored = source.get(text.id)!;
      if (endpoints.has(text.id) || authored.angle) return false;
      const h = Number(text.height), tx = Number(authored.x), ty = Number(authored.y);
      // Match in authored space: another layout stage may have moved the text.
      // Partial accents can use separate text fragments; leave mid-phrase
      // patches and underlines in their original form.
      return Number(original.height) >= h * .65 && Number(original.height) <= h * 1.8
        && Math.abs(ty - before.y) <= h * .45
        && tx >= before.x - 1 && tx - before.x <= Math.min(40, Number(text.fontSize))
        && Number(original.width) >= Number(text.width) * .5
        && (sameGroup(backdrop, text) || original.children?.includes(text.id)
          || Math.abs(ty - before.y) < h * .35);
    });
    if (matches.length !== 1) continue;
    const text = matches[0], authored = source.get(text.id)!, measured = box(text);
    // A backdrop containing other content is a composition, not a title swash.
    const otherContent = scene.some(e => e.id !== text.id && e.id !== backdrop.id && !e.isDeleted
      && e.opacity !== 0 && ['text', 'image', 'rectangle', 'ellipse', 'diamond'].includes(e.type)
      && box(e).x >= before.x && box(e).right <= before.right
      && box(e).y >= before.y && box(e).bottom <= before.bottom);
    if (otherContent || original.children?.some(id => id !== text.id)) continue;
    const font = Number(text.fontSize), padX = Math.max(12, font * .35), padY = Math.max(7, font * .18);
    const outlined = backdrop.strokeColor !== 'transparent' && backdrop.strokeColor !== 'none';
    let x = measured.x - padX, y = measured.y - padY;
    if (outlined) {
      const centerX = (before.x + before.right) / 2 + Number(text.x) - Number(authored.x);
      const centerY = (before.y + before.bottom) / 2 + Number(text.y) - Number(authored.y);
      x = centerX - Number(text.width) / 2 - padX;
      y = centerY - Number(text.height) / 2 - padY;
      updates.set(text.id, { ...text, x: x + padX, y: y + padY });
    }
    updates.set(backdrop.id, { ...backdrop, x, y, width: Number(text.width) + padX * 2,
      height: Number(text.height) + padY * 2 });
  }
  return scene.map(e => updates.get(e.id) ?? e);
}


/** A panel title shares the panel's inset. Measure before binding, so
 * the same positions reach SDK layout, hit testing and export. */
export function fitPanelHeadings(input:NativeSkeleton[], measure:(text:string,size:number)=>number) {
  const panels=input.filter(e=>e.type==='rectangle' && e.children?.length && !e.contentLayout &&
    !e.contentSlots && !e.label && !e.angle && Number(e.width)>=160 && Number(e.height)>=100);
  return input.map(e=>{
    if(e.type!=='text'||!e.text||e.angle||e.frameId||e.groupIds?.length||e.fontFamily===7||
        (e.textAlign && e.textAlign!=='left')||!e.fontSize||e.fontSize<16||e.text.includes('\n'))return e;
    const owner=panels.find(panel=>e.x>=panel.x && e.x-panel.x<=32 && e.y>=panel.y && e.y-panel.y<=32);
    if(!owner)return e;
    const width=measure(e.text,e.fontSize), available=owner.width!-24;
    if(width<=available && e.x+width<=owner.x+owner.width!-10)return e;
    const fontSize=Math.min(e.fontSize,Math.max(16,Math.floor(e.fontSize*available/width)));
    return measure(e.text,fontSize)<=available ? {...e,fontSize,x:owner.x+12} : e;
  });
}
