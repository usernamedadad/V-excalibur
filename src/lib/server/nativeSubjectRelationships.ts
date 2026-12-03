import type {SubjectPlan} from './nativeSubjectPlan';
import {preservesExactRelations} from '@/lib/excalidraw/native/regionRelations';
import {normalizeLibraryName as norm} from '@/lib/excalidraw/library/metadata';

type Relation=SubjectPlan['relationships'][number];
export type DrawingSubjectRelation=Relation&{members?:string[]};
const separate=/(?:每个|每一|各个|所有|全部|各).{0,22}(?:直接连接|直连|独立连线|分别连接|逐条)|(?:逐条|分别).{0,12}(?:连接|连线)|individual\s+(?:edges|connections)|each.{0,20}direct/i;

/** Share only identical, complete outgoing dependencies to a resource. The
 * member list expands back to exactly the original relations; partial fans,
 * ownership, peer calls and explicitly separate connections remain intact. */
export function coordinateSubjectRelationships(plan:SubjectPlan,prompt:string):DrawingSubjectRelation[]{
  if(preservesExactRelations(prompt)||separate.test(prompt))return plan.relationships;
  const resources=new Set(plan.families.flatMap(f=>f.subjects.filter(s=>s.kind==='resource').map(s=>norm(s.name))));
  const replaced=new Map<number,DrawingSubjectRelation>(),removed=new Set<number>();
  for(const family of plan.families){
    const members=family.subjects.map(s=>s.name),names=new Set(members.map(norm));
    if(members.length<2||names.size!==members.length||family.subjects.some(s=>s.kind!=='capability')||names.has(norm(family.name)))continue;
    const groups=new Map<string,number[]>();
    plan.relationships.forEach((r,index)=>{
      if(!names.has(norm(r.from))||names.has(norm(r.to))||!resources.has(norm(r.to)))return;
      const key=JSON.stringify([r.to,r.type,r.direction]);
      groups.set(key,[...groups.get(key)||[],index]);
    });
    for(const indices of groups.values()){
      const sources=indices.map(i=>plan.relationships[i].from);
      if(indices.length!==members.length||new Set(sources.map(norm)).size!==members.length)continue;
      const first=indices[0];
      replaced.set(first,{...plan.relationships[first],from:family.name,members:sources});
      indices.slice(1).forEach(i=>removed.add(i));
    }
  }
  return plan.relationships.flatMap((r,i)=>removed.has(i)?[]:[replaced.get(i)||r]);
}
