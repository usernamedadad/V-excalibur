import type {CompositionPlan} from './plan';

/** Arrange only within declared groups. Ownership, scope membership and every
 * relation stay intact; explicit/listed arrangements are left untouched. */
export function arrangeComposition(plan:CompositionPlan):CompositionPlan{
 if(plan.arrangement!=='relations')return plan;
 const next=structuredClone(plan),groups=new Map(next.groups.map(g=>[g.id,g]));
 const members=new Map<string,Set<string>>();
 function collect(id:string):Set<string>{
  if(members.has(id))return members.get(id)!;
  const children=groups.get(id)?.children||next.subjects.filter(s=>s.ownerId===id).map(s=>s.id);
  const values=new Set([id,...children.flatMap(child=>[...collect(child)])]);members.set(id,values);return values;
 }
 next.roots.forEach(collect);
 function order(ids:string[]){
  const index=new Map(ids.map((id,i)=>[id,i])),unit=new Map<string,string>();
  ids.forEach(id=>members.get(id)!.forEach(child=>unit.set(child,id)));
  const dependencies=new Map(ids.map(id=>[id,new Set<string>()]));
  for(const edge of next.relations){
   if(edge.kind!=='request'||edge.direction==='both')continue;
   const from=unit.get(edge.from),to=unit.get(edge.to);
   if(from&&to&&from!==to)dependencies.get(to)!.add(from);
  }
  const result:string[]=[],pending=new Set(ids);
  while(pending.size){
   const ready=[...pending].filter(id=>[...dependencies.get(id)!].every(from=>!pending.has(from)));
   // Keep cyclic/shared peers in the author's order rather than infer a flow.
   if(!ready.length)return ids;
   ready.sort((a,b)=>index.get(a)!-index.get(b)!);
   const id=ready[0];pending.delete(id);result.push(id);
  }
  return result;
 }
 next.groups.forEach(group=>{if(!group.grid)group.children=order(group.children);});
 if(!next.grid)next.roots=order(next.roots);
 return next;
}
