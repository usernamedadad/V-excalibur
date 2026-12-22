import type { SceneElement } from './design';
import { decorationOwner } from '../style/metadata';

type Position = { left?:string; right?:string; rank:number };
type Change = { id:string; before:SceneElement|null; after:SceneElement|null; beforePosition?:Position; afterPosition?:Position; move:boolean };
type Guard = { id:string; content:string };
export type NativeChatEdit = { version:1; state:'applied'|'undone'; draftId:string; changes:Change[]; guards:Guard[] };

// Native editor revisions, roughness seed and fractional sort keys are not
// authored semantics. Recursively sort object keys for stable comparison
// through serialization, Excalidraw hydration and backup/restore.
const ignored = new Set(['version','versionNonce','seed','updated','index','isDeleted']);
function canonical(value:unknown):unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value==='object')
    return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined)
      .sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));
  return value;
}
/** The SDK recenters the first relative point to [0,0] on hydration.
 * The translated origin and dimensions may differ even when every actual
 * world point is identical. Compare that exact geometry, not its storage form.
 * Rotated/elbowed/fixed-segment geometry has other coordinate semantics. */
function normalizeLinearOrigin(e:Record<string,unknown>) {
  if (!['arrow','line'].includes(String(e.type)) || Number(e.angle||0)!==0 || e.elbowed || e.fixedSegments) return;
  if (!Array.isArray(e.points) || e.points.length<2 || !e.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n)))) return;
  if(![e.x,e.y,e.width,e.height].every(n=>typeof n==='number'&&Number.isFinite(n)))return;
  const points=e.points as [number,number][],[ox,oy]=points[0];
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
  // The older converter's width/height include the nonzero first point's
  // compensation. Permit only that bounded representation difference.
  if(Math.abs(Number(e.width)-width)>2*Math.abs(ox)+1e-8 || Math.abs(Number(e.height)-height)>2*Math.abs(oy)+1e-8)return;
  const round=(n:number)=>Math.round(n*1e8)/1e8;
  e.x=round(Number(e.x)+ox);e.y=round(Number(e.y)+oy);
  e.points=points.map(([x,y])=>[round(x-ox),round(y-oy)]);
  e.width=round(width);e.height=round(height);
}
function content(element:SceneElement) {
  const authored=Object.fromEntries(Object.entries(element).filter(([k])=>!ignored.has(k)));
  normalizeLinearOrigin(authored);
  // Excalidraw restore/hydration upgrades absent or null reverse bindings to
  // an empty array. This means no bindings in all three representations.
  if(authored.boundElements==null) authored.boundElements=[];
  if(Array.isArray(authored.boundElements)){
    // The SDK also removes exactly duplicated reverse-reference entries on mount.
    // Distinct IDs, kinds, order and extra fields still compare strictly.
    const seen=new Set<string>();
    authored.boundElements=authored.boundElements.filter(binding=>{
      const key=JSON.stringify(canonical(binding));if(seen.has(key))return false;seen.add(key);return true;
    });
  }
  return JSON.stringify(canonical(authored));
}
const active = (elements:SceneElement[]) => elements.filter(e=>!e.isDeleted);
/** Entire live scene must still match the persisted authored scene before
 * applying an unapproved destructive proposal. SDK hydration-only changes
 * do not count as a new user drawing. Order remains semantically significant. */
