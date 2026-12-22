import {captionOwner,deletionDependencies,type SceneElement} from './design';
import {libraryInstanceId} from '../library/catalog';
import {isStyleDecoration} from '../style/metadata';

export interface DestructiveEditDecision {
  allowed:boolean;
  requiresConfirmation:boolean;
  /** The actual meaningful net-loss IDs, including owned/cascade primitives. */
  removedIds:string[];
  /** Number of independent diagram objects affected, not raw drawing strokes. */
  count:number;
  objectIds:string[];
  clearsCanvas:boolean;
  entirePreviousDrawingRemoved:boolean;
}
export interface DestructiveEditInput {
  /** Immutable input scene of the same draft/session, not model-edited or preview state. */
  before:readonly SceneElement[];
  /** Authoritative IDs that actually survive (after plan selection and dependency cleanup). */
  survivingIds:Iterable<string>;
  /** Optional final elements, or a conservative server-side equivalent, for identity-preserving rewrites. */
  after?:readonly SceneElement[];
  /** IDs authorized by an actual local deletion operation or a fresh explicit user confirmation.
   * Never accepted from the model or inferred from canvas selection alone. The caller must
   * bind this permission to the frozen draft, scene revision and pending operation. */
  authorizedIds?:readonly string[];
}
const live=(e:SceneElement)=>!e.isDeleted&&!isStyleDecoration(e);
const normalize=(v:unknown)=>typeof v==='string'?v.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase():'';
const labelOwner=(e:SceneElement)=>typeof e.containerId==='string'?e.containerId:captionOwner(e);
const internalOwner=(e:SceneElement)=>{const id=libraryInstanceId(e);return id&&id!==e.id?id:undefined;};
const isArrow=(e:SceneElement)=>e.type==='arrow';
const semanticKind=(e:SceneElement)=>['rectangle','ellipse','diamond','library'].includes(e.type)?'node':e.type;
const connectionIds=(e:SceneElement):[string|undefined,string|undefined]=>{
  const declarative=e.connection as {start?:{id?:string};end?:{id?:string}}|undefined;
  const start=(e.startBinding as {elementId?:string}|undefined)?.elementId||declarative?.start?.id||(e.start as {id?:string}|undefined)?.id;
  const end=(e.endBinding as {elementId?:string}|undefined)?.elementId||declarative?.end?.id||(e.end as {id?:string}|undefined)?.id;
  return [start,end];
};
function names(scene:readonly SceneElement[]){
 const byOwner=new Map<string,string[]>();
 for(const e of scene) {
  if(e.type!=='text'||!labelOwner(e))continue;
  const name=normalize(e.originalText??e.text);
  if(name){const owner=labelOwner(e)!;byOwner.set(owner,[...byOwner.get(owner)||[],name]);}
 }
 return (e:SceneElement)=>{
   const embedded=normalize((e.label as {text?:unknown}|undefined)?.text);
   const own=normalize(e.originalText??e.text??e.name);
   return [...new Set([embedded,own,...byOwner.get(e.id)||[]].filter(Boolean))].sort().join('\u0001');
 };
}
function structuralFingerprint(e:SceneElement) {
 // Exact silhouette protects freehand redraws that reassign IDs without
 // equating an unrelated blank box, arrow or illustration merely by count.
 const fields=['type','width','height','angle','points','startArrowhead','endArrowhead','fileId','crop'];
 const library=(e.customData as {autoFlowLibrary?:{libraryItemId?:string}}|undefined)?.autoFlowLibrary?.libraryItemId||e.libraryItemId;
 return JSON.stringify([library,...fields.map(key=>e[key]??null)]);
}

/** Prove replacements from content, not a model's assertion, new-object count
 * or broad similarity. Match one-to-one; the loss of a repeated subject still
 * counts unless the user explicitly authorizes merging it. */
