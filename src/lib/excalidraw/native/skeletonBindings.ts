import type { SceneElement } from './design';

const bindable=new Set(['rectangle','ellipse','diamond','text']);
/** The SDK skeleton constructor binds only these four target types. Other
 * contacts keep their explicitly designed path as ordinary editable endpoints. */
export function convertibleBindings(source:Record<string,unknown>[],deferMissing=false) {
  const targets=new Map(source.map(element=>[String(element.id),element]));
  const deferred=new Set(source.filter(element=>deferMissing&&['arrow','line'].includes(String(element.type))
    &&['start','end'].some(side=>{
      const id=(element[side] as {id?:string}|undefined)?.id||(element[`${side}Binding`] as {elementId?:string}|undefined)?.elementId;
      return id&&!targets.has(id);
    })).map(element=>String(element.id)));
  return source.filter(element=>!deferred.has(String(element.id))
    &&!(typeof element.containerId==='string'&&deferred.has(element.containerId))).map(element=>{
    if(element.type!=='arrow' && element.type!=='line') return element;
    const value={...element};
    // The protocol can carry heads on a line, but the SDK renders heads only
    // on arrows. Preserve this explicit intent without inventing bindings.
    if(element.type==='line'&&[element.startArrowhead,element.endArrowhead]
      .some(head=>typeof head==='string'&&['arrow','triangle','dot','bar'].includes(head))){
      value.type='arrow';
      value.startArrowhead=element.startArrowhead??null;
      value.endArrowhead=element.endArrowhead??null;
    }
    if(value.type==='line' && Array.isArray(element.points) && element.points.length) {
      const points=element.points as [number,number][];
      value.width=Math.max(...points.map(point=>point[0]))-Math.min(...points.map(point=>point[0]));
      value.height=Math.max(...points.map(point=>point[1]))-Math.min(...points.map(point=>point[1]));
    }
    for(const side of ['start','end'] as const) {
      const reference=element[side] as {id?:string}|null|undefined;
      const target=reference?.id && targets.get(reference.id);
      if(!target || bindable.has(String(target.type))) continue;
      delete value[side];
      value[`${side}Binding`]=null;
    }
    return value;
  }) as SceneElement[];
}

/** Adapt native saved frames and partial measurement passes to the SDK's skeleton API. */
export function convertWithFrames(source: SceneElement[], convert: (input: SceneElement[]) => SceneElement[]) {
  if (!source.some(e => e.type === 'frame')) return convert(source);
  const originals = new Map(source.map(e => [e.id, e]));
  const members = new Set<string>();
  const result = convert(source.map(e => {
    if (e.type !== 'frame') return e;
    // Saved frames may only have inverse frameId links. Routed arrows
    // are absent during measurement and join the second conversion.
    const children = Array.isArray(e.children) ? e.children.filter(id => originals.has(id)) : [];
    children.forEach(id => members.add(id));
    return { ...e, children };
  }));
  const byId = new Map(result.map(e => [e.id, e]));
  for (const e of result) {
    const original = originals.get(e.id);
    if (!original) continue;
    if (e.type === 'frame') {
      // Zero is a valid authored origin, but triggers SDK auto-fit.
      if (original.x === 0) e.x = 0;
      if (original.y === 0) e.y = 0;
    }
    // The SDK also assigns bound arrows to a child's frame. An external
    // connection would then be clipped at the boundary.
    if (e.type === 'arrow' && e.frameId && !members.has(e.id)) {
      const outside = [e.startBinding, e.endBinding].some(binding => {
        const id = (binding as { elementId?: string } | undefined)?.elementId;
        return id && byId.get(id)?.frameId !== e.frameId;
      });
      if (outside || original.frameId === null) e.frameId = original.frameId ?? null;
    }
  }
  return result;
}
