import 'fake-indexeddb/auto';
import {expect,it,vi,beforeEach} from 'vitest';
import {workspace} from './database';
import {createProject,updateProject,getProject,getProjectHistory,switchProjectDraft,listProjectDrafts} from '../projectApi';
import {storedSceneRevision} from '../diagram/planning/draftScene';
import {createNativeChatProposal} from '../excalidraw/native/chatEditProposal';
import type {ProjectRecord,ChatMessage} from '../shared/types';

beforeEach(async()=>{await Promise.all(workspace.tables.map(t=>t.clear()));vi.restoreAllMocks();});
const box=(id:string,x:number)=>({id,type:'rectangle',x,y:0,width:80,height:60,version:1,versionNonce:12});
const before=[box('a',10),box('b',150),box('c',300)];
const after=[before[2]];
async function setup(){
  const p=await createProject({lastMode:'excalidraw'});
  const draft=await updateProject(p.id,{startNewDraft:true,generatedTitle:'A',excalidrawSource:'native',excalidrawData:{elements:before,appState:{viewBackgroundColor:'#fff'}}});
  const msg:ChatMessage={id:'proposal',role:'assistant',content:'Proposed',nativeEditProposal:createNativeChatProposal(before,after,draft,2)};
  const saved=await updateProject(p.id,{expectedDraftSessionId:draft.draftSessionId,expectedSceneRevision:storedSceneRevision(draft),messages:[msg]});
  return {draft:saved,msg};
}
const decide=(draft:ProjectRecord,decision:'confirm'|'cancel',live=draft.excalidrawData)=>updateProject(draft.id,{
  expectedDraftSessionId:draft.draftSessionId,expectedSceneRevision:storedSceneRevision(draft),
  resolveChatProposal:{messageId:'proposal',decision},excalidrawData:live});
const visible=(project:ProjectRecord)=>project.excalidrawData?.elements?.filter(e=>!e.isDeleted).map(e=>e.id);

