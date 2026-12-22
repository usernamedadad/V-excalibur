import { builtinDefinition } from '../../src/lib/excalidraw/library/builtinSelection';
import { libraryDesignCatalog } from '../../src/lib/excalidraw/library/catalog';
import { exactArtwork } from '../../src/lib/excalidraw/library/graph';
import { neutralResolver } from '../../src/lib/excalidraw/library/visualRoles';
import { expandFreshSkeleton } from '../../src/lib/excalidraw/native/expandSkeleton';
import { skeletonSchema, type NativeSkeleton } from '../../src/lib/excalidraw/native/protocol';
import { framePatches } from '../../src/lib/server/nativeFrameCompatibility';
import { NativeDesign } from '../../src/lib/excalidraw/native/design';
import { normalizeSceneChannelScope } from '../../src/lib/excalidraw/native/sceneChannelScope';

type ElementInput = Record<string, unknown>;

export type ArtworkIdRepair={inputIndex:number;originalId:string;repairedId:string;shapeIds:string[]};
export class ArtworkInputError extends Error {
  constructor(public code:'ambiguous-duplicate-id'|'identical-duplicate-id'|'duplicate-expanded-id'|'duplicate-id'|'missing-element-reference'|'invalid-artwork',
    message:string, public details:Record<string,unknown>){super(message);}
}

function rawReferences(value:ElementInput,index:number){
  const refs:{id:string;path:string;inputIndex:number}[]=[];
  const walk=(part:unknown,path:string)=>{
    if(typeof part==='string')refs.push({id:part,path,inputIndex:index});
    else if(Array.isArray(part))part.forEach((p,i)=>walk(p,path+'.'+i));
    else if(part&&typeof part==='object')for(const [key,item] of Object.entries(part))walk(item,path+'.'+key);
  };
  // The strict skeleton schema has these element references. Text, labels,
  // asset names and group IDs are not element references.
  for(const key of ['frameId','children','contentRows','containerId','from','to'])
    if(value[key]!==undefined)walk(value[key],key);
  for(const key of ['start','end','startBinding','endBinding']){
    const binding=value[key] as Record<string,unknown>|undefined;
    walk(binding?.id??binding?.elementId,key+'.id');
  }
  if(Array.isArray(value.boundElements))value.boundElements.forEach((ref,i)=>walk(ref?.id,'boundElements.'+i+'.id'));
  const slots=value.contentSlots as Record<string,unknown>|undefined;
  if(slots)for(const key of ['title','body','footer','artwork','supplementalArtwork'])walk(slots[key],'contentSlots.'+key);
  const con=value.connection as Record<string,unknown>|undefined;
  if(con){
    walk((con.start as Record<string,unknown>|undefined)?.id,'connection.start.id');
    walk((con.end as Record<string,unknown>|undefined)?.id,'connection.end.id');
  }
  for(const [prefix,channels] of [['connection.channels',con?.channels],['channels',value.channels]] as const)
    if(Array.isArray(channels))channels.forEach((channel,i)=>{if(channel&&typeof channel==='object'&&Array.isArray(channel.of))walk(channel.of,prefix+'.'+i+'.of');});
  if(Array.isArray(value.motion))value.motion.forEach((effect,i)=>{if(effect&&typeof effect==='object'&&effect.type==='path')walk(effect.pathId,'motion.'+i+'.pathId');});
  return refs;
}

function expand(value:ElementInput,index:number):NativeSkeleton[]{
  try{return expandFreshSkeleton(value).map(part=>skeletonSchema.parse(part));}
  catch(error){
    throw new ArtworkInputError('invalid-artwork','Invalid drawing element. Correct the specified input element and retry.',{
      inputIndex:index,id:typeof value.id==='string'?value.id:undefined,
      issues:error&&typeof error==='object'&&'issues' in error?error.issues:undefined,
      reason:error instanceof Error?error.message:undefined,
    });
  }
}

function canonical(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonical);
  if(value!==null&&typeof value==='object')
    return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)]));
  return value;
}

