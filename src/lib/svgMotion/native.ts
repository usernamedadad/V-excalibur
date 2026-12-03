import { motionEffectsSchema,type MotionTarget } from './spec';

type Element=Record<string,unknown>&{id:string;type:string};
function declaredMembers(element?:Element){
  const value=(element?.customData as {vexMotionMembers?:unknown}|undefined)?.vexMotionMembers;
  return Array.isArray(value)?value.filter((id):id is string=>typeof id==='string'):undefined;
}
const instanceOf=(element:Element)=>(element.customData as {autoFlowLibrary?:{instanceId?:string}}|undefined)?.autoFlowLibrary?.instanceId;
export function nativeMotion(element:Element) {
  const data=(element.customData as {vexMotion?:unknown}|undefined)?.vexMotion;
  if(!data)return undefined;
  const result=motionEffectsSchema.safeParse(data);
  return result.success?result.data:undefined;
}
export function nativeMotionTargets(elements:readonly Element[]):MotionTarget[] {
  return elements.filter(element=>!element.isDeleted).flatMap(element=>{
    const effects=nativeMotion(element);return effects?[{id:element.id,effects}]:[];
  }).slice(0,32);
}

export function effectiveNativeMotion(element:Element,previous?:Element) {
  if(element.motion===null)return undefined;
  if(element.motion!==undefined)return motionEffectsSchema.parse(element.motion);
  return nativeMotion(element)||(previous&&nativeMotion(previous));
}
export function assertNativeMotionReferences(elements:readonly Element[]) {
  const byId=new Map(elements.map(element=>[element.id,element]));
  const animated=elements.flatMap(element=>{
    const effects=effectiveNativeMotion(element);return effects?[{element,effects}]:[];
  });
  if(animated.length>32)throw Error('一张图最多包含 32 个动画对象');
  for(const {element,effects} of animated)for(const effect of effects){
    if(effect.type==='path'&&!['arrow','line'].includes(String(byId.get(effect.pathId)?.type)))
      throw Error(`动画 ${element.id} 引用的路径 ${effect.pathId} 不是实际连线`);
  }
}

/** Attach authored animation to native strokes so ordinary saves, undo and drafts retain it. */
export function storeNativeMotion<T extends Element>(elements:T[],changes:Iterable<Element>,base:Map<string,Element>):T[] {
  const authored=new Map([...changes].map(element=>[element.id,element]));
  return elements.map(element=>{
    const change=authored.get(element.id),old=base.get(element.id);
    const effects=effectiveNativeMotion(change||element,old);
    if(!effects&&!change?.motion&&change?.motion!==null)return element;
    const customData={...old?.customData as object,...element.customData as object};
    if(effects)Object.assign(customData,{vexMotion:effects});
    else {delete (customData as {vexMotion?:unknown}).vexMotion;delete (customData as {vexMotionMembers?:unknown}).vexMotionMembers;}
    if(effects&&change?.children){
      const members=new Set(change.children as string[]);
      for(const id of members){
        const child=authored.get(id)||base.get(id);
        const nested=Array.isArray(child?.children)?child.children:declaredMembers(child)||declaredMembers(base.get(id))||[];
        for(const reference of nested as string[])members.add(reference);
      }
      Object.assign(customData,{vexMotionMembers:[...members]});
    }
    return {...element,customData};
  });
}

/** Only real grouping/ownership and bound labels move with an animated subject. */
export function nativeMotionMembers(id:string,elements:readonly Element[]):Set<string> {
  const owner=elements.find(element=>element.id===id);
  if(!owner||owner.isDeleted)return new Set();
  // A connector emits particles; its labels and surrounding group stay still.
  if(['line','arrow'].includes(owner.type)&&nativeMotion(owner)?.some(effect=>effect.type==='path'&&effect.pathId===id))return new Set([id]);
  const declared=declaredMembers(owner);
  const members=new Set([id,...declared||[]]),alive=elements.filter(element=>!element.isDeleted);
  const instance=declared===undefined?instanceOf(owner):undefined;
  // Explicit membership and library instances take precedence over editor groups.
  for(const element of alive){
    const key=instanceOf(element);
    if(key&&(key===instance||members.has(key)))members.add(element.id);
  }
  const group=(owner.groupIds as string[]|undefined)?.[0];
  if(declared===undefined&&!instance&&group){
    const peers=alive.filter(element=>(element.groupIds as string[]|undefined)?.includes(group));
    if(!peers.some(element=>element.id!==id&&(element.groupIds as string[]|undefined)?.[0]===group&&nativeMotion(element)))
      peers.forEach(element=>members.add(element.id));
  }
  const byId=new Map(alive.map(element=>[element.id,element])),dependants=new Map<string,string[]>();
  for(const element of alive){
    const keys=[instanceOf(element),element.containerId].filter((value):value is string=>typeof value==='string');
    for(const key of keys){const ids=dependants.get(key)||[];ids.push(element.id);dependants.set(key,ids);}
  }
  for(const member of members){
    for(const reference of [...declaredMembers(byId.get(member))||[],...dependants.get(member)||[]])members.add(reference);
  }
  return new Set(alive.filter(element=>members.has(element.id)).map(element=>element.id));
}
