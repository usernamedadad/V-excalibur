import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { SceneElement } from '../../../src/lib/excalidraw/native/design';
import { sceneQuality } from '../../../src/lib/excalidraw/native/quality';

export const maxRequestBytes = 2 * 1024 * 1024;
const revisionLimit = 8;
const sessionLimit = 4;
const leaseMillis = 12_000;
const viewerLeaseMillis = 8_000;
const waitMillis = 20_000;
const operationMillis = 15 * 60_000;
const id = z.string().min(1).max(200);
const num = z.number().finite().min(-1_000_000).max(1_000_000);
const ref = z.object({ elementId: id }).passthrough();
const element = z.object({
  id, type: z.enum(['rectangle','ellipse','diamond','text','arrow','line','freedraw','frame','magicframe']),
  x: num, y: num, width: num, height: num, isDeleted: z.boolean().optional(),
  groupIds: z.array(id).max(100).optional(),
  containerId: id.nullish(), frameId: id.nullish(),
  boundElements: z.array(z.object({id,type:z.enum(['arrow','text'])})).max(200).nullish(),
  startBinding: ref.nullish(), endBinding: ref.nullish(),
  points: z.array(z.array(num).length(2)).max(16000).optional(),
  text: z.string().max(16000).optional(),
}).passthrough();
const nativeScene = z.object({
  type: z.literal('excalidraw'), version: z.literal(2),
  elements: z.array(element).max(1600),
  appState: z.object({viewBackgroundColor: z.string().regex(/^#[a-fA-F0-9]{6}$/).optional()}).optional(),
});

export interface Document {
  type: 'excalidraw';
  version: 2;
  source: 'V-Excalibur';
  elements: SceneElement[];
  appState: {viewBackgroundColor: string};
  files: Record<string,never>;
}

export function documentOf(elements:SceneElement[] = [], background='#ffffff'): Document {
  return {type:'excalidraw',version:2,source:'V-Excalibur',elements,appState:{viewBackgroundColor:background},files:{}};
}

function validated(scene:unknown): Document {
  if (Buffer.byteLength(JSON.stringify(scene),'utf8') > maxRequestBytes)
    throw new LiveError('scene-too-large','Canvas exceeds the 2 MiB live scene limit.',413);
  const value = nativeScene.safeParse(scene);
  if (!value.success) throw new LiveError('invalid-scene','Only valid native Excalidraw vector elements are supported in the live canvas.',422);
  const elements = value.data.elements.filter(element => !element.isDeleted).map(element=>({...element,link:null}));
  if (new Set(elements.map(element=>element.id)).size !== elements.length)
    throw new LiveError('duplicate-id','Duplicate drawing element IDs.',422);
  if (sceneQuality(elements).dangling.length)
    throw new LiveError('invalid-binding','A connector or label references a missing element.',422);
  return documentOf(elements,value.data.appState?.viewBackgroundColor);
}

export type Snapshot = {revision:string; at:number; by:'start'|'agent'|'browser'; scene:Document};
type Observation = {id:string;sequence:number};
type ViewerLease = {until:number;revision:string;observed?:Observation};
type ActiveDrawing = {id:string;key:string;baseRevision:string;sequence:number;scene:Document;started:number};
type OperationSummary = {id:string;status:'completed'|'cancelled';revision:string};
export class LiveError extends Error {
  constructor(public code:string,message:string,public status:number,public revision?:string) { super(message); }
}
export class Timeline {
  readonly id = randomUUID();
  // This secret stays in the URL fragment until the page uses it for the API.
  readonly token = randomBytes(24).toString('hex');
  readonly title: string;
  private versions: Snapshot[] = [];
  private pending = new Map<string,number>();
  private viewers = new Map<string,ViewerLease>();
  private viewerSerials = new Map<string,{serial:number,until:number}>();
  private active?:ActiveDrawing;
  private completed = new Map<string,{id:string;revision:string}>();
  private lastOperation?:OperationSummary;
  private agentSeen: string;
  // Reads and browser autosaves must not move this baseline, even after history rolls over.
  private baseline: Snapshot;
  get lastWrite(){ return this.baseline; }
  constructor(title?:string,private clock=Date.now) {
    this.title = title || 'V-Excalibur Live';
    this.versions.push({revision:randomUUID(),at:this.clock(),by:'start',scene:documentOf()});
    this.baseline=this.latest;
    this.agentSeen = this.latest.revision;
  }
  get latest() { return this.versions[this.versions.length - 1]; }
  get editing() {
    const now = this.clock();
    for (const [id,until] of this.pending) if (until <= now) this.pending.delete(id);
    return this.pending.size > 0;
  }
  private pruneViewers() {
    const now=this.clock();
    for(const [client,viewer] of this.viewers) if(viewer.until<=now||viewer.revision!==this.latest.revision) this.viewers.delete(client);
    for(const [client,mark] of this.viewerSerials)if(mark.until<=now)this.viewerSerials.delete(client);
    if(this.active&&now-this.active.started>operationMillis) this.cancelDrawing(this.active.id);
  }
  get viewerReady() {
    this.pruneViewers();
    return this.viewers.size>0;
  }
  ready(client:string,visible:boolean,revision:string,observed?:Observation,serial?:number) {
    this.pruneViewers();
    if(serial!==undefined){
      const previous=this.viewerSerials.get(client);
      if(previous&&serial<=previous.serial)return;
      if(!previous&&this.viewerSerials.size>=64)return;
      this.viewerSerials.set(client,{serial,until:this.clock()+60_000});
    }
    if(!visible||revision!==this.latest.revision) {
      this.viewers.delete(client);
      return;
    }
    const previous=this.viewers.get(client)?.observed;
    if(observed&&(!this.active||observed.id!==this.active.id||observed.sequence>this.active.sequence)) observed=undefined;
    if(previous&&this.active&&previous.id===this.active.id&&
        (!observed||observed.sequence<previous.sequence)) observed=previous;
    if(this.viewers.has(client)||this.viewers.size<8) this.viewers.set(client,{revision,until:this.clock()+viewerLeaseMillis,observed});
  }
  assertViewerReady() {
    if(!this.viewerReady)
      throw new LiveError('canvas-not-ready','Open the live canvas link and keep the editor visible. Start drawing only after the editor is ready.',409,this.latest.revision);
  }
  private requireDrawing(id:string) {
    this.pruneViewers();
    if(this.active?.id!==id)
      throw new LiveError('drawing-cancelled','This drawing operation is no longer active. Read the canvas before retrying.',409,this.latest.revision);
    this.compare(this.active.baseRevision);
    return this.active;
  }
  beginDrawing(baseRevision:string,operationKey:string):{id:string;completed?:Snapshot} {
    const finished=this.completed.get(operationKey);
    if(finished) {
      const completed=this.findRevision(finished.revision);
      if(completed)return {id:finished.id,completed};
      throw new LiveError('operation-completed','That operation was already committed; its revision is no longer retained.',409,this.latest.revision);
    }
    this.assertAgentBase(baseRevision);
    this.assertViewerReady();
    if(this.active)throw new LiveError('drawing-in-progress','A drawing is already in progress for this canvas. Do not repeat it.',409,this.latest.revision);
    const id=randomUUID();
    this.active={id,key:operationKey,baseRevision,sequence:0,scene:this.latest.scene,started:this.clock()};
    return {id};
  }
  private hasObservation(id:string,sequence:number) {
    this.pruneViewers();
    return [...this.viewers.values()].some(viewer=>viewer.observed?.id===id&&viewer.observed.sequence>=sequence);
  }
  private async waitForDrawing(id:string,condition:()=>boolean,signal?:AbortSignal) {
    const deadline=Date.now()+waitMillis;
    while(true) {
      if(signal?.aborted){this.cancelDrawing(id);throw new LiveError('drawing-cancelled','Drawing was cancelled.',409,this.latest.revision);}
      this.requireDrawing(id);
      if(this.viewerReady&&!this.editing&&condition())return;
      if(Date.now()>=deadline){
        this.cancelDrawing(id);
        throw new LiveError('viewer-timeout','The canvas stopped responding or has unsaved browser edits. Open it and retry without changing the saved canvas.',409,this.latest.revision);
      }
      await new Promise<void>(resolve=>setTimeout(resolve,100));
    }
  }
  waitForViewer(id:string,signal?:AbortSignal){return this.waitForDrawing(id,()=>true,signal);}
  waitForObservation(id:string,sequence:number,signal?:AbortSignal) {
    return this.waitForDrawing(id,()=>this.hasObservation(id,sequence),signal);
  }
  publishDraft(id:string,scene:unknown) {
    const active=this.requireDrawing(id);
    this.assertAgentBase(active.baseRevision);
    this.assertViewerReady();
    if(active.sequence>0&&!this.hasObservation(id,active.sequence))
      throw new LiveError('draft-not-observed','Wait until the canvas has displayed the previous drawing batch.',409,this.latest.revision);
    active.scene=validated(scene);
    return ++active.sequence;
  }
  commitDrawing(id:string,scene:unknown) {
    const active=this.requireDrawing(id);
    this.assertAgentBase(active.baseRevision);
    this.assertViewerReady();
    const final=validated(scene);
    if(active.sequence===0||!this.hasObservation(id,active.sequence)||JSON.stringify(active.scene)!==JSON.stringify(final))
      throw new LiveError('draft-not-observed','The entire final drawing must be displayed before committing it.',409,this.latest.revision);
    const result=this.append(final,'agent');
    this.baseline=result;this.agentSeen=result.revision;
    this.completed.set(active.key,{id,revision:result.revision});
    // Remember completed operation keys even when their snapshots age out, so a stale retry cannot draw twice.
    if(this.completed.size>128)this.completed.delete(this.completed.keys().next().value!);
    this.lastOperation={id,status:'completed',revision:result.revision};
    this.active=undefined;
    return result;
  }
  cancelDrawing(id:string) {
    if(this.active?.id!==id)return;
    this.active=undefined;
    this.lastOperation={id,status:'cancelled',revision:this.latest.revision};
  }
  meta() {
    const viewerReady=this.viewerReady;
    const working=this.active?{id:this.active.id,baseRevision:this.active.baseRevision,sequence:this.active.sequence,scene:this.active.scene,state:viewerReady&&!this.editing?'drawing' as const:'paused' as const}:undefined;
    const cursor=[this.latest.revision,viewerReady,this.editing,working?.id,working?.sequence,working?.state,this.lastOperation?.id,this.lastOperation?.status].join(':');
    return { title:this.title, sessionId:this.id, revision:this.latest.revision, browserEditing:this.editing, viewerReady,cursor,working,lastOperation:this.lastOperation,
      history:this.versions.map(({revision,by,at})=>({revision,by,at})).reverse() };
  }
  findRevision(revision:string) {
    return this.versions.find(version=>version.revision===revision);
  }
  snapshot(revision?:string) {
    const result=revision ? this.findRevision(revision) : this.latest;
    if (!result) throw new LiveError('unknown-revision','That revision is not retained for this canvas.',404);
    return result;
  }
  readByAgent(revision?:string) {
    const snapshot=this.snapshot(revision);
    if (snapshot.revision === this.latest.revision) this.agentSeen=snapshot.revision;
    return snapshot;
  }
  presence(client:string, dirty:boolean) {
    if (!dirty) this.pending.delete(client);
    else if (this.pending.has(client) || this.pending.size<8) this.pending.set(client,this.clock()+leaseMillis);
  }
  private compare(base:string) {
    if (base !== this.latest.revision)
      throw new LiveError('revision-conflict','The canvas changed. Read the latest revision and reapply only the intended change.',409,this.latest.revision);
  }
  assertAgentBase(base:string) {
    this.compare(base);
    if (this.editing) throw new LiveError('browser-editing','The user has unsaved edits in the canvas. Wait for save, then read the latest scene.',409,this.latest.revision);
    if (this.agentSeen !== base)
      throw new LiveError('read-required','Read the current scene with canvas_read before editing.',409,this.latest.revision);
    return this.latest;
  }
  private append(scene:unknown, by:Snapshot['by']) {
    const entry={revision:randomUUID(),at:this.clock(),by,scene:validated(scene)};
    this.versions.push(entry);
    if (this.versions.length>revisionLimit) this.versions.shift();
    return entry;
  }
  applyAgent(base:string,scene:unknown) {
    this.assertAgentBase(base);
    if(this.active)throw new LiveError('drawing-in-progress','Finish or cancel the active drawing before writing.',409,this.latest.revision);
    const result=this.append(scene,'agent');
    this.baseline=result;
    this.agentSeen=result.revision;
    return result;
  }
  applyBrowser(base:string, scene:unknown, client:string) {
    this.compare(base);
    const result=this.append(scene,'browser');
    if(this.active)this.cancelDrawing(this.active.id);
    this.presence(client,false);
    return result;
  }
}

export class Canvases {
  constructor(private clock=Date.now) {}
  private sessions = new Map<string,Timeline>();
  private lookup = new Map<string,Timeline>();
  start(title?:string) {
    if (this.sessions.size >= sessionLimit)
      throw new LiveError('session-limit','Four live canvases are active. Close an unused session before starting another.',409);
    const canvas=new Timeline(title,this.clock);
    this.sessions.set(canvas.id,canvas); this.lookup.set(canvas.token,canvas);
    return canvas;
  }
  get(id:string) {
    const canvas=this.sessions.get(id);
    if (!canvas) throw new LiveError('unknown-session','The live canvas session is not available.',404);
    return canvas;
  }
  byRevision(revision:string) {
    for(const canvas of this.sessions.values()){
      const snapshot=canvas.findRevision(revision);
      if(snapshot)return snapshot;
    }
  }
  byToken(token:string) { return this.lookup.get(token); }
  close(id:string) {
    const canvas=this.get(id);
    if (canvas.editing) throw new LiveError('browser-editing','Save the open browser draft before closing this session.',409);
    const active=canvas.meta().working;
    if(active)canvas.cancelDrawing(active.id);
    this.sessions.delete(id); this.lookup.delete(canvas.token);
  }
}