// Only exact repeated authored IDs with no possible element-reference target
// are repaired. Do not guess which same-named element an arrow, frame or
// motion path intended. Generated children inherit the repaired parent ID.
function normalizeNewIds(values:ElementInput[],repair:boolean) {
  const expanded=values.map((value,index)=>expand(value,index));
  const authored=new Map<string,number[]>();
  values.forEach((value,i)=>{const id=String(value.id);const entries=authored.get(id)??[];entries.push(i);authored.set(id,entries);});
  const references=values.flatMap(rawReferences);
  const reserved=new Set([...expanded.flatMap(shapes=>shapes.map(s=>s.id)),...references.map(ref=>ref.id)]);
  for(const shape of expanded.flat())for(const group of shape.groupIds??[])reserved.add(group);
  const idRepairs:ArtworkIdRepair[]=[];
  for(const [originalId,indices] of authored){
    if(indices.length<2)continue;
    if(!repair)throw new ArtworkInputError('duplicate-id','Duplicate shape ID: '+originalId+'. Supply unique new IDs without modifying existing elements.',{id:originalId,inputIndices:indices});
    // Identical records are not safe to duplicate. They may be accidental
    // retransmissions; never guess that the author wanted two overlapping
    // copies or silently drop either. Compare the validated normalized
    // elements, not source key order or harmless spelling differences.
    const signatures=new Map<string,number[]>();
    for(const index of indices){
      const signature=JSON.stringify(canonical(expanded[index]));
      const same=signatures.get(signature)??[];same.push(index);signatures.set(signature,same);
    }
    const indistinguishable=[...signatures.values()].filter(same=>same.length>1);
    if(indistinguishable.length)
      throw new ArtworkInputError('identical-duplicate-id','Duplicate shape ID '+originalId+' contains indistinguishable records. If two copies are intended, supply explicitly distinct IDs; no elements were added or dropped.',{id:originalId,inputIndices:indices,identicalInputIndices:indistinguishable});
    const aliases=new Set(indices.flatMap(i=>expanded[i].map(s=>s.id)));
    const ambiguous=references.filter(ref=>aliases.has(ref.id)||[...aliases].some(alias=>ref.id===alias+'__label'||ref.id.startsWith(alias+'__part_')));
    if(ambiguous.length)
      throw new ArtworkInputError('ambiguous-duplicate-id','Duplicate shape ID '+originalId+' is referenced. Assign distinct IDs and explicitly update every affected reference; no drawing was committed.',{id:originalId,inputIndices:indices,references:ambiguous});
    let suffix=2;
    for(const index of indices.slice(1)){
      let repairedId:string,parts:NativeSkeleton[];
      // Keep the authored ID short enough for library and generated card
      // children. Never collide with any existing target or reserved name.
      do {
        const postfix='__dup_'+suffix++;
        repairedId=originalId.slice(0,Math.max(1,50-postfix.length))+postfix;
        if(reserved.has(repairedId)||[...reserved].some(id=>id.startsWith(repairedId+'__')))continue;
        parts=expand({...values[index],id:repairedId},index);
        if(parts.some(part=>reserved.has(part.id)||(part.groupIds??[]).some(group=>group.startsWith(repairedId+'__')&&reserved.has(group))))continue;
        break;
      }while(true);
      expanded[index]=parts!;
      for(const part of parts!){reserved.add(part.id);for(const group of part.groupIds??[])reserved.add(group);}
      idRepairs.push({inputIndex:index,originalId,repairedId:repairedId!,shapeIds:parts!.map(part=>part.id)});
    }
  }
  const seen=new Map<string,number>();
  expanded.forEach((parts,index)=>parts.forEach(part=>{
    const previous=seen.get(part.id);
    if(previous!==undefined)throw new ArtworkInputError('duplicate-expanded-id','Duplicate expanded shape ID: '+part.id+'. Rename the conflicting authored element or parent of the generated child.',{id:part.id,inputIndices:[previous,index]});
    seen.set(part.id,index);
  }));
  return {expanded,idRepairs};
}

/** Preflight the complete fresh scene before any independently renderable
 * draft is published. Use NativeDesign's own logical ID set (including
 * generated labels), not an approximation of what the converter may emit.
 * The design is an isolated copy; group/frame normalization never changes
 * the input or the final rendering path.
 */