export function nativeSceneContentSignature(elements:SceneElement[]):string {
  // Exact authored value, not a probabilistic hash. The temporary signature
  // is discarded as soon as a pending destructive operation is resolved.
  return JSON.stringify(active(elements).map(content));
}
export function equalNativeSceneContent(a:SceneElement[],b:SceneElement[]):boolean {
  const left=active(a),right=active(b);
  return left.length===right.length&&left.every((e,i)=>e.id===right[i].id&&content(e)===content(right[i]));
}
function byId(elements:SceneElement[]) {
  const map = new Map(elements.map(e=>[e.id,e]));
  if (map.size!==elements.length) throw new Error('Duplicate element ID / 图元 ID 重复');
  return map;
}
function references(e:SceneElement):Set<string> {
  const result = new Set<string>();
  const add = (id:unknown) => {if(typeof id==='string' && id!==e.id) result.add(id);};
  add(e.containerId);add(e.frameId);add(decorationOwner(e));
  for(const key of ['startBinding','endBinding']) add((e[key] as {elementId?:unknown}|null)?.elementId);
  if(Array.isArray(e.boundElements)) e.boundElements.forEach(r=>add(r?.id));
  const data=e.customData as {autoFlowLibrary?:{instanceId?:unknown};vexMotion?:{pathId?:unknown}[];vexMotionMembers?:unknown[];autoFlowConnectorCaption?:{arrowId?:unknown}}|undefined;
  if(Array.isArray(data?.vexMotion)) data.vexMotion.forEach(effect=>add(effect?.pathId));
  if(Array.isArray(data?.vexMotionMembers)) data.vexMotionMembers.forEach(add);
  add(data?.autoFlowConnectorCaption?.arrowId);
  return result;
}
function groupKeys(e:SceneElement):string[] {
  const ids=Array.isArray(e.groupIds)?e.groupIds.filter((id):id is string=>typeof id==='string').map(id=>'group:'+id):[];
  const instance=(e.customData as {autoFlowLibrary?:{instanceId?:unknown}}|undefined)?.autoFlowLibrary?.instanceId;
  if(typeof instance==='string')ids.push('lib:'+instance);
  return ids;
}
function adjacent(scene:SceneElement[], touched:ReadonlySet<string>) {
  const keys=new Set(scene.filter(e=>touched.has(e.id)).flatMap(groupKeys));
  const related=new Set<string>();
  for(const e of scene) {
    const refs=references(e);
    if(touched.has(e.id)) for(const id of refs) related.add(id);
    else if([...refs].some(id=>touched.has(id)) || groupKeys(e).some(k=>keys.has(k))) related.add(e.id);
  }
  return new Set([...related].filter(id=>!touched.has(id)));
}
function dangling(scene:SceneElement[]):Set<string> {
  const ids=new Set(scene.map(e=>e.id));
  return new Set(scene.flatMap(e=>[...references(e)].filter(id=>!ids.has(id)).map(id=>JSON.stringify([e.id,id]))));
}
function assertNoNewDangling(before:SceneElement[],after:SceneElement[]) {
  const old=dangling(before);
  if([...dangling(after)].some(key=>!old.has(key))) throw new NativeChatEditError('conflict','This change would break existing links / 操作会破坏现有连接，请先处理冲突');
}
export class NativeChatEditError extends Error {
  constructor(readonly code:'conflict'|'draft'|'empty'|'unsupported'|'invalid',message:string){super(message);this.name='NativeChatEditError';}
}
const conflict=()=>new NativeChatEditError('conflict','This edit overlaps a later change; undo it there first / 此操作与后续修改冲突，请先撤销相关修改');
const finiteVersion=(e:SceneElement|null|undefined)=> typeof e?.version==='number' && Number.isFinite(e.version)?e.version:0;
function versioned(target:SceneElement, previous:SceneElement|undefined, alternate:SceneElement|null, remove=false, moved=false):SceneElement {
  const next=structuredClone(target);
  next.isDeleted=remove;
  next.version=Math.max(finiteVersion(target),finiteVersion(previous),finiteVersion(alternate))+1;
  const nonce=previous?.versionNonce===undefined?target.versionNonce:previous.versionNonce;
  const fresh=Math.floor(Math.random()*2147483647);
  next.versionNonce=fresh===nonce?(fresh+1)%2147483647:fresh;
  next.updated=Date.now();
  // Newly inserted/restored elements or explicitly reordered elements are
  // placed by the delta; SDK should repair fractional indexes after insertion.
  next.index=moved?null:(previous?.index??target.index??null);
  return next;
}

function position(scene:SceneElement[],index:number):Position {
  return {left:scene[index-1]?.id,right:scene[index+1]?.id,rank:index};
}
/** Identify reordered IDs via LIS of old positions, retaining as many native
 * objects in their existing order as possible. */
function reordered(before:SceneElement[],after:SceneElement[]):Set<string> {
  const lookup=new Map(before.map((e,i)=>[e.id,i]));
  const shared=after.filter(e=>lookup.has(e.id)).map(e=>({id:e.id,old:lookup.get(e.id)!}));
  const tails:number[]=[],links:number[]=[];
  for(let i=0;i<shared.length;i++){
    let lo=0,hi=tails.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(shared[tails[mid]].old<shared[i].old)lo=mid+1;else hi=mid;}
    links[i]=lo>0?tails[lo-1]:-1;tails[lo]=i;
  }
  const retained=new Set<string>();
  for(let k=tails.at(-1)??-1;k>=0;k=links[k])retained.add(shared[k].id);
  return new Set(shared.filter(e=>!retained.has(e.id)).map(e=>e.id));
}

/** Persist only affected element pairs and conflict guards, never duplicate
 * entire draft snapshots in a message. The scene is already applied. */
