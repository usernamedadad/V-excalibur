type Element = Record<string,unknown>;
const ordinary = new Set(Array.from('©®™←↑→↓↔↕↖↗↘↙↩↪⤴⤵➡⬅⬆⬇'));
const picture = /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u;
function glyphs(text:string){
  const symbols=Array.from(text).filter(c=>picture.test(c)&&!ordinary.has(c));
  return [...new Set([...symbols,...(text.match(/[0-9#*]\uFE0F?\u20E3/gu)||[])])];
}
function fields(element:Element){
  const label=element.label as {text?:unknown}|undefined;
  return [element.text,label?.text].filter((v):v is string=>typeof v==='string');
}
/** Index native persisted bound text as well as model-authored shape labels. */
export function createPictorialTextCheck(base:readonly Element[],request:string){
  const originals=new Map(base.map(e=>[e.id,fields(e).join('\n')]));
  const byId=new Map(base.map(e=>[e.id,e]));
  const append=(id:unknown,text:string)=>originals.set(id,`${originals.get(id)||''}\n${text}`);
  for(const element of base){
    if(element.type==='text'&&element.containerId)append(element.containerId,fields(element).join('\n'));
    const bound=element.boundElements as {id?:unknown;type?:string}[]|undefined;
    for(const label of bound||[]){
      const text=label.type==='text'&&byId.get(label.id);
      if(text)append(element.id,fields(text).join('\n'));
    }
  }
  const literal=/原文|逐字|一字不改|原样保留|字面字符|这个字符|\b(?:verbatim|literal character)\b/i.test(request);
  return (elements:readonly Element[])=>elements.flatMap(element=>{
    const original=originals.get(element.id)||'';
    const found=[...new Set(fields(element).flatMap(text=>glyphs(text)))].filter(c=>!original.includes(c)&&!(literal&&request.includes(c)));
    return found.length?[{id:String(element.id),glyphs:found}]:[];
  });
}
/** Review newly authored text, never strip characters or mutate a saved scene. */
export function pictorialTextIssues(elements:readonly Element[],base:readonly Element[],request:string){
  return createPictorialTextCheck(base,request)(elements);
}

/** Gently strip newly authored decorative emoji glyphs while keeping all
 * business text, user-owned base emoji, and verbatim-requested symbols intact. */
export function stripPictorialGlyphs<T extends Element>(elements: readonly T[], base: readonly Element[], request: string): T[] {
  const issues = new Map(createPictorialTextCheck(base, request)(elements).map(issue => [issue.id, new Set(issue.glyphs)]));
  if (!issues.size) return [...elements];
  const cleanText = (text: string, remove: Set<string>): string => {
    let result = text;
    for (const glyph of remove) {
      result = result.replaceAll(glyph + '\uFE0F', '').replaceAll(glyph, '');
    }
    return result.replace(/[\uFE0F\u200D]/g, '').replace(/^[ \t]+/gm, '').replace(/[ \t]{2,}/g, ' ').trim();
  };
  return elements.map(element => {
    const remove = issues.get(String(element.id));
    if (!remove) return element;
    const next = { ...element } as Record<string, unknown>;
    if (typeof next.text === 'string') {
      const cleaned = cleanText(next.text, remove);
      if (cleaned) next.text = cleaned;
    }
    if (next.label && typeof next.label === 'object' && !Array.isArray(next.label)) {
      const label = { ...(next.label as Record<string, unknown>) };
      if (typeof label.text === 'string') {
        const cleaned = cleanText(label.text, remove);
        if (cleaned) label.text = cleaned;
      }
      next.label = label;
    }
    return next as T;
  });
}

export const nativePictorialOutputCheck = `Before closing the JSON, check all newly drawn text and labels for emoji or decorative font pictographs. A header, list item or explanatory card must not acquire emoji as a shortcut. If a picture helps, express its intended meaning with editable native artwork and keep the business text separate; otherwise use ordinary readable text and punctuation. Leave unrelated existing user content and explicitly requested verbatim characters intact. Do not add a missing icon by merely writing its emoji.`;