function preflightComplete(title:string,shapes:NativeSkeleton[],expanded:NativeSkeleton[][]) {
  const owner=new Map(expanded.flatMap((parts,index)=>parts.map(part=>[part.id,index] as const)));
  const design=new NativeDesign();
  try {
    for(let i=0;i<shapes.length;i+=200)
      design.accept({type:'upsert',elements:structuredClone(shapes.slice(i,i+200))});
  }catch(error){
    throw new ArtworkInputError('invalid-artwork','Invalid complete drawing. Correct the input and retry.',{reason:error instanceof Error?error.message.slice(0,500):undefined});
  }
  const ids=design.ids();
  normalizeSceneChannelScope(design.changes,ids);
  const references=[...design.changes.values()].flatMap(shape=>
    rawReferences(shape,owner.get(shape.id)??-1)
      .filter(ref=>!ids.has(ref.id))
      .map(ref=>({...ref,ownerId:shape.id}))
  );
  if(references.length)
    throw new ArtworkInputError('missing-element-reference','Drawing refers to elements that do not exist in this scene. Supply the missing elements or explicitly correct the references; no preview or final drawing was published.',{references});
  try{design.accept({type:'finish',title});}
  catch(error){
    throw new ArtworkInputError('invalid-artwork','The complete drawing has invalid geometry or relationships. Correct the input and retry.',{reason:error instanceof Error?error.message.slice(0,500):undefined});
  }
}

// Only new sections go through this path. Never reinterpret a user's live elements.
export function prepareArtwork(title: string, elements: ElementInput[],options:{repairDuplicateIds?:boolean;validateComplete?:boolean}={}) {
  const fonts = new Set<number>();
  const unmatchedIndices: number[] = [];
  const scene = new Map<string, NativeSkeleton>();
  const names = elements.filter(e => e.type === 'library' && e.libraryItemId === undefined);
  const pool = names.length ? libraryDesignCatalog().filter(item => !builtinDefinition(item.libraryItemId)?.template) : [];
  const role = neutralResolver(pool);
  const cache = new Map<string, string | undefined>();

  function resolve(e: ElementInput,index:number): ElementInput {
    if (e.type !== 'library' || e.libraryItemId !== undefined || typeof e.name !== 'string' ||
        !e.name.trim() || e.name.length > 160) return e;
    const name = e.name.trim();
    if (!cache.has(name)) cache.set(name, role(name, true) ?? exactArtwork(name, pool, title + ' ' + name)?.libraryItemId);
    const libraryItemId = cache.get(name);
    if (libraryItemId) return {...e, libraryItemId};
    // Keep an editable, bindable subject even when no unambiguous symbol exists.
    unmatchedIndices.push(index);
    return {...e, type:'rectangle', label:e.label ?? {text:name}};
  }

  function supportedFont(value: ElementInput) {
    const id = value.fontFamily;
    if (typeof id !== 'number' || id === 5 || id === 7) return value;
    fonts.add(id);
    return {...value, fontFamily:undefined};
  }

  const values=elements.map((element,index)=>{
    let value=supportedFont(resolve(element,index));
    if(value.label&&typeof value.label==='object'&&!Array.isArray(value.label))
      value={...value,label:supportedFont(value.label as ElementInput)};
    return value;
  });
  const {expanded,idRepairs}=normalizeNewIds(values,options.repairDuplicateIds!==false);
  for(const parts of expanded)for(const shape of parts)scene.set(shape.id,shape);
  const unmatchedArtwork=unmatchedIndices.map(index=>idRepairs.find(repair=>repair.inputIndex===index)?.repairedId??String(values[index].id));
  for (const patch of framePatches(scene, new Set(scene.keys()))) scene.set(patch.id, patch);
  if (scene.size > 500) throw new ArtworkInputError('invalid-artwork','Expanded scene exceeds the 500 element limit.',{count:scene.size});
  if(options.validateComplete!==false)preflightComplete(title,[...scene.values()],expanded);
  return {shapes:[...scene.values()], fallbackFontIds:[...fonts], unmatchedArtwork,idRepairs};
}
