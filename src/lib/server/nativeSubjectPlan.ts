import {z} from 'zod';
import {normalizeLibraryName} from '@/lib/excalidraw/library/metadata';

const text=z.string().min(1).max(500);
export const subjectSchema=z.object({name:z.string().min(1).max(120),kind:z.enum(['object','capability','resource']),depiction:text,
  queries:z.array(z.string().min(1).max(80)).max(4).default([]),
  identity:z.preprocess(v=>v===null||v===''?undefined:v,z.string().min(1).max(100).optional())}).strict();
export const subjectPlanSchema=z.object({families:z.array(z.object({name:text,treatment:z.enum(['illustrated','informational','objects']),coordination:text,
  subjects:z.array(subjectSchema).min(1).max(24)}).strict()).min(1).max(12),
  composition:z.string().min(1).max(1200),relationships:z.array(z.object({
    from:text,to:text,type:text,direction:z.string().max(80).optional()}).strict()).min(1).max(80)}).strict();
export type SubjectPlan=z.infer<typeof subjectPlanSchema>;
export function missingSubjectNames(plan:SubjectPlan){
  const names=new Set(plan.families.flatMap(f=>[f.name,...f.subjects.map(s=>s.name)]).map(normalizeLibraryName));
  return [...new Set(plan.relationships.flatMap(r=>[r.from,r.to]).filter(n=>!names.has(normalizeLibraryName(n))))];
}

/** Exact keys make omitted endpoints detectable without replacing the graph. */
export function mergeMissingSubjects(plan:SubjectPlan,missing:string[],content:string):SubjectPlan{
  const patch=z.record(z.string(),subjectSchema.omit({name:true}).extend({family:text,treatment:z.enum(['illustrated','informational','objects']),coordination:text}).strict()).parse(JSON.parse(content));
  if(Object.keys(patch).length!==missing.length||missing.some(name=>!Object.hasOwn(patch,name)))throw new Error('缺失主体补丁未逐项覆盖');
  const result=structuredClone(plan);
  for(const name of missing){
    const {family,treatment,coordination,...subject}=patch[name];
    let target=result.families.find(f=>normalizeLibraryName(f.name)===normalizeLibraryName(family));
    if(!target){target={name:family,treatment,coordination,subjects:[]};result.families.push(target);}
    target.subjects.push({name,...subject});
  }
  const parsed=subjectPlanSchema.parse(result);
  if(missingSubjectNames(parsed).length)throw new Error('主体清单仍不完整');
  return parsed;
}
