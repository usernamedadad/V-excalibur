import "fake-indexeddb/auto";
import {afterAll,beforeEach,expect,it,vi} from "vitest";
import {workspace} from "../../local/database";
import {seedBuiltinLibrary,enabledLibraryIds} from "./load";
import {localLibrary as readLocalLibrary} from './load';
import {selectLibraryCandidates} from './candidates';
import type {LibraryItems} from "@excalidraw/excalidraw/types";

vi.mock("./catalog",()=>({
  libraryCatalog:{items:[],packs:[{id:"original",url:"/original",seedVersion:1},{id:"addition",url:"/addition",seedVersion:2}]},
  catalogItems:new Map([["lib-original-0",{}],["lib-addition-0",{}]]),
}));
const localLibrary=()=>seedBuiltinLibrary(async id=>[{id:`lib-${id}-0`,elements:[],status:"unpublished",created:1}] as LibraryItems);

beforeEach(async()=>{
  await workspace.libraryItems.clear();await workspace.settings.clear();
});
afterAll(()=>{workspace.close();vi.unstubAllGlobals();});

it("seeds all packs once for a fresh browser",async()=>{
  expect((await localLibrary()).map(item=>item.id).sort()).toEqual(["lib-addition-0","lib-original-0"]);
  expect((await workspace.settings.get("library-seed-version"))?.value).toBe(2);
});

it('migrates old built-in ownership in storage without rewriting personal geometry',async()=>{
  const personal={id:'personal-owned',status:'unpublished',elements:[{id:'kept',x:7}],name:'Kept'};
  await workspace.settings.put({id:'library-seed-version',value:2});
  await workspace.libraryItems.bulkPut([{id:'lib-original-0',status:'unpublished',elements:[],name:'Edited'},personal]);
  await readLocalLibrary();
  expect((await workspace.libraryItems.get('lib-original-0'))?.status).toBe('published');
  expect((await workspace.libraryItems.get('lib-original-0'))?.name).toBe('Edited');
  expect(await workspace.libraryItems.get(personal.id)).toEqual(personal);
});

it("adds new packs without resurrecting deleted old items or replacing personal items",async()=>{
  await workspace.settings.put({id:"library-initialized",value:true});
  await workspace.libraryItems.add({id:"personal",elements:[],name:"My Docker"});
  expect((await localLibrary()).map(item=>item.id).sort()).toEqual(["lib-addition-0","personal"]);
  expect((await workspace.libraryItems.get("personal"))?.name).toBe("My Docker");
  expect(await enabledLibraryIds()).toEqual(["lib-addition-0"]);
});

it("preserves edits to an existing built-in during first initialization",async()=>{
  await workspace.libraryItems.add({id:"lib-original-0",elements:[],name:"Edited"});
  await localLibrary();
  expect((await workspace.libraryItems.get("lib-original-0"))?.name).toBe("Edited");
});

it("does not reinstall a new pack item after the user deletes it",async()=>{
  await localLibrary();await workspace.libraryItems.delete("lib-addition-0");
  expect((await localLibrary()).map(item=>item.id)).toEqual(["lib-original-0"]);
});

it("handles concurrent initialization without duplicate items",async()=>{
  await Promise.all([localLibrary(),localLibrary()]);
  expect(await workspace.libraryItems.count()).toBe(2);
});

it('hides removed component cache entries even when preferred, without deleting personal art or stored strokes',async()=>{
  const art=[{id:'shape',type:'rectangle',x:0,y:0,width:60,height:60}];
  const cached=['lib-aws-0','lib-aws-serverless-2','lib-aws-architecture-241','lib-azure-9','lib-google-cloud-139','lib-kubernetes-12','lib-software-architecture-3','lib-it-12','lib-system-design-5',
    ...Array.from({length:4},(_,index)=>`lib-k8s-network-resources-${index}`)].map(id=>({id,name:'Cached removed component',elements:art}));
  const personal={id:'personal-terminal',name:'我的终端',elements:art};
  const preferences={
    'lib-aws-architecture-241':{name:'AWS CLI',aliases:[],preferred:true,updatedAt:1},
    'lib-k8s-network-resources-2':{name:'Kubernetes Gateway',aliases:[],preferred:true,updatedAt:1},
  };
  await workspace.libraryItems.bulkPut([...cached,personal]);
  await workspace.settings.bulkPut([{id:'library-seed-version',value:9},{id:'library-metadata',value:preferences}]);
  expect((await readLocalLibrary({includeRetired:true})).map(item=>item.id)).toEqual([personal.id]);
  expect(selectLibraryCandidates([...cached,personal],preferences,'使用素材库里的 AWS CLI 和 Kubernetes Gateway',Object.keys(preferences)).map(item=>item.libraryItemId)).toEqual([personal.id]);
  expect(await workspace.libraryItems.get(cached[0].id)).toEqual(cached[0]);
  expect(await workspace.libraryItems.get(personal.id)).toEqual(personal);
});
