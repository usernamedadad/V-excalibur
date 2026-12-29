import "fake-indexeddb/auto";
import {beforeEach,expect,it,vi} from "vitest";
import {workspace} from "./database";
import {createProject,getProject,updateProject,deleteProject,getProjectHistory,restoreProjectVersion,listProjects} from "../projectApi";
import {exportWorkspace,importWorkspace} from "./backup";
import {sceneEditSignature, storedSceneRevision, SceneConflictError} from "../diagram/planning/draftScene";
import {commitLocalContext} from "./attachmentContext";
import {attachmentContextRevision} from "../attachments/context";
beforeEach(async()=>{await Promise.all(workspace.tables.map(t=>t.clear()));vi.restoreAllMocks();});
it("stores scenes and versions locally without fetch",async()=>{
  const network=vi.spyOn(globalThis,"fetch");const p=await createProject({name:"本地图"});
  const updated=await updateProject(p.id,{excalidrawSource:"native",excalidrawData:{elements:[{id:"a",type:"text",text:"中文",x:4,y:8,fontFamily:5}]}});
  expect(await getProject(p.id)).toEqual(updated);expect((await getProjectHistory(p.id)).length).toBe(2);expect(network).not.toHaveBeenCalled();
});
it("arbitrates simultaneous scene writes in an IndexedDB transaction",async()=>{
  const p=await createProject();const input={expectedSceneRevision:sceneEditSignature([])};
  const result=await Promise.allSettled([updateProject(p.id,{...input,excalidrawData:{elements:[{id:"a",version:1}]}}),updateProject(p.id,{...input,excalidrawData:{elements:[{id:"b",version:1}]}})]);
  expect(result.filter(r=>r.status==="fulfilled")).toHaveLength(1);expect(result.filter(r=>r.status==="rejected")).toHaveLength(1);
});
it("rejects cancelled creation before storing anything",async()=>{await expect(createProject({}, {signal:AbortSignal.abort()})).rejects.toThrow();expect(await listProjects()).toHaveLength(0);});
it("restores a previous scene and leaves a recovery history",async()=>{
  const p=await createProject();await updateProject(p.id,{mermaidCode:"graph LR\nA-->B"});const version=(await getProjectHistory(p.id)).at(-1)!;
  expect((await restoreProjectVersion(p.id,version.id)).mermaidCode).toBe("");expect(await getProjectHistory(p.id)).toHaveLength(3);
});
it("roundtrips complete backups and imports conflicts as copies",async()=>{
  const p=await createProject({name:"原图"});await updateProject(p.id,{mermaidCode:"graph TD\nA-->B"});
  await workspace.libraryItems.add({id:"personal",elements:[]});const backup=await exportWorkspace();
  expect(JSON.stringify(backup)).not.toContain("apiKey");expect(await importWorkspace(JSON.stringify(backup))).toBe(1);
  const projects=await listProjects();expect(projects).toHaveLength(2);expect(new Set(projects.map(p=>p.id)).size).toBe(2);
  await deleteProject(p.id);expect(await workspace.versions.where("projectId").equals(p.id).count()).toBe(0);
});
it("rejects incomplete backup references without partial inserts",async()=>{
  const p=await createProject();const backup=await exportWorkspace();backup.versions[0].projectId="missing";
  await expect(importWorkspace(JSON.stringify(backup))).rejects.toThrow();expect(await listProjects()).toEqual([p]);
});
it("preserves an intentionally empty library in a backup without exporting credentials",async()=>{
  await workspace.settings.put({id:"library-initialized",value:true});
  await workspace.settings.put({id:"library-seed-version",value:2});
  await workspace.settings.put({id:"model",value:{apiKey:"must-not-export"}});
  const backup=await exportWorkspace();await workspace.settings.clear();
  expect(JSON.stringify(backup)).not.toContain("must-not-export");
  await importWorkspace(JSON.stringify(backup));expect(await workspace.settings.get("library-initialized")).toBeTruthy();
  expect((await workspace.settings.get("library-seed-version"))?.value).toBe(2);
  await importWorkspace(JSON.stringify({...backup,librarySeedVersion:1}));
  expect((await workspace.settings.get("library-seed-version"))?.value).toBe(2);
});
it("commits context against content rather than overwriting newer references",async()=>{
  const p=await createProject(),revision=await attachmentContextRevision(p);
  await commitLocalContext(p.id,revision,{contextSources:[{id:"s",type:"file",name:"n",content:"notes"}],referenceImages:[]},new AbortController().signal);
  await expect(commitLocalContext(p.id,revision,{contextSources:[],referenceImages:[]},new AbortController().signal)).rejects.toThrow();
});
it("rolls back project writes when recording a version fails",async()=>{
  const p=await createProject();vi.spyOn(workspace.versions,"add").mockRejectedValueOnce(new Error("QuotaExceededError"));
  await expect(updateProject(p.id,{mermaidCode:"graph TD\nA-->B"})).rejects.toThrow();expect((await getProject(p.id)).mermaidCode).toBe("");
});

it('rejects stale approval, chat and autosave after a background-only change', async () => {
  const original = await createProject({ initialScene: {
    elements: [{ id: "title", version: 1 }], appState: { viewBackgroundColor: "#ffffff" },
  } });
  const expectedSceneRevision = storedSceneRevision(original);
  const newer = await updateProject(original.id, {
    expectedSceneRevision, excalidrawData: { ...original.excalidrawData, appState: { viewBackgroundColor: "#ffec99" } },
  });
  for (const patch of [
    { excalidrawData: { elements: [{ id: "title", version: 2 }] } },
    { messages: [] },
    { excalidrawData: original.excalidrawData },
  ]) {
    await expect(updateProject(original.id, { ...patch, expectedSceneRevision })).rejects.toBeInstanceOf(SceneConflictError);
  }
  expect(await getProject(original.id)).toEqual(newer);
  expect(await getProjectHistory(original.id)).toHaveLength(2);
});

it('caps stored versions while preserving every distinct draft and compacting oversized archived logs', async () => {
  const p = await createProject({ name: '高频编辑' });
  const bigLog = 'x'.repeat(40_000);
  await updateProject(p.id, {
    startNewDraft: true,
    excalidrawSource: 'native',
    excalidrawData: { elements: [{ id: 'd1', type: 'rectangle', x: 0, y: 0, width: 100, height: 60 }] },
    messages: [{ id: 'm1', role: 'assistant', content: 'done', code: bigLog, codeLanguage: 'Excalidraw generation record' }],
  });
  const firstDraftId = (await getProject(p.id)).draftId;
  await updateProject(p.id, {
    startNewDraft: true,
    excalidrawSource: 'native',
    excalidrawData: { elements: [{ id: 'd2', type: 'rectangle', x: 20, y: 20, width: 120, height: 60 }] },
  });
  for (let i = 0; i < 45; i++) {
    await updateProject(p.id, {
      excalidrawData: { elements: [{ id: `d2-${i}`, type: 'rectangle', x: i * 10, y: 20, width: 120, height: 60 }] },
    });
  }
  const versions = await getProjectHistory(p.id);
  expect(versions.length).toBeLessThanOrEqual(40);
  expect(versions.some(v => v.snapshot.draftId === firstDraftId)).toBe(true);
  const archivedWithLog = versions.find(v => v.snapshot.messages?.some(m => m.id === 'm1'));
  expect(archivedWithLog?.snapshot.messages?.find(m => m.id === 'm1')?.code).toBeUndefined();
});
