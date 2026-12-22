import 'fake-indexeddb/auto';
import {expect,it,vi,beforeEach} from 'vitest';
import {workspace} from './database';
import {createProject,updateProject,getProject,getProjectHistory,switchProjectDraft,listProjectDrafts} from '../projectApi';
import {createNativeChatEdit} from '../excalidraw/native/chatEditAction';
import {storedSceneRevision} from '../diagram/planning/draftScene';
import {compositionFixture} from '../excalidraw/composition/composition.fixture';
import {subjectAnchor,relationElement} from '../excalidraw/composition/plan';
import {currentComposition} from '../excalidraw/composition/document';
import type {ChatMessage} from '../shared/types';

beforeEach(async()=>{await Promise.all(workspace.tables.map(t=>t.clear()));vi.restoreAllMocks();});
const box=(id:string,x:number)=>({id,type:'rectangle',x,y:0,width:80,height:60,version:1,versionNonce:12});
it('keeps reversible edits inside the same draft, persists the correct message, never duplicates the draft/version, and restores chat state on switch',async()=>{
  const created=await createProject({lastMode:'excalidraw'});
  const old=[box('a',10),box('b',150)],edited=[{...old[0],x:50,version:2},old[1]];
  const a=await updateProject(created.id,{startNewDraft:true,generatedTitle:'A',excalidrawSource:'native',excalidrawData:{elements:old},messages:[]});
  const baseline=await getProjectHistory(a.id);
  const action=createNativeChatEdit(old,edited,a.draftId!);
  const messages=[{id:'turn',role:'assistant' as const,content:'Moved A',nativeEdit:action}];
  const applied=await updateProject(a.id,{sameDraftChatEdit:true,excalidrawData:{elements:edited},messages});
  expect((await getProjectHistory(a.id)).length).toBe(baseline.length);
  const live=[edited[0],{...edited[1],y:10,version:3}];
  await updateProject(a.id,{messages:[...messages,{role:'assistant',content:'Unrelated chat message'}]});
  const rev=storedSceneRevision(applied);
  const change=()=>updateProject(a.id,{expectedSceneRevision:rev,expectedDraftSessionId:applied.draftSessionId!,
    toggleChatEdit:{messageId:'turn',state:'applied'},excalidrawData:{elements:live}});
  const spy=vi.spyOn(workspace.projects,'put').mockRejectedValueOnce(new Error('disk full'));
  await expect(change()).rejects.toThrow('disk full');spy.mockRestore();
  expect((await getProject(a.id)).messages?.[0].nativeEdit?.state).toBe('applied');
  const undone=await change();
  expect(undone.excalidrawData?.elements?.map(e=>[e.x,e.y])).toEqual([[10,0],[150,10]]);
  expect(undone.messages?.[0].nativeEdit?.state).toBe('undone');expect(undone.messages?.[1].content).toBe('Unrelated chat message');
  await expect(change()).rejects.toThrow(); // stale scene revision/second click
  await expect(updateProject(a.id,{toggleChatEdit:{messageId:'turn',state:'applied'},excalidrawData:undone.excalidrawData})).rejects.toThrow();
  expect((await getProjectHistory(a.id)).length).toBe(baseline.length);
  const b=await updateProject(a.id,{startNewDraft:true,generatedTitle:'B',excalidrawData:{elements:[box('z',0)]},messages:undone.messages});
  await expect(updateProject(b.id,{toggleChatEdit:{messageId:'turn',state:'undone'},excalidrawData:b.excalidrawData})).rejects.toThrow();
  const drafts=await listProjectDrafts(b);expect(drafts).toHaveLength(2);
  const restored=await switchProjectDraft(b.id,drafts.find(d=>d.id===a.draftId)!.versionId!,b.updatedAt);
  expect(restored.messages?.[0].nativeEdit?.state).toBe('undone');
  const redone=await updateProject(a.id,{toggleChatEdit:{messageId:'turn',state:'undone'},excalidrawData:restored.excalidrawData});
  expect(redone.excalidrawData?.elements?.map(e=>[e.x,e.y])).toEqual([[50,0],[150,10]]);
  expect(redone.messages?.[0].nativeEdit?.state).toBe('applied');
});
it('merges same-draft native messages without letting a stale render overwrite action state or lose another tab chat',async()=>{
  const created=await createProject({lastMode:'excalidraw'});
  const before=[box('a',10)],after=[{...before[0],x:50,version:2}];
  const a=await updateProject(created.id,{startNewDraft:true,generatedTitle:'A',excalidrawSource:'native',excalidrawData:{elements:before},messages:[]});
  const edit:ChatMessage={id:'turn',role:'assistant',content:'Moved A',nativeEdit:createNativeChatEdit(before,after,a.draftId!)};
  const duplicate:ChatMessage={role:'user',content:'legacy identical'};
  const applied=await updateProject(a.id,{sameDraftChatEdit:true,excalidrawData:{elements:after},messages:[duplicate,duplicate,edit]});
  const rev=storedSceneRevision(applied);
  const add=(id:string)=>updateProject(a.id,{expectedSceneRevision:rev,messages:[duplicate,duplicate,edit,{id,role:'user',content:id}]});
  await Promise.all([add('tab1'),add('tab2')]);
  expect((await getProject(a.id)).messages?.map(m=>m.content)).toEqual(['legacy identical','legacy identical','Moved A','tab1','tab2']);
  const undone=await updateProject(a.id,{expectedSceneRevision:rev,toggleChatEdit:{messageId:'turn',state:'applied'},excalidrawData:applied.excalidrawData});
  // Simulate a delayed local effect with the current scene revision but the
  // old React chat reference. Only the truly unseen message may be appended.
  const final=await updateProject(a.id,{expectedSceneRevision:storedSceneRevision(undone),
    messages:[duplicate,duplicate,edit,{id:'tab3',role:'user',content:'tab3'}]});
  expect(final.messages?.find(m=>m.id==='turn')?.nativeEdit?.state).toBe('undone');
  expect(final.messages?.map(m=>m.content)).toEqual(['legacy identical','legacy identical','Moved A','tab1','tab2','tab3']);
  const emptyFlush=await updateProject(a.id,{expectedDraftSessionId:a.draftSessionId!,expectedSceneRevision:storedSceneRevision(final),excalidrawData:final.excalidrawData,messages:[]});
  expect(emptyFlush.messages).toEqual(final.messages); // stale full-scene flush with an empty UI transcript
  expect((await updateProject(a.id,{messages:[]})).messages).toEqual([]); // explicit clearing unchanged
});