export function createNativeChatEdit(original:SceneElement[],candidate:SceneElement[],draftId:string):NativeChatEdit {
  if(!draftId)throw new Error('Missing draft ID / 图稿标识无效');
  byId(original);byId(candidate);
  const before=active(original),after=active(candidate),old=byId(before),next=byId(after);
  const moved=reordered(before,after),changes:Change[]=[];
  for(const id of new Set([...old.keys(),...next.keys()])){
    const a=old.get(id)??null,b=next.get(id)??null,move=moved.has(id);
    if(a&&b&&content(a)===content(b)&&!move)continue;
    if(a?.locked && !decorationOwner(a))throw conflict();
    // Images involve binary assets outside our delta. Unmodified existing
    // images are untouched; a changed/new image requires an asset transaction.
    if(a?.type==='image'||b?.type==='image')throw new NativeChatEditError('unsupported','Image edits cannot be recorded as native actions / 原生操作不支持变更图片资源');
    changes.push({id,before:a?structuredClone(a):null,after:b?structuredClone(b):null,
      beforePosition:a?position(before,before.indexOf(a)):undefined,
      afterPosition:b?position(after,after.indexOf(b)):undefined,move});
  }
  if(!changes.length)throw new NativeChatEditError('empty','No changes to apply / 没有可记录的图形变化');
  assertNoNewDangling(before,after);
  const touched=new Set(changes.map(change=>change.id));
  const guards=[...new Set([...adjacent(before,touched),...adjacent(after,touched)])].flatMap(id=>{
    const e=next.get(id)??old.get(id);
    if(!e)return [];
    if(e.locked&&!decorationOwner(e))throw conflict();
    return [{id,content:content(e)}];
  });
  return {version:1,state:'applied',draftId,changes,guards};
}

/** Reconcile with live scene, not the original snapshot. Repeated undo/redo
 * affects only this operation; any overlap aborts the entire operation. */
export function advanceNativeChatEdit(live:SceneElement[],action:NativeChatEdit,activeDraftId:string):{elements:SceneElement[];action:NativeChatEdit}{
  if(action.version!==1||action.draftId!==activeDraftId||!['applied','undone'].includes(action.state))throw new NativeChatEditError('draft','This action belongs to a different draft / 此操作不属于当前图稿');
  const undo=action.state==='applied',source=undo?'after':'before',target=undo?'before':'after';
  const before=active(live),lookup=byId(live),visible=byId(before),touched=new Set(action.changes.map(c=>c.id)),guardIds=new Set(action.guards.map(g=>g.id));
  if(!touched.size||touched.size!==action.changes.length)throw conflict();
  for(const change of action.changes){
    const expected=change[source],actual=visible.get(change.id);
    if(expected ? !actual||content(actual)!==content(expected) : !!actual)throw conflict();
    if(actual?.locked&&!decorationOwner(actual))throw conflict();
    if(expected&&change.move){
      const p=undo?change.afterPosition:change.beforePosition;
      const at=before.indexOf(actual!);
      for(const [anchor,isLeft] of [[p?.left,true],[p?.right,false]] as const){
        const e=anchor&&visible.get(anchor);
        if(e&&((before.indexOf(e)<at)!==isLeft))throw conflict();
      }
    }
  }
  for(const guard of action.guards){
    const e=visible.get(guard.id);
    // Saved guards from earlier builds used the old, unnormalized line origin.
    // Recanonicalize their exact element data to the same comparison contract.
    let expected=guard.content;
    try{expected=content(JSON.parse(expected));}catch{/* leave malformed guard strict */}
    if(!e||content(e)!==expected||(e.locked&&!decorationOwner(e)))throw conflict();
  }
  if([...adjacent(before,touched)].some(id=>visible.has(id)&&!guardIds.has(id)))throw conflict();

  const patch=new Map(action.changes.map(change=>[change.id,change]));
  const inserts: {element:SceneElement;position:Position}[]=[];
  let elements:SceneElement[]=live.flatMap(element=>{
    const c=patch.get(element.id);
    if(!c)return [element];
    const dest=c[target];
    if(!dest){
      return element.isDeleted?[element]:[versioned(element,element,c[source],true)];
    }
    if(c.move||element.isDeleted||!c[source]){
      inserts.push({element:versioned(dest,element,c[source],false,true),position:(undo?c.beforePosition:c.afterPosition)!});
      return [];
    }
    return [versioned(dest,element,c[source])];
  });
  for(const c of action.changes){
    const dest=c[target];
    if(dest&&!lookup.has(c.id))inserts.push({element:versioned(dest,undefined,c[source],false,true),position:(undo?c.beforePosition:c.afterPosition)!});
  }
  for(const {element,position:p} of inserts.sort((a,b)=>a.position.rank-b.position.rank)){
    const left=p.left&&elements.findIndex(e=>e.id===p.left&&!e.isDeleted);
    const right=p.right&&elements.findIndex(e=>e.id===p.right&&!e.isDeleted);
    // Existing unaffected neighbors are retained. If both surviving anchors
    // cross, their ordering was edited independently; do not guess.
    if(typeof left==='number'&&left>=0&&typeof right==='number'&&right>=0&&left>=right)throw conflict();
    const i=typeof right==='number'&&right>=0?right:typeof left==='number'&&left>=0?left+1:
      (p.rank===0?Math.max(0,elements.findIndex(e=>!e.isDeleted)):elements.length);
    elements=[...elements.slice(0,i),element,...elements.slice(i)];
  }
  if([...adjacent(active(elements),touched)].some(id=>visible.has(id)&&!guardIds.has(id)))throw conflict();
  assertNoNewDangling(before,active(elements));
  return {elements,action:{...action,state:undo?'undone':'applied'}};
}
