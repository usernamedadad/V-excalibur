type Part = Readonly<Record<string, unknown>>;
const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const bounds = (part: Part) => {
  let x=Number(part.x),y=Number(part.y),w=Number(part.width),h=Number(part.height);
  if (Array.isArray(part.points) && part.points.length) {
    const points=part.points as number[][];
    const xs=points.map(point=>Number(point[0])),ys=points.map(point=>Number(point[1]));
    x+=Math.min(...xs);y+=Math.min(...ys);w=Math.max(...xs)-Math.min(...xs);h=Math.max(...ys)-Math.min(...ys);
  }
  const angle=Number(part.angle)||0;
  const rw=Math.abs(w*Math.cos(angle))+Math.abs(h*Math.sin(angle));
  const rh=Math.abs(w*Math.sin(angle))+Math.abs(h*Math.cos(angle));
  return {x:x+(w-rw)/2,y:y+(h-rh)/2,w:rw,h:rh};
};

/** AI supplies business captions separately. Remove only external catalogue
 * names; bound text and labels inside the actual drawing keep their meaning. */
export function withoutCatalogCaptions<T extends Part>(elements: readonly T[], names: string[]): T[] {
  const terms = new Set(names.map(normalize).filter(Boolean));
  const graphics = elements.filter(part => part.type !== 'text' && !part.isDeleted && part.opacity !== 0
    && !(part.strokeColor === 'transparent' && part.backgroundColor === 'transparent'));
  if (!graphics.length || !terms.size) return [...elements];
  const remove = new Set(elements.filter(part => {
    if (part.type !== 'text' || part.containerId || part.angle || typeof part.text !== 'string' || !terms.has(normalize(part.text))) return false;
    const text = bounds(part);
    if (![text.x,text.y,text.w,text.h].every(Number.isFinite)) return false;
    // A catalogue name wholly outside every drawn part is a caption, not an
    // embedded label such as SQL in a cylinder or a wordmark inside a badge.
    return !graphics.some(graphic => {
      const shape = bounds(graphic);
      return shape.x < text.x+text.w && shape.x+shape.w > text.x && shape.y < text.y+text.h && shape.y+shape.h > text.y;
    });
  }).map(part => String(part.id)));
  return elements.filter(part => !remove.has(String(part.id))).map(part => {
    if (!Array.isArray(part.boundElements)) return part;
    return {...part,boundElements:(part.boundElements as {id:string}[]).filter(binding=>!remove.has(binding.id))};
  });
}
