import type {DesignLibraryItem} from '../library/metadata';
import {normalizeLibraryName as norm} from '../library/metadata';
import {selectSubjectMaterials} from '../library/subjectMaterials';
import {matchesSubjectQuery} from '../library/subjectQuery';
import {exactEcosystemMaterial,materialEcosystem} from '../library/productScope';
import type {CompositionPlan,CompositionSubject} from './plan';

/** Match the chosen pictured object, not the business module's name. Broad
 * library search terms remain discovery aids rather than identity aliases. */
export function depictionMaterials(subject:CompositionSubject,pool:DesignLibraryItem[],prompt:string,ecosystemPrompt=prompt){
  if(!subject.depiction.object||subject.depiction.source==='draw')return [];
  const product=exactEcosystemMaterial(subject.identity||subject.name,pool,ecosystemPrompt);
  if(product)return [product];
  if(subject.identity)return selectSubjectMaterials({groupId:subject.id,name:subject.name,kind:'object',family:'',
    depiction:subject.depiction.description,queries:subject.depiction.queries,identity:subject.identity},pool,prompt);
  if(subject.kind==='resource'){
    const named=pool.filter(item=>[item.name,...item.aliases||[]].some(term=>norm(term)===norm(subject.name)));
    if(named.length)return named.slice(0,3);
  }
  const queries=[subject.depiction.concept,subject.depiction.object,...subject.depiction.queries].filter((q):q is string=>!!q);
  const exact=new Set(queries.map(norm)),concept=norm(subject.depiction.concept||'');
  const parent=subject.depiction.concept||subject.depiction.object;
  const bases=[...new Set(pool.flatMap(item=>[item.name,...item.aliases||[]])
    .filter(term=>matchesSubjectQuery(parent,term)).map(norm))];
  const scored=pool.map((item,index)=>{
    const terms=[item.name,...item.aliases||[]];
    // A pictured category can be more specific than its shared outline:
    // "document database" must not disappear behind "database cylinder".
    const refined=terms.some(term=>norm(term)===norm(subject.name)
      &&bases.some(base=>norm(term).lastIndexOf(base)>0&&matchesSubjectQuery(term,base)));
    const base=Math.max(0,...terms.map(term=>{
      const key=norm(term);
      if(concept&&key===concept)return 100;
      if(key===norm(subject.depiction.object))return 90;
      return matchesSubjectQuery(subject.depiction.concept||subject.depiction.object,term)?70:0;
    }));
    const fallback=Math.max(0,...terms.map(term=>norm(term)===norm(subject.name)?80:exact.has(norm(term))?60:0));
    return {item,index,base,fallback,refined};
  });
  const hasRefined=scored.some(v=>v.refined),hasBase=scored.some(v=>v.base>0);
  return scored.map(v=>({...v,score:hasRefined?Number(v.refined)*110:hasBase?v.base:v.fallback})).filter(v=>v.score>0)
    .sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,3).map(v=>v.item);
}
export function compositionMaterials(plan:CompositionPlan,pool:DesignLibraryItem[],prompt:string,ecosystemPrompt=prompt){
  return new Map(plan.subjects.map(s=>[s.id,depictionMaterials(s,pool,prompt,ecosystemPrompt)]));
}

/** An explicitly illustrated subject can leave the redundant object field empty.
 * Fill it only when the subject's identity resolves to one enabled illustration. */
export function completeStockDepictions(plan:CompositionPlan,pool:DesignLibraryItem[],prompt:string){
  return {...plan,subjects:plan.subjects.map(subject=>{
    if(subject.presentation!=='illustration'||subject.depiction.object.trim()||subject.depiction.source==='draw')return subject;
    const label=subject.identity||subject.name;
    const product=exactEcosystemMaterial(label,pool,prompt);
    const generic=subject.identity?[]:pool.filter(item=>!materialEcosystem(item)
      &&[item.name,...item.aliases||[]].some(term=>norm(term)===norm(label)));
    const stock=product||(generic.length===1?generic[0]:undefined);
    return stock?{...subject,depiction:{...subject.depiction,object:stock.name}}:subject;
  })};
}

/** Curated aliases describe supported graphic uses, without selecting the
 * vendor as a deployment dependency. Named product identity remains separate. */
export function compositionMaterialContext(subject:CompositionSubject,item:DesignLibraryItem){
  const queries=[subject.name,subject.depiction.object,subject.depiction.concept,...subject.depiction.queries].filter(Boolean).map(q=>norm(q!));
  return {...item,depictionMatch:{matchedAliases:(item.aliases||[]).filter(alias=>queries.includes(norm(alias))),
    requestedIdentity:subject.identity||''}};
}

/** Resolve an unambiguous exact identity before asking an artist to invent
 * another version. Multiple choices and approximate shapes remain AI tasks. */
export function exactCompositionMaterial(subject:CompositionSubject,items:DesignLibraryItem[],prompt=''){
  if(subject.depiction.source==='draw'||items.length!==1)return;
  const product=exactEcosystemMaterial(subject.identity||subject.name,items,prompt);
  if(product)return product;
  const concept=subject.depiction.concept;
  const specific=concept&&norm(subject.name).lastIndexOf(norm(concept))>0&&matchesSubjectQuery(subject.name,concept);
  const names=(specific?[subject.name]:[subject.name,subject.depiction.object,concept]).filter(Boolean).map(n=>norm(n!));
  return [items[0].name,...items[0].aliases||[]].some(name=>names.includes(norm(name)))?items[0]:undefined;
}