it('durably saves only proposal; applies on explicit confirmation, then undo/restores in same version',async()=>{
  const {draft}=await setup(),baseline=(await getProjectHistory(draft.id)).length;
  expect(visible(draft)).toEqual(['a','b','c']);
  expect(draft.messages?.[0].nativeEditProposal?.state).toBe('pending');
  const confirmed=await decide(await getProject(draft.id),'confirm');
  expect(visible(confirmed)).toEqual(['c']);
  expect(confirmed.messages?.[0].nativeEditProposal).toBeUndefined();
  expect(confirmed.messages?.[0].nativeEdit?.state).toBe('applied');
  const undo=await updateProject(draft.id,{toggleChatEdit:{messageId:'proposal',state:'applied'},excalidrawData:confirmed.excalidrawData});
  expect(visible(undo)).toEqual(['a','b','c']);
  const restore=await updateProject(draft.id,{toggleChatEdit:{messageId:'proposal',state:'undone'},excalidrawData:undo.excalidrawData});
  expect(visible(restore)).toEqual(['c']);expect((await getProjectHistory(draft.id)).length).toBe(baseline);
  await expect(decide(restore,'confirm')).rejects.toThrow();
});
it('allows cancellation without writing supplied live scene or changing history; stale incoming chat cannot reopen it',async()=>{
  const {draft,msg}=await setup(),baseline=(await getProjectHistory(draft.id)).length;
  const cancelled=await decide(draft,'cancel',{elements:[]});
  expect(visible(cancelled)).toEqual(['a','b','c']);
  expect(cancelled.messages?.[0].nativeEditProposal?.state).toBe('cancelled');
  expect(cancelled.messages?.[0].nativeEditProposal?.edit).toBeUndefined();
  expect((await getProjectHistory(draft.id)).length).toBe(baseline);
  const delayed=await updateProject(draft.id,{messages:[msg]});
  expect(delayed.messages?.[0].nativeEditProposal?.state).toBe('cancelled');
});
it('expires when unrelated manual geometry is changed but not yet saved, and never overwrites that work',async()=>{
  const {draft}=await setup();
  const changed=before.map(e=>e.id==='c'?{...e,x:440}:e);
  const result=await decide(draft,'confirm',{...draft.excalidrawData,elements:changed});
  expect(visible(result)).toEqual(['a','b','c']);
  expect(result.messages?.[0].nativeEditProposal?.state).toBe('expired');
  // Caller resumes normal autosave for its newer unsaved canvas.
  const saved=await updateProject(draft.id,{excalidrawData:{...draft.excalidrawData,elements:changed}});
  expect(saved.excalidrawData?.elements?.find(e=>e.id==='c')?.x).toBe(440);
});
it('expires if persisted revision changed in another tab and after history switch',async()=>{
  const {draft}=await setup();
  const changed=await updateProject(draft.id,{excalidrawData:{...draft.excalidrawData,elements:before.map(e=>e.id==='c'?{...e,x:420,version:2}:e)}});
  await expect(decide(draft,'confirm')).rejects.toThrow();
  expect((await decide(changed,'confirm')).messages?.[0].nativeEditProposal?.state).toBe('expired');
  const pending=await setup();
  const newDraft=await updateProject(pending.draft.id,{startNewDraft:true,generatedTitle:'B',excalidrawData:{elements:[box('z',0)]},messages:[]});
  const archived=(await listProjectDrafts(newDraft)).find(d=>d.id===pending.draft.draftId)!;
  const back=await switchProjectDraft(newDraft.id,archived.versionId!,newDraft.updatedAt);
  const expired=await decide(back,'confirm');
  expect(expired.messages?.[0].nativeEditProposal?.state).toBe('expired');expect(visible(expired)).toEqual(['a','b','c']);
});
it('commits scene and action atomically; failed storage does not authorize deletion; later retry can work',async()=>{
  const {draft}=await setup();const spy=vi.spyOn(workspace.projects,'put').mockRejectedValueOnce(Error('quota'));
  await expect(decide(draft,'confirm')).rejects.toThrow('quota');spy.mockRestore();
  const saved=await getProject(draft.id);expect(visible(saved)).toEqual(['a','b','c']);
  expect(saved.messages?.[0].nativeEditProposal?.state).toBe('pending');
  expect(visible(await decide(saved,'confirm'))).toEqual(['c']);
});
it('accepts native imported/hand-drawn content without a recorded source; converts only upon confirmation',async()=>{
  const p=await createProject({lastMode:'excalidraw'});
  const hand=await updateProject(p.id,{excalidrawData:{elements:before,appState:{viewBackgroundColor:'#fff'}}});
  expect(hand.excalidrawSource).toBeUndefined();
  const prop=createNativeChatProposal(before,after,hand,2);
  const saved=await updateProject(p.id,{messages:[{id:'proposal',role:'assistant',content:'Proposed',nativeEditProposal:prop}]});
  expect(saved.excalidrawSource).toBeUndefined();
  const confirmed=await decide(saved,'confirm');expect(confirmed.excalidrawSource).toBe('native');
  expect(visible(confirmed)).toEqual(['c']);
  const undo=await updateProject(p.id,{toggleChatEdit:{messageId:'proposal',state:'applied'},excalidrawData:confirmed.excalidrawData});
  expect(visible(undo)).toEqual(['a','b','c']);
});
it.each(['diagram','visual'] as const)('never gives a confirmation button to incompatible %s projections',async source=>{
  const {draft}=await setup();
  const other={...draft,excalidrawSource:source};
  expect(()=>createNativeChatProposal(before,after,other,2)).toThrow('not an editable native scene');
});
it('confirms hiding every visible item, not just deletion; the action can be undone',async()=>{
  const p=await createProject({lastMode:'excalidraw'});
  const hand=await updateProject(p.id,{excalidrawSource:'native',excalidrawData:{elements:before,appState:{viewBackgroundColor:'#fff'}}});
  const hidden=before.map(e=>({...e,opacity:0}));
  const proposal=createNativeChatProposal(before,hidden,hand,3);
  expect(proposal.lossKind).toBe('hide');
  const saved=await updateProject(p.id,{messages:[{id:'proposal',role:'assistant',content:'Proposed',nativeEditProposal:proposal}]});
  expect(saved.excalidrawData?.elements?.every(e=>e.opacity!==0)).toBe(true);
  const applied=await decide(saved,'confirm');
  expect(applied.excalidrawData?.elements?.every(e=>e.opacity===0)).toBe(true);
  const undo=await updateProject(p.id,{toggleChatEdit:{messageId:'proposal',state:'applied'},excalidrawData:applied.excalidrawData});
  expect(undo.excalidrawData?.elements?.every(e=>e.opacity!==0)).toBe(true);
});

it('expires an unrelated persisted authored change even if its version number was not incremented',async()=>{
  const {draft}=await setup();
  const edited=await updateProject(draft.id,{excalidrawData:{...draft.excalidrawData,elements:before.map(e=>e.id==='c'?{...e,x:777}:e)}});
  expect(storedSceneRevision(edited)).toBe(storedSceneRevision(draft));
  const expired=await decide(edited,'confirm');expect(expired.messages?.[0].nativeEditProposal?.state).toBe('expired');
  expect(visible(expired)).toEqual(['a','b','c']);
  expect(expired.excalidrawData?.elements?.find(e=>e.id==='c')?.x).toBe(777);
});
