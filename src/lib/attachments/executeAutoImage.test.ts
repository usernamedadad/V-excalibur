import {beforeEach, expect, it, vi} from 'vitest';
vi.mock('@/lib/projectApi',()=>({createProject:vi.fn(),updateProject:vi.fn(),deleteProject:vi.fn()}));
vi.mock('@/lib/resolveHomeAttachments',()=>({resolveHomeAttachments:vi.fn()}));
vi.mock('./prepareAutoImage',()=>({prepareAutoImage:vi.fn(),prepareNativeDiagram:vi.fn()}));
vi.mock('../validateMermaidSource',()=>({validateMermaidSource:vi.fn()}));
import {executeAttachmentTask} from './execute';
import {prepareAutoImage,prepareNativeDiagram} from './prepareAutoImage';
import {createProject} from '@/lib/projectApi';
import {resolveHomeAttachments} from '@/lib/resolveHomeAttachments';
import type {AttachmentTask} from './task';
const options=()=>({signal:new AbortController().signal,direction:'TD' as const,detailLevel:'standard' as const,destination:'insert' as const,commit:vi.fn()});
const image=(id:string)=>({id,name:`${id}.png`,file:new File(['fixture'],`${id}.png`,{type:'image/png'})});
const task:Extract<AttachmentTask,{kind:'auto_image'}>={kind:'auto_image',item:image('one'),items:[image('one'),image('two')],mode:'excalidraw',prompt:'整理图片',references:[]};
const element={id:'same',type:'rectangle',x:0,y:0,width:80,height:40};
beforeEach(()=>{
  vi.clearAllMocks();
  vi.mocked(resolveHomeAttachments).mockResolvedValue({contextSources:[],referenceImages:[]});
  vi.mocked(prepareAutoImage).mockResolvedValue({kind:'native_scene',scene:{elements:[element]}});
});
it('prepares every image before one commit and remaps colliding IDs',async()=>{
  const settings=options();await executeAttachmentTask(task,settings);
  expect(prepareAutoImage).toHaveBeenCalledTimes(2);expect(settings.commit).toHaveBeenCalledOnce();
  const prepared=settings.commit.mock.calls[0][0];
  expect(prepared.scene.elements).toHaveLength(2);
  expect(new Set(prepared.scene.elements.map((e:{id:string})=>e.id)).size).toBe(2);
  expect(createProject).not.toHaveBeenCalled();
});
it('does not partially commit when a later image fails or preparation is cancelled',async()=>{
  const settings=options();vi.mocked(prepareAutoImage).mockResolvedValueOnce({kind:'native_scene',scene:{elements:[element]}})
    .mockRejectedValueOnce(new Error('invalid image'));
  await expect(executeAttachmentTask(task,settings)).rejects.toThrow('invalid image');expect(settings.commit).not.toHaveBeenCalled();
  const controller=new AbortController();vi.mocked(prepareAutoImage).mockImplementationOnce(async()=>{controller.abort();return {kind:'native_scene',scene:{elements:[element]}}});
  await expect(executeAttachmentTask({...task,items:[task.item]}, {...settings,signal:controller.signal})).rejects.toThrow();
  expect(settings.commit).not.toHaveBeenCalled();expect(createProject).not.toHaveBeenCalled();
});
it('carries thinking through every image and reports sequence stages before the atomic commit',async()=>{
  const progress:unknown[]=[],settings={...options(),reasoningEffort:'on' as const,onProgress:(value:unknown)=>progress.push(value)};
  await executeAttachmentTask(task,settings);
  expect(vi.mocked(prepareAutoImage).mock.calls.every(call=>call[2]?.reasoningEffort==='on')).toBe(true);
  expect(progress).toContainEqual({stage:'reading',index:1,total:2});
  expect(progress).toContainEqual({stage:'reading',index:2,total:2});
  expect(progress.at(-1)).toEqual({stage:'saving'});
  expect(settings.commit).toHaveBeenCalledOnce();
});
it('keeps mixed document references instead of dropping them while importing images',async()=>{
  vi.mocked(resolveHomeAttachments).mockResolvedValue({contextSources:[{id:'doc',name:'notes.md',type:'file',content:'Required milestone'}],referenceImages:[]});
  vi.mocked(prepareNativeDiagram).mockResolvedValue({kind:'native_scene',scene:{elements:[{...element,id:'document'}]}});
  const settings=options();await executeAttachmentTask({...task,references:[{id:'doc',name:'notes.md',file:new File(['Required milestone'],'notes.md')}]},settings);
  expect(prepareNativeDiagram).toHaveBeenCalledWith(expect.stringContaining('Required milestone'),'整理图片',expect.any(AbortSignal),expect.any(Object));
  expect(settings.commit.mock.calls[0][0].scene.elements).toHaveLength(3);
});
it('adds recognized Mermaid structure to current conversation without creating a project',async()=>{
  vi.mocked(prepareAutoImage).mockResolvedValue({kind:'diagram',mermaid_code:'flowchart LR\nA-->B',summary:'recognized'});
  const contextCommit=vi.fn();await executeAttachmentTask({...task,items:[task.item],mode:'mermaid'}, {...options(),destination:'context',contextCommit});
  expect(contextCommit).toHaveBeenCalledWith(expect.objectContaining({contextSources:[expect.objectContaining({content:'flowchart LR\nA-->B'})]}),expect.any(AbortSignal));
  expect(createProject).not.toHaveBeenCalled();
});
it('commits a homepage Mermaid image to its launched project without opening another project',async()=>{
  vi.mocked(prepareAutoImage).mockResolvedValue({kind:'diagram',mermaid_code:'flowchart LR\nA-->B',summary:'recognized'});
  const homeDiagramCommit=vi.fn();
  expect(await executeAttachmentTask({...task,items:[task.item],mode:'mermaid'}, {...options(),destination:'new',homeDiagramCommit})).toBe('');
  expect(homeDiagramCommit).toHaveBeenCalledWith('flowchart LR\nA-->B',task.prompt,expect.any(AbortSignal));
  expect(createProject).not.toHaveBeenCalled();
});
