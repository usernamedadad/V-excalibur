import 'fake-indexeddb/auto';
import {beforeEach,expect,it} from 'vitest';
import {workspace} from './database';
import {exportWorkspace,importWorkspace} from './backup';
import type {ProjectRecord} from '../shared/types';
beforeEach(async()=>{await workspace.projects.clear();await workspace.versions.clear();await workspace.images.clear();await workspace.assets.clear();await workspace.settings.clear();await workspace.libraryItems.clear();});
it('round-trips all four directions and archived original files without converting them',async()=>{
  const now=new Date().toISOString();
  const projects:ProjectRecord[]=['TD','LR','BT','RL'].map(direction=>({id:direction,name:direction,direction:direction as ProjectRecord['direction'],lastMode:'mermaid',createdAt:now,updatedAt:now,mermaidCode:`flowchart ${direction}\nA-->B`}));
  projects.push({id:'old',name:'Historical',direction:'LR',lastMode:'drawio',createdAt:now,updatedAt:now,
    diagramDocument:{projections:{drawio:{xml:'<mxfile>original bytes</mxfile>'}}} as ProjectRecord['diagramDocument']});
  await workspace.projects.bulkAdd(projects);const backup=await exportWorkspace();await workspace.projects.clear();
  await importWorkspace(JSON.stringify(backup));
  for(const project of projects)expect(await workspace.projects.get(project.id)).toEqual(project);
});
