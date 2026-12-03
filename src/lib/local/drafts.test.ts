import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { workspace } from './database';
import { createProject, getProject, updateProject, getProjectHistory, switchProjectDraft } from '../projectApi';
import { collectProjectDrafts } from '../projectDrafts';
import { exportWorkspace, importWorkspace } from './backup';
import { attachmentContextRevision } from '../attachments/context';
import { commitLocalContext } from './attachmentContext';

beforeEach(async()=>{await Promise.all(workspace.tables.map(table=>table.clear()));vi.restoreAllMocks();});
const source=(name:string)=>[{id:name,type:'file' as const,name,content:name}];
const draft=async(id:string,title:string)=>updateProject(id,{lastMode:'mermaid',mermaidCode:`flowchart LR\n${title}-->End`,
  prompt:title,generatedTitle:title,startNewDraft:true,contextSources:source(title),messages:[{role:'user',content:title}]});
const list=async(id:string)=>collectProjectDrafts(await getProject(id),await getProjectHistory(id));
const select=async(id:string,key:string)=>{
  const current=await getProject(id),chosen=(await list(id)).find(value=>value.id===key)!;
  return switchProjectDraft(id,chosen.versionId!,current.updatedAt);
};

it('keeps successful diagrams separately while manual edits stay in one draft',async()=>{
  const p=await createProject({lastMode:'mermaid'}),a=await draft(p.id,'A');
  await updateProject(p.id,{mermaidCode:'flowchart LR\nManual-->End',messages:[{role:'user',content:'manual'}]});
  const b=await draft(p.id,'B');
  expect(await list(p.id)).toHaveLength(2);
  const restored=await select(p.id,a.draftId!);
  expect(restored).toMatchObject({draftId:a.draftId,mermaidCode:'flowchart LR\nManual-->End',messages:[{content:'manual'}],contextSources:source('A')});
  await updateProject(p.id,{mermaidCode:'flowchart LR\nEditedA-->End'});
  expect((await select(p.id,b.draftId!)).mermaidCode).toBe('flowchart LR\nB-->End');
  expect((await select(p.id,a.draftId!)).mermaidCode).toBe('flowchart LR\nEditedA-->End');
  expect(await list(p.id)).toHaveLength(2);
});
it('rejects a late save even after switching away and back to the same draft',async()=>{
  const p=await createProject({lastMode:'mermaid'}),a=await draft(p.id,'A');
  const contextRevision=await attachmentContextRevision(a);
  await draft(p.id,'B');await select(p.id,a.draftId!);
  await expect(updateProject(p.id,{mermaidCode:'flowchart LR\nStale-->End',expectedDraftSessionId:a.draftSessionId!})).rejects.toThrow('图稿已切换');
  await expect(commitLocalContext(p.id,contextRevision,{contextSources:[],referenceImages:[]},new AbortController().signal)).rejects.toThrow('参考资料已改变');
  expect((await getProject(p.id)).mermaidCode).toBe('flowchart LR\nA-->End');
});
it('rejects blank completions, stale switching, and foreign-project snapshots',async()=>{
  const p=await createProject({lastMode:'mermaid'}),a=await draft(p.id,'A');await draft(p.id,'B');
  await expect(updateProject(p.id,{mermaidCode:'',startNewDraft:true})).rejects.toThrow('没有可保存');
  const chosen=(await list(p.id)).find(value=>value.id===a.draftId)!;
  await expect(switchProjectDraft(p.id,chosen.versionId!,'stale')).rejects.toThrow('项目已改变');
  const other=await createProject();
  await expect(switchProjectDraft(other.id,chosen.versionId!,other.updatedAt)).rejects.toThrow('不属于');
  expect(await list(p.id)).toHaveLength(2);
});
it('rolls back switching if its history checkpoint cannot be stored',async()=>{
  const p=await createProject({lastMode:'mermaid'}),a=await draft(p.id,'A'),b=await draft(p.id,'B');
  const count=await workspace.versions.count(),add=workspace.versions.add.bind(workspace.versions);
  vi.spyOn(workspace.versions,'add').mockImplementationOnce(value=>add(value)).mockRejectedValueOnce(new Error('disk full'));
  await expect(select(p.id,a.draftId!)).rejects.toThrow('disk full');
  expect((await getProject(p.id)).draftId).toBe(b.draftId);
  expect(await workspace.versions.count()).toBe(count);
});
it('keeps legacy data accessible and preserves draft grouping in backup imports',async()=>{
  const p=await createProject({lastMode:'mermaid',name:'Project'});
  await updateProject(p.id,{mermaidCode:'flowchart LR\nLegacy-->End'});
  const legacy=(await list(p.id))[0];await draft(p.id,'New');
  expect((await select(p.id,legacy.id)).mermaidCode).toContain('Legacy');
  await updateProject(p.id,{name:'Renamed project'});
  const modern=(await list(p.id)).find(value=>value.id!==legacy.id)!;
  expect((await select(p.id,modern.id)).name).toBe('Renamed project');
  const backup=await exportWorkspace();await importWorkspace(JSON.stringify(backup));
  const copies=await workspace.projects.toArray(),copy=copies.find(value=>value.id!==p.id)!;
  expect(await list(copy.id)).toHaveLength(2);
});
