import type {DesignLibraryItem} from './metadata';
import {normalizeLibraryName} from './metadata';
import {matchesLibraryTerm} from './matchTerm';
import {matchesSubjectQuery} from './subjectQuery';
import type {NativeSkeleton} from '../native/protocol';
import {NativeSceneFailure} from '../native/failure';

export interface MaterialSubject {
  groupId:string;name:string;kind:'object'|'capability'|'resource';depiction:string;
  queries:string[];identity?:string;informational?:boolean;family:string;
}
export interface SubjectMaterialChoice extends MaterialSubject {items:DesignLibraryItem[]}
const canonical=(item:DesignLibraryItem)=>[item.name,...item.aliases||[]];
const matches=(query:string,terms:string[])=>terms.some(t=>matchesLibraryTerm(query,normalizeLibraryName(t)));
const capability=/(?:服务|模块|中心|管理|业务|处理|service|module|management)$/i;
const roleNames=(name:string)=>[name,name.replace(capability,'').trim()].map(normalizeLibraryName).filter(Boolean);

function identityMatches(subject:MaterialSubject,item:DesignLibraryItem,prompt:string){
  const identity=subject.identity!;
  if(!matches(identity,canonical(item))&&!matches(item.name,[identity]))return false;
  const words=identity.split(/[\s.-]+/).filter(w=>w.length>=3&&!/^(?:microsoft|amazon|google|cloud|aws|browser|database|service|model|image|container|notebook|workflow|workflows)$/i.test(w));
  return matches(prompt,[identity,...words]);
}

/** Search the requested depiction, never the entire drawing's nearby nouns.
 * A business capability may reuse a named business symbol, but a generic office
 * object does not acquire that identity merely because a planner queried it. */
export function selectSubjectMaterials(subject:MaterialSubject,pool:DesignLibraryItem[],prompt:string):DesignLibraryItem[]{
  if(subject.informational)return [];
  if(subject.identity){
    const identity=normalizeLibraryName(subject.identity);
    const matches=pool.filter(item=>identityMatches(subject,item,prompt));
    const exact=matches.filter(item=>canonical(item).some(term=>normalizeLibraryName(term)===identity));
    return (exact.length?exact:matches).slice(0,3);
  }
  const roles=roleNames(subject.name),business=subject.kind==='capability'||capability.test(subject.name);
  const scored=pool.flatMap((item,index)=>{
    if(business&&!canonical(item).some(t=>roles.includes(normalizeLibraryName(t))))return [];
    // Broad UI search categories and whole-scene admission terms are not
    // identities. Match the depicted object, not a modifier in its query.
    const terms=canonical(item);
    if(subject.kind==='resource'&&!terms.some(term=>matchesSubjectQuery(subject.name,term)))return [];
    if(!subject.queries.some(query=>terms.some(term=>matchesSubjectQuery(query,term))))return [];
    const exact=canonical(item).some(t=>subject.queries.some(q=>normalizeLibraryName(q)===normalizeLibraryName(t)));
    return [{item,index,score:Number(exact)*10+Number(canonical(item).some(t=>roles.includes(normalizeLibraryName(t))))*20}];
  });
  return scored.sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,3).map(v=>v.item);
}

/** The grouping ID is a semantic assignment as well as editable ownership.
 * It cannot license borrowing another subject's eligible stock. */
export function assertSubjectMaterials(elements:readonly NativeSkeleton[],choices:readonly SubjectMaterialChoice[]){
  const byGroup=new Map(choices.map(c=>[c.groupId,c]));
  for(const icon of elements.filter(e=>e.type==='library')){
    const diagnostic={stage:'material' as const,code:'library-identity-mismatch',elementId:icon.id,libraryItemId:icon.libraryItemId};
    const choice=icon.groupIds?.map(g=>byGroup.get(g)).find(Boolean);
    if(!choice)throw new NativeSceneFailure(`素材 ${icon.id} 未声明其实际主体。groupIds 须包含对应的主体 groupId；不能用标题给任意素材改身份。`,diagnostic);
    if(!choice.items.some(i=>i.libraryItemId===icon.libraryItemId)){
      throw new NativeSceneFailure(`素材 ${icon.id} 不属于「${choice.name}」的可用图案。保留主体与关系，使用该主体提供的确切素材，或自绘 ${choice.depiction}；不得从其他主体借图、把办公物品改名充当业务。`,diagnostic);
    }
  }
}
