import type {SceneElement} from '../native/design';
import {z} from 'zod';
import {compositionPlanSchema,parseCompositionPlan,subjectAnchor,subjectGroup,relationElement,type CompositionPlan} from './plan';

export interface NativeCompositionDocument {
  version:1;plan:CompositionPlan;
  bindings:Array<{subjectId:string;anchorId:string;captionId?:string;elementIds:string[]}>;
  relationBindings:Array<{relationId:string;elementId:string}>;
}
export const nativeCompositionDocumentSchema=z.object({version:z.literal(1),plan:compositionPlanSchema,
  bindings:z.array(z.object({subjectId:z.string(),anchorId:z.string(),captionId:z.string().optional(),elementIds:z.array(z.string()).max(200)}).strict()).max(45),
  relationBindings:z.array(z.object({relationId:z.string(),elementId:z.string()}).strict()).max(80),
}).strict();
function remainingGrid(grid:CompositionPlan['grid'],children:string[]){
  const cells=grid?.filter(cell=>children.includes(cell.id));
  return cells?.length===children.length?cells:undefined;
}
export function compositionDocument(plan:CompositionPlan,scene:readonly SceneElement[]):NativeCompositionDocument{
  const ids=new Set(scene.filter(e=>!e.isDeleted).map(e=>e.id));
  return {version:1,plan,bindings:plan.subjects.filter(s=>ids.has(subjectAnchor(s.id))).map(s=>({
    subjectId:s.id,anchorId:subjectAnchor(s.id),...(ids.has(`nc-caption-${s.id}`)?{captionId:`nc-caption-${s.id}`}:{ }),
    elementIds:scene.filter(e=>!e.isDeleted&&Array.isArray(e.groupIds)&&e.groupIds.includes(subjectGroup(s.id))).map(e=>e.id),
  })),relationBindings:plan.relations.filter(r=>ids.has(relationElement(r.id))).map(r=>({relationId:r.id,elementId:relationElement(r.id)}))};
}

/** Actual edited geometry/text remains authoritative. Keep only still-bound
 * subjects/relations; never recreate a deleted component from an old plan. */
export function currentComposition(scene:readonly SceneElement[],saved?:NativeCompositionDocument|null):NativeCompositionDocument|null{
  const actualText=(element:SceneElement|undefined,fallback='')=>{
    if(!element)return fallback;
    const text=String(element.text??''),original=element.originalText;
    return typeof original==='string'&&original.replace(/\s/g,'')===text.replace(/\s/g,'')?original:text;
  };
  let plan=saved?.plan;
  if(!plan){
    const header=scene.find(e=>(e.customData as {nativeComposition?:unknown}|undefined)?.nativeComposition);
    const value=(header?.customData as {nativeComposition?:unknown}|undefined)?.nativeComposition;
    const parsed=compositionPlanSchema.safeParse(value);if(parsed.success)plan=parsed.data;
  }
  if(!plan)return null;
  const byId=new Map(scene.filter(e=>!e.isDeleted).map(e=>[e.id,e]));
  const present=plan.subjects.filter(s=>byId.has(subjectAnchor(s.id)));
  if(!present.length)return null;
  const next=structuredClone(plan);
  next.title=actualText(byId.get('nc-title'));
  const active=new Set(present.map(s=>s.id));
  next.subjects=present.map(s=>({...s,ownerId:s.ownerId&&active.has(s.ownerId)?s.ownerId:undefined,
    name:actualText(byId.get(`nc-caption-${s.id}`)).trim()||s.name,
    description:actualText(byId.get(`nc-description-${s.id}`))}));
  const groupMap=new Map(plan.groups.map(g=>[g.id,g]));
  const prune=(id:string,trail:Set<string>):string[]=>{
    if(active.has(id))return [id];
    const group=groupMap.get(id);if(!group||trail.has(id)||trail.size>6)return [];
    const children=group.children.flatMap(child=>prune(child,new Set([...trail,id])));
    if(!children.length)return [];
    if(group.role==='scope'&&!byId.has(subjectAnchor(id)))return children;
    groupMap.set(id,{...group,children,grid:remainingGrid(group.grid,children),
      title:group.role==='scope'?actualText(byId.get(`nc-heading-${id}`)):group.title,
      description:byId.has(`nc-note-${id}`)?actualText(byId.get(`nc-note-${id}`)):undefined});return [id];
  };
  next.roots=plan.roots.flatMap(id=>prune(id,new Set()));
  const visited=new Set<string>();
  const walk=(id:string)=>{if(visited.has(id))return;visited.add(id);groupMap.get(id)?.children.forEach(walk);};
  next.roots.forEach(walk);
  next.subjects.filter(s=>!s.ownerId&&!visited.has(s.id)).forEach(s=>next.roots.push(s.id));
  next.grid=remainingGrid(next.grid,next.roots);
  next.groups=[...groupMap.values()].filter(g=>visited.has(g.id));
  const reverse=new Map([...next.subjects,...next.groups].map(e=>[subjectAnchor(e.id),e.id]));
  next.relations=plan.relations.flatMap(r=>{
    const element=byId.get(relationElement(r.id));if(!element)return [];
    const start=(element.startBinding as {elementId?:string}|undefined)?.elementId;
    const end=(element.endBinding as {elementId?:string}|undefined)?.elementId;
    let from=start&&reverse.get(start),to=end&&reverse.get(end);if(!from||!to)return [];
    if(element.startArrowhead&&!element.endArrowhead)[from,to]=[to,from];
    const caption=byId.get(`${relationElement(r.id)}-caption`)
      ||scene.find(e=>!e.isDeleted&&e.type==='text'&&e.containerId===element.id);
    return [{...r,from,to,fromSide:from===r.from&&to===r.to?r.fromSide:undefined,toSide:from===r.from&&to===r.to?r.toSide:undefined,
      direction:element.startArrowhead&&element.endArrowhead?'both' as const:'forward' as const,
      label:actualText(caption)}];
  });
  try{parseCompositionPlan(next);}catch{return null;}
  return compositionDocument(next,scene);
}