function semanticPreservations(before:SceneElement[],after:SceneElement[],surviving:ReadonlySet<string>) {
 const oldMap=new Map(before.map(e=>[e.id,e])),newMap=new Map(after.map(e=>[e.id,e]));
 const oldName=names(before),newName=names(after),used=new Set<string>(),mapping=new Map<string,string>();
 for(const e of before)if(surviving.has(e.id))mapping.set(e.id,e.id);
 const available=after.filter(e=>!oldMap.has(e.id)&&!internalOwner(e)&&!labelOwner(e));
 const lost=before.filter(e=>!surviving.has(e.id)&&!internalOwner(e)&&!labelOwner(e));
 const choose=(old:SceneElement,predicate:(e:SceneElement)=>boolean)=>{
  const candidate=available.find(e=>!used.has(e.id)&&predicate(e));
  if(candidate){used.add(candidate.id);mapping.set(old.id,candidate.id);}
 };
 for(const old of lost.filter(e=>!isArrow(e))) choose(old,e=>{
  if(semanticKind(old)!==semanticKind(e))return false;
  const a=oldName(old),b=newName(e);
  return a? a===b : !b&&structuralFingerprint(old)===structuralFingerprint(e);
 });
 for(const old of lost.filter(isArrow)) choose(old,e=>{
  if(!isArrow(e)||oldName(old)!==newName(e))return false;
  const original=connectionIds(old),expected=original.map(id=>id&&mapping.get(id)),actual=connectionIds(e);
  if(original.some(Boolean))return original.every((id,i)=>id?!!expected[i]&&expected[i]===actual[i]:!actual[i]);
  return actual.every(id=>!id)&&structuralFingerprint(old)===structuralFingerprint(e);
 });
 // A native label can also be re-created under the exact same surviving
 // subject on an ordinary edit. A replacement under an entirely different
 // subject is not proof that the removed label was preserved.
 const availableLabels=after.filter(e=>!oldMap.has(e.id)&&!!labelOwner(e));
 for(const old of before.filter(e=>!surviving.has(e.id)&&!!labelOwner(e))){
   const owner=labelOwner(old)!;const replacementOwner=mapping.get(owner);
   if(!replacementOwner)continue;
   const replacement=availableLabels.find(e=>!used.has(e.id)&&labelOwner(e)===replacementOwner&&e.type===old.type);
   if(replacement){used.add(replacement.id);mapping.set(old.id,replacement.id);}
   // In the declarative server form a replacement label may still be embedded
   // on its host instead of having a separately rendered native ID.
   else if(normalize((newMap.get(replacementOwner)?.label as {text?:unknown}|undefined)?.text))mapping.set(old.id,replacementOwner);
 }
 return new Set([...mapping.keys()].filter(id=>!surviving.has(id)));
}

/** Determine whether a proposed edit really deletes user-authored subjects.
 * This is deliberately independent of natural-language phrasing and model
 * declarations. It only consumes the actual net edit delta. */
export function assessDestructiveEdit({before:source,survivingIds,after:output,authorizedIds=[]}:DestructiveEditInput):DestructiveEditDecision {
 const before=source.filter(live),byId=new Map(before.map(e=>[e.id,e]));
 const surviving=new Set(survivingIds);
 const after=output?.filter(e=>live(e)&&surviving.has(e.id))||[];
 const afterMap=new Map(after.map(e=>[e.id,e]));
 for(const e of before){
   // Setting visible authored content to opacity zero is an equivalent loss.
   if(e.opacity!==0&&afterMap.get(e.id)?.opacity===0)surviving.delete(e.id);
 }
 // A library instance's invisible anchor is meaningful even though its
 // individual stock primitives and style decorations are not standalone.
 const visibleAfter=after.filter(e=>e.opacity!==0||libraryInstanceId(e)===e.id||e.type==='library');
 // Keeping an invisible stock anchor while erasing every native stroke is
 // not a harmless instance regeneration. Require a visible owned component
 // from the actual final scene before exempting its replaced internal IDs.
 if(output){
   const priorInstances=new Set(before.filter(e=>e.opacity!==0&&internalOwner(e)).map(e=>internalOwner(e)!));
   const liveInstances=new Set(after.filter(e=>e.opacity!==0&&internalOwner(e)).map(e=>internalOwner(e)!));
   for(const owner of priorInstances)if(byId.get(owner)?.opacity===0&&!liveInstances.has(owner))surviving.delete(owner);
 }
 const removed=before.filter(e=>!surviving.has(e.id)&&!(internalOwner(e)&&byId.has(internalOwner(e)!)&&surviving.has(internalOwner(e)!)));
 const replacements=output?semanticPreservations(before,visibleAfter,surviving):new Set<string>();
 const net=removed.filter(e=>!replacements.has(e.id)&&!(internalOwner(e)&&replacements.has(internalOwner(e)!)));
 const authorized=deletionDependencies(byId,authorizedIds.filter(id=>byId.has(id)));
 const pending=net.filter(e=>!authorized.has(e.id));
 const removedSet=new Set(net.map(e=>e.id));
 const objectIds=net.filter(e=>!(internalOwner(e)&&removedSet.has(internalOwner(e)!))&&
   !(labelOwner(e)&&removedSet.has(labelOwner(e)!))).map(e=>e.id);
 const oldRoots=before.filter(e=>!internalOwner(e)&&!labelOwner(e));
 const clearsCanvas=before.length>0&&(output?visibleAfter.length===0:surviving.size===0);
 return {allowed:pending.length===0,requiresConfirmation:pending.length>0,removedIds:net.map(e=>e.id),
  count:objectIds.length,objectIds,clearsCanvas,
  entirePreviousDrawingRemoved:oldRoots.length>0&&oldRoots.every(e=>removedSet.has(e.id))};
}
