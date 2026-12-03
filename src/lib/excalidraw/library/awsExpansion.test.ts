import 'fake-indexeddb/auto';
import {readFileSync} from 'node:fs';
import {afterAll,beforeEach,expect,it,vi} from 'vitest';
import type {LibraryItems} from '@excalidraw/excalidraw/types';
import {workspace} from '@/lib/local/database';
import {executeNativeLibraryTool} from '@/lib/server/nativeLibraryTools';
import {libraryCatalog,libraryDesignCatalog} from './catalog';
import {activeBuiltin,prepareBuiltinItem} from './builtinSelection';
import {seedBuiltinLibrary} from './load';
import {selectLibraryCandidates} from './candidates';

const pack=libraryCatalog.packs.find(p=>p.id==='aws-architecture')!;
const source=JSON.parse(readFileSync('public'+pack.url,'utf8')).libraryItems;
const raw=source.map((item:Record<string,unknown>,i:number)=>({...item,id:`lib-aws-architecture-${i}`})) as LibraryItems;
beforeEach(async()=>{await workspace.libraryItems.clear();await workspace.settings.clear();});
afterAll(()=>workspace.close());

it('makes reviewed AWS products discoverable by real names while keeping ordinary roles vendor-neutral',()=>{
 const candidates=selectLibraryCandidates(raw,{},'画一个 AWS 架构图',[],{catalogue:true});
 const pool=libraryDesignCatalog(candidates.map(item=>item.libraryItemId));
 const result=executeNativeLibraryTool('search_library',{queries:['AWS API网关','AWS对象存储','文档数据库','EC2','SQS']},pool);
 expect(result.results?.map(row=>row.items[0]?.libraryItemId)).toEqual([
  'lib-aws-architecture-233','lib-aws-architecture-74','lib-aws-architecture-53','lib-aws-architecture-78','lib-aws-architecture-106',
 ]);
 expect(selectLibraryCandidates(raw,{},'用户服务、订单服务、支付服务、缓存和 API 网关').some(item=>/^AWS /.test(item.name))).toBe(false);
 expect(selectLibraryCandidates(raw,{},'AWS架构，包含缓存与 API 网关').map(item=>item.libraryItemId))
  .toEqual(expect.arrayContaining(['lib-aws-architecture-65','lib-aws-architecture-233']));
 for(const id of ['lib-aws-architecture-74','lib-aws-architecture-87','lib-aws-architecture-233']){
  const original=raw.find(item=>item.id===id)!,snapshot=structuredClone(original),prepared=prepareBuiltinItem(original);
  expect(prepared.elements.some(element=>element.type!=='text')).toBe(true);
  expect(prepared.elements.filter(element=>element.type!=='text')).toEqual(original.elements.filter(element=>element.type!=='text'));
  expect(original).toEqual(snapshot);
 }
});

it('upgrades version twelve once without replacing edited artwork or restoring deleted old AWS references',async()=>{
 const edited={...raw[53],name:'我的文档数据库',elements:[{...raw[53].elements[0],x:321}]};
 const personal={...raw[74],id:'personal-store',name:'我的存储'};
 await workspace.libraryItems.bulkPut([edited,personal]);
 await workspace.settings.bulkPut([{id:'library-initialized',value:true},{id:'library-seed-version',value:12}]);
 const loader=vi.fn(async(id:string)=>{if(id==='aws-architecture')return raw;const p=libraryCatalog.packs.find(p=>p.id===id)!;return JSON.parse(readFileSync('public'+p.url,'utf8')).libraryItems.map((item:Record<string,unknown>,i:number)=>({...item,id:`lib-${id}-${i}`})) as LibraryItems;});
 await seedBuiltinLibrary(loader);
 expect(await workspace.libraryItems.get(edited.id)).toEqual(edited);
 expect(await workspace.libraryItems.get(personal.id)).toEqual(personal);
 for(const index of [32,34,97,99])expect(await workspace.libraryItems.get(`lib-aws-architecture-${index}`)).toBeUndefined();
 expect((await workspace.libraryItems.toArray()).filter(item=>item.id.startsWith('lib-aws-architecture-')&&activeBuiltin(item.id))).toHaveLength(236);
 expect((await workspace.settings.get('library-seed-version'))?.value).toBe(Math.max(...libraryCatalog.packs.map(pack=>pack.seedVersion)));
 await workspace.libraryItems.delete('lib-aws-architecture-74');loader.mockClear();
 await seedBuiltinLibrary(loader);
 expect(loader).not.toHaveBeenCalled();expect(await workspace.libraryItems.get('lib-aws-architecture-74')).toBeUndefined();
});
