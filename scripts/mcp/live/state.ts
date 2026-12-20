import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { SceneElement } from '../../../src/lib/excalidraw/native/design';
import { sceneQuality } from '../../../src/lib/excalidraw/native/quality';

export const maxRequestBytes = 2 * 1024 * 1024;
const revisionLimit = 8;
const sessionLimit = 4;
const leaseMillis = 12_000;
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
  meta() {
    return { title:this.title, sessionId:this.id, revision:this.latest.revision, browserEditing:this.editing,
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
    const result=this.append(scene,'agent');
    this.baseline=result;
    this.agentSeen=result.revision;
    return result;
  }
  applyBrowser(base:string, scene:unknown, client:string) {
    this.compare(base);
    const result=this.append(scene,'browser');
    this.presence(client,false);
    return result;
  }
}

export class Canvases {
  private sessions = new Map<string,Timeline>();
  private lookup = new Map<string,Timeline>();
  start(title?:string) {
    if (this.sessions.size >= sessionLimit)
      throw new LiveError('session-limit','Four live canvases are active. Close an unused session before starting another.',409);
    const canvas=new Timeline(title);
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
    this.sessions.delete(id); this.lookup.delete(canvas.token);
  }
}
