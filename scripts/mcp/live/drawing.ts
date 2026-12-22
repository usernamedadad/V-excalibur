import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';
import {documentOf,LiveError,type Document,type Timeline,type Snapshot} from './state';

// Hash JSON values by semantics, not property ordering. Retrying the same
// request against the same revision must not produce another copy.
function ordered(value:unknown):unknown {
  if(Array.isArray(value))return value.map(ordered);
  if(value!==null&&typeof value==='object')return Object.fromEntries(
    Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,ordered(v)])
  );
  return value;
}
export function operationKey(kind:string,base:string,input:unknown) {
  return createHash('sha256').update(JSON.stringify([kind,base,ordered(input)])).digest('hex');
}

export function openLocalCanvas(url:string) {
  if(process.env.MCP_OPEN_BROWSER==='0'||process.env.MCP_BENCHMARK_MODE==='1')return;
  if(!/^http:\/\/127\.0\.0\.1:\d+\/#(?:[a-f0-9]{48})$/.test(url))return;
  if(process.platform==='linux'&&!process.env.DISPLAY&&!process.env.WAYLAND_DISPLAY)return;
  const bin=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
  try{
    const child=spawn(bin,[url],{stdio:'ignore',detached:true,windowsHide:true,shell:false});
    child.on('error',()=>{});child.unref();
  }catch{/* The returned link is always available, including headless hosts. */}
}

function target(e:SceneElement,k:string) {
  return (e[k] as {elementId?:string}|undefined|null)?.elementId;
}
function dependencies(e:SceneElement) {
  return [target(e,'startBinding'),target(e,'endBinding'),e.containerId,e.frameId]
    .filter((id):id is string=>typeof id==='string');
}

// Both graph and freeform renderers retain their original whole-diagram
// planning, routing and material selection. Publish actual native scene
// subsets (not a hidden completed scene with an animation mask). References
// are filtered until their corresponding elements arrive. The final draft
// is exactly the renderer's original full scene and is atomically committed.
export function draftSequence(base:Document,scene:Document):Document[] {
  const before=new Set(base.elements.map(e=>e.id));
  const added=scene.elements.filter(e=>!before.has(e.id));
  if(added.length<2)return [scene];
  const byId=new Map(scene.elements.map(e=>[e.id,e]));
  const selected=new Set(scene.elements.filter(e=>before.has(e.id)).map(e=>e.id));
  // A compound icon, node label, or other grouped subject should appear
  // together. Arrow endpoints are dependencies, not group peers.
  const groupMembers=new Map<string,SceneElement[]>();
  for(const e of added)for(const group of (e.groupIds??[]) as string[]){
    const peers=groupMembers.get(group)??[];peers.push(e);groupMembers.set(group,peers);
  }
  const add=(e:SceneElement)=>{
    if(selected.has(e.id))return;
    selected.add(e.id);
    for(const id of dependencies(e)){const dep=byId.get(id);if(dep)add(dep);}
    for(const group of (e.groupIds??[]) as string[]){
      const peers=groupMembers.get(group)??[];
      if(peers.length<=24&&peers.length<added.length)for(const peer of peers)add(peer);
    }
    for(const reference of (e.boundElements??[]) as {id:string,type:string}[]){
      if(reference.type==='text'){const label=byId.get(reference.id);if(label)add(label);}
    }
  };
  const output:Document[]=[];
  // Start with the drawable subjects, then connectors. Preserve final z-order
  // when constructing each snapshot. Never expose dangling bindings.
  const order=[...added.filter(e=>e.type!=='arrow'&&!e.containerId),...added.filter(e=>e.type==='arrow'||e.containerId)];
  const stride=Math.max(1,Math.ceil(order.length/5));
  const include=(e:SceneElement)=>selected.has(e.id)&&dependencies(e).every(dep=>selected.has(dep));
  for(let i=0;i<order.length;i++){
    add(order[i]);
    if((i+1)%stride!==0&&i!==order.length-1)continue;
    if(selected.size>=scene.elements.length)break;
    const items=scene.elements.filter(include);
    // Some preexisting arrows need newly appended endpoints; defer the arrow
    // itself and its bound caption until all endpoints are present.
    const visible=new Set(items.map(e=>e.id));
    for(let changed=true;changed;){
      changed=false;
      for(const e of items)if(visible.has(e.id)&&dependencies(e).some(dep=>!visible.has(dep))){visible.delete(e.id);changed=true;}
    }
    const elements=items.filter(e=>visible.has(e.id)).map(e=>{
      if(!Array.isArray(e.boundElements))return e;
      const refs=e.boundElements.filter(ref=>visible.has(ref.id));
      return refs.length===e.boundElements.length?e:{...e,boundElements:refs};
    });
    if(!output.length||elements.length!==output[output.length-1].elements.length)
      output.push(documentOf(elements,scene.appState.viewBackgroundColor));
  }
  return [...output,scene];
}

/** A shortcut cannot silently replay against a new manual-edit revision.
 * Deliberate duplicate labels also need the original base so retries share
 * the same idempotency key.
 */
export function extensionBase(drawing:Timeline,allowDuplicateLabel?:boolean,baseRevision?:string){
  if(baseRevision)return baseRevision;
  if(allowDuplicateLabel||drawing.latest.revision!==drawing.lastWrite.revision)
    throw new LiveError('read-required','Read the current canvas and supply its baseRevision before extending it with a duplicate label or after a manual edit.',409,drawing.latest.revision);
  return drawing.readByAgent().revision;
}

export async function drawOperation<T>(drawing:Timeline,baseRevision:string,kind:string,input:unknown,
  make:(base:Snapshot,preview:(scene:Document)=>Promise<void>,prefix:string)=>Promise<{scene:Document,result:T}>,signal?:AbortSignal) {
  const key=operationKey(kind,baseRevision,input);
  // A fresh desktop window may take a moment to initialize. Give it a short
  // bounded grace period, without starting the drawing or blocking an agent
  // indefinitely. Explicit link-only clients fail fast and can resume later.
  const deadline=Date.now()+(process.env.MCP_OPEN_BROWSER==='0'||process.env.MCP_BENCHMARK_MODE==='1'?0:3000);
  let operation:ReturnType<Timeline['beginDrawing']>;
  for(;;){
    if(signal?.aborted)throw new LiveError('drawing-cancelled','Drawing cancelled before starting.',409,drawing.latest.revision);
    try{operation=drawing.beginDrawing(baseRevision,key);break;}
    catch(error){
      if(!(error instanceof LiveError)||error.code!=='canvas-not-ready'||Date.now()>=deadline)throw error;
      await new Promise<void>(resolve=>setTimeout(resolve,120));
    }
  }
  if(operation.completed)return {snapshot:operation.completed,replayed:true as const,result:undefined};
  try{
    const base=drawing.assertAgentBase(baseRevision);
    const publish=async (draft:Document)=>{
      await drawing.waitForViewer(operation.id,signal);
      const sequence=drawing.publishDraft(operation.id,draft);
      await drawing.waitForObservation(operation.id,sequence,signal);
    };
    let early:Document|undefined;
    const {scene,result}=await make(base,async draft=>{await publish(draft);early=draft;},'mcp-'+operation.id.replaceAll('-','').slice(0,12)+'-');
    // An early candidate is explicitly temporary. Do not shrink the visible
    // scene back to a smaller batch after planning; continue to the exact
    // winning scene, or use staged additions when there was no early draft.
    const stages=draftSequence(base.scene,scene);
    for(const draft of stages){
      if(early&&draft!==scene&&draft.elements.length<=early.elements.length)continue;
      await publish(draft);
    }
    if(signal?.aborted)throw new LiveError('drawing-cancelled','Drawing was cancelled before commit.',409,drawing.latest.revision);
    const snapshot=drawing.commitDrawing(operation.id,scene);
    return {snapshot,replayed:false as const,result};
  }finally{drawing.cancelDrawing(operation.id);}
}
