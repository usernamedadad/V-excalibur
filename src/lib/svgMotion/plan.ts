import type {MotionEffect,MotionEffects,MotionTarget} from './spec';
import type {MotionPath} from './svg';

export type MotionScope=MotionTarget&{members:Set<string>;emitter?:boolean};
export type MotionBounds=readonly [number,number,number,number];
const subset=(a:Set<string>,b:Set<string>)=>[...a].every(id=>b.has(id));
function sameEffect(a:MotionEffect,b:MotionEffect){
  const key=(effect:MotionEffect)=>[effect.type,effect.duration,effect.delay||0,effect.loop!==false,
    ...effect.type==='path'?[effect.pathId,effect.particles||4]:[effect.from,effect.to]];
  return JSON.stringify(key(a))===JSON.stringify(key(b));
}

/** Preserve independent and nested animation. Resolve only the shared portion
 * of incompatible ownership; one ambiguous label must not stop both objects. */
export function resolveMotionScopes(candidates:readonly MotionScope[]){
  const merged=new Map<string,MotionScope>(),warnings=new Set<string>();
  for(const candidate of candidates.filter(target=>target.effects.length&&target.members.size)){
    const key=candidate.emitter?`emitter:${candidate.id}`:JSON.stringify([...candidate.members].sort());
    const previous=merged.get(key);
    if(!previous){merged.set(key,{...candidate,members:new Set(candidate.members),effects:[...candidate.effects]});continue;}
    for(const effect of candidate.effects){
      const existing=previous.effects.find(value=>value.type===effect.type);
      if(!existing)previous.effects.push(effect);
      else if(!sameEffect(existing,effect))warnings.add('同一对象存在冲突的动画设置，已保留一组设置');
    }
  }
  const scopes=[...merged.values()],byMember=new Map<string,MotionScope[]>();
  for(const scope of scopes.filter(target=>!target.emitter))for(const id of scope.members){
    const list=byMember.get(id)||[];list.push(scope);byMember.set(id,list);
  }
  const chains=new Map<string,MotionScope[]>();
  for(const [id,list] of byMember){
    list.sort((a,b)=>Number(b.id===id)-Number(a.id===id)||a.members.size-b.members.size||a.id.localeCompare(b.id));
    const selected:MotionScope[]=[];
    for(const scope of list){
      if(selected.every(other=>subset(scope.members,other.members)||subset(other.members,scope.members)))selected.push(scope);
      else warnings.add('部分图元的动画归属冲突，已保留其所属对象的动画');
    }
    chains.set(id,selected.sort((a,b)=>a.members.size-b.members.size));
  }
  return {scopes,chains,warnings:[...warnings]};
}

/** A conservative viewport envelope, composed in the same child-to-parent
 * order as the SVG wrappers, including scaling and translated trajectories. */
export function transformedMotionBounds(bounds:MotionBounds,center:readonly [number,number],effects:MotionEffects,path?:MotionPath):MotionBounds{
  const scale=effects.find(effect=>effect.type==='scale');
  const factors=scale?[1,scale.from,scale.to]:[1];
  const xs=factors.flatMap(value=>[(bounds[0]-center[0])*value+center[0],(bounds[2]-center[0])*value+center[0]]);
  const ys=factors.flatMap(value=>[(bounds[1]-center[1])*value+center[1],(bounds[3]-center[1])*value+center[1]]);
  const dx=path?path.points.map(point=>point[0]-center[0]):[0];
  const dy=path?path.points.map(point=>point[1]-center[1]):[0];
  return [Math.min(...xs)+Math.min(...dx),Math.min(...ys)+Math.min(...dy),
    Math.max(...xs)+Math.max(...dx),Math.max(...ys)+Math.max(...dy)];
}