it('rebuilds composition from embedded full plan when a removed subject and relation are restored, preserving later names',async()=>{
  const p=compositionFixture();
  const old=[{id:'nc-title',type:'text',text:p.title,customData:{nativeComposition:p}},
    ...p.subjects.map(s=>box(subjectAnchor(s.id),10)),
    ...p.groups.map(g=>box(subjectAnchor(g.id),15)),
    ...p.relations.map(r=>({id:relationElement(r.id),type:'arrow',startBinding:{elementId:subjectAnchor(r.from)},endBinding:{elementId:subjectAnchor(r.to)}})),
    {id:'nc-caption-web',type:'text',text:'Web'}];
  const filtered=old.filter(e=>e.id!==subjectAnchor('database')&&e.id!==relationElement('data'));
  const originalDoc=currentComposition(old)!;
  const pruned=currentComposition(filtered,originalDoc)!;
  expect(pruned.plan.relations.some(r=>r.id==='data')).toBe(false);
  const a=await createProject({lastMode:'excalidraw'});
  const first=await updateProject(a.id,{startNewDraft:true,generatedTitle:'A',excalidrawSource:'native',excalidrawData:{elements:old},nativeComposition:originalDoc});
  const edit:ChatMessage={id:'delete-db',role:'assistant',content:'Removed database',nativeEdit:createNativeChatEdit(old,filtered,first.draftId!)};
  const applied=await updateProject(a.id,{sameDraftChatEdit:true,excalidrawData:{elements:filtered},nativeComposition:pruned,messages:[edit]});
  const live=filtered.map(e=>e.id==='nc-caption-web'?{...e,text:'Renamed later by user'}:e);
  const undone=await updateProject(a.id,{expectedSceneRevision:storedSceneRevision(applied),toggleChatEdit:{messageId:'delete-db',state:'applied'},excalidrawData:{elements:live}});
  expect(undone.nativeComposition?.plan.subjects.some(s=>s.id==='database')).toBe(true);
  expect(undone.nativeComposition?.plan.relations.some(r=>r.id==='data')).toBe(true);
  expect(undone.nativeComposition?.plan.subjects.find(s=>s.id==='web')?.name).toBe('Renamed later by user');
  const redone=await updateProject(a.id,{expectedSceneRevision:storedSceneRevision(undone),toggleChatEdit:{messageId:'delete-db',state:'undone'},excalidrawData:undone.excalidrawData});
  expect(redone.nativeComposition?.plan.subjects.some(s=>s.id==='database')).toBe(false);
  expect(redone.nativeComposition?.plan.relations.some(r=>r.id==='data')).toBe(false);
  expect(redone.nativeComposition?.plan.subjects.find(s=>s.id==='web')?.name).toBe('Renamed later by user');
});