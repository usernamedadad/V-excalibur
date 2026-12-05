import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { homeDrafts, type HomeDraft } from '../homeDraft';
import { workspace } from '../local/database';
import { deleteAllProjects, deleteProject, getProject, listProjects, updateProject } from '../projectApi';
import { claimHomeImageLaunch, homeImageLaunchId, queueHomeImageLaunch } from './homeImageLaunch';
import { commitHomeMermaidImage } from '../local/attachmentImage';

beforeEach(async()=>{await homeDrafts.clear();await Promise.all(workspace.tables.map(table=>table.clear()));vi.restoreAllMocks();});
const draft:HomeDraft={id:'home',mode:'excalidraw',direction:'TD',prompt:'重绘这张图',attachments:[{
  id:'image',name:'image.png',file:new File(['fixture'],'image.png',{type:'image/png'}),
}]};

it('opens a blank local project and durably hands off images without any model request',async()=>{
  const network=vi.spyOn(globalThis,'fetch');
  const url=await queueHomeImageLaunch(draft,new AbortController().signal);
  const id=new URL(url,'https://example.com').searchParams.get('project')!;
  expect(url).toContain('/canvas/excalidraw?');expect(network).not.toHaveBeenCalled();
  expect((await getProject(id)).excalidrawData?.elements?.length || 0).toBe(0);
  expect((await getProject(id)).name).toBe('image');
  expect(await homeDrafts.get(homeImageLaunchId(id))).toMatchObject({prompt:draft.prompt,imageLaunchState:'queued'});
  const claimed=await Promise.all([claimHomeImageLaunch(id),claimHomeImageLaunch(id)]);
  expect(claimed.filter(value=>value?.imageLaunchState==='queued')).toHaveLength(1);
  expect(claimed.filter(value=>value?.imageLaunchState==='started')).toHaveLength(1);
  expect((await listProjects())).toHaveLength(1);
});

it('cleans image handoffs when projects are deleted while preserving the homepage draft',async()=>{
  await homeDrafts.put(draft);
  const projectIds=[];
  for(let i=0;i<2;i++)projectIds.push(new URL(await queueHomeImageLaunch(draft,new AbortController().signal),'https://example.com').searchParams.get('project')!);
  await deleteProject(projectIds[0]);expect(await homeDrafts.get(homeImageLaunchId(projectIds[0]))).toBeUndefined();
  expect(await homeDrafts.get(homeImageLaunchId(projectIds[1]))).toBeDefined();
  await deleteAllProjects();expect(await homeDrafts.get(homeImageLaunchId(projectIds[1]))).toBeUndefined();
  expect(await homeDrafts.get('home')).toBeDefined();
});

it('leaves the queued handoff available when a mount is cancelled before claiming',async()=>{
  const url=await queueHomeImageLaunch(draft,new AbortController().signal);
  const id=new URL(url,'https://example.com').searchParams.get('project')!;
  const controller=new AbortController();controller.abort();
  await expect(claimHomeImageLaunch(id,controller.signal)).rejects.toThrow();
  expect((await claimHomeImageLaunch(id))?.imageLaunchState).toBe('queued');
});

it('commits a Mermaid image into the launched project and refuses to overwrite later user work',async()=>{
  const url=await queueHomeImageLaunch({...draft,mode:'mermaid'},new AbortController().signal);
  const id=new URL(url,'https://example.com').searchParams.get('project')!;
  await commitHomeMermaidImage(id,'flowchart LR\nA-->B',draft.prompt,new AbortController().signal);
  expect((await getProject(id)).mermaidCode).toBe('flowchart LR\nA-->B');
  await updateProject(id,{mermaidCode:'flowchart LR\nUser-->Work'});
  await expect(commitHomeMermaidImage(id,'flowchart LR\nX-->Y','',new AbortController().signal)).rejects.toThrow('画布已改变');
  expect((await getProject(id)).mermaidCode).toContain('User-->Work');
});
