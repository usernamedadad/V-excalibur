import 'fake-indexeddb/auto';
import {afterAll,beforeEach,expect,it} from 'vitest';
import {workspace} from '@/lib/local/database';
import {libraryCatalog} from './catalog';
import {activeBuiltin,builtinDefinition} from './builtinSelection';
import {localLibrary} from './load';
import {persistLibraryItems} from './personal';
import {selectLibraryCandidates} from './candidates';

const shape=[{id:'shape',type:'rectangle',x:0,y:0,width:50,height:50}];
const items=libraryCatalog.items.map(i=>({id:i.id,name:i.name,elements:shape}));
beforeEach(async()=>{await workspace.libraryItems.clear();await workspace.settings.clear();await workspace.settings.put({id:'library-seed-version',value:Math.max(...libraryCatalog.packs.map(pack=>pack.seedVersion))});});
afterAll(()=>workspace.close());

it('retrieves the added brands by exact identities, without treating generic capabilities as brands',()=>{
  const get=(text:string)=>selectLibraryCandidates(items,{},text);
  for(const name of ['Mailchimp','Stripe','WordPress','Canva','Power BI','SharePoint','Dataverse','Power Apps']){
    expect(get('绘制 '+name).some(i=>[i.name,...(i.aliases||[])].some(s=>s.toLowerCase()===name.toLowerCase())),name).toBe(true);
  }
  for(const prompt of ['画一个邮件营销和自动化集成流程','用图说明域名与服务器关系','用户通过 API 网关访问服务']){
    expect(get(prompt).some(i=>/^lib-(common-web-apps|microsoft-apps)-/.test(i.libraryItemId))).toBe(false);
  }
  expect(get('邮件发送流程').some(i=>i.libraryItemId==='lib-it-29')).toBe(false);
  expect(get('绘制 BPMN 邮件发送流程').some(i=>i.libraryItemId==='lib-it-29')).toBe(false);
  expect(get('使用素材库里的 BPMN Message 图案').some(i=>i.libraryItemId==='lib-it-29')).toBe(true);
  expect(get('API 网关连接业务服务').some(i=>i.libraryItemId.startsWith('lib-network-'))).toBe(false);
  expect(get('画局域网网络拓扑，含交换机和路由器').some(i=>i.libraryItemId==='lib-network-6')).toBe(true);
});

it('preserves reviewed brand variants including the restored architecture collection',()=>{
  for(const family of ['python','kafka','kubernetes','github','react','vue','php','visual-studio-code']){
    expect(libraryCatalog.items.filter(i=>activeBuiltin(i.id)&&builtinDefinition(i.id)?.family===family),family).toHaveLength(1);
  }
  expect(libraryCatalog.items.filter(i=>activeBuiltin(i.id)&&builtinDefinition(i.id)?.family==='tensorflow')).toHaveLength(2);
  expect(libraryCatalog.items.filter(i=>activeBuiltin(i.id)&&builtinDefinition(i.id)?.family==='docker').map(i=>i.id).sort()).toEqual(['lib-architecture-1','lib-logos-4']);
});

it('uses one built-in collection and ignores the former specialist visibility switch',async()=>{
  await workspace.libraryItems.bulkPut([{id:'lib-electrical-0',elements:shape},{id:'lib-software-architecture-1',elements:shape},{id:'lib-wireframe-47',elements:shape},{id:'personal-one',elements:shape}]);
  await workspace.settings.put({id:'library-specialist-enabled',value:false});
  expect((await localLibrary()).map(i=>i.id)).toEqual(['lib-electrical-0','lib-software-architecture-1','personal-one']);
  await persistLibraryItems(await localLibrary());
  expect(await workspace.libraryItems.get('lib-wireframe-47')).toBeDefined();
  await persistLibraryItems((await localLibrary()).filter(i=>i.id!=='lib-electrical-0'));
  expect(await workspace.libraryItems.get('lib-electrical-0')).toBeUndefined();
});

it('keeps a preferred archived source without re-enabling all basic symbols',async()=>{
  await workspace.libraryItems.bulkPut([{id:'lib-wireframe-41',elements:shape},{id:'lib-wireframe-47',elements:shape}]);
  await workspace.settings.put({id:'library-metadata',value:{'lib-wireframe-41':{name:'常用放大镜',aliases:[],preferred:true,updatedAt:1}}});
  expect((await localLibrary()).map(i=>i.id)).toEqual(['lib-wireframe-41']);
});

it('hides only the removed line database from old caches while preserving personal copies and archived geometry',async()=>{
 const removed={id:'lib-it-18',elements:shape};
 const personal={id:'personal-database',elements:shape};
 await workspace.libraryItems.bulkPut([removed,personal,{id:'lib-software-architecture-1',elements:shape}]);
 await workspace.settings.put({id:'library-metadata',value:{[removed.id]:{name:'Database',aliases:[],preferred:true,updatedAt:1}}});
 for(const options of [undefined,{includeRetired:true}]){
  expect((await localLibrary(options)).map(item=>item.id)).toEqual(['lib-software-architecture-1',personal.id]);
 }
 expect(selectLibraryCandidates([removed,personal],{},'使用素材库里的 Database 图案',[removed.id]).map(item=>item.libraryItemId)).not.toContain(removed.id);
 await persistLibraryItems(await localLibrary());
 expect(await workspace.libraryItems.get(removed.id)).toEqual({...removed,status:'published'});
 expect(await workspace.libraryItems.get(personal.id)).toEqual(personal);
 expect(activeBuiltin('lib-software-architecture-1')).toBe(true);
});

it('restores complete document and database artwork and includes the Microsoft 365 collection',()=>{
 const get=(text:string)=>selectLibraryCandidates(items,{},text).map(i=>i.libraryItemId);
 expect(get('解释 RAG 的离线索引与在线检索')).toEqual(expect.arrayContaining(['lib-developer-icons-1','lib-software-architecture-1']));
 expect(get('解释 RAG 的离线索引与在线检索')).not.toContain('lib-developer-icons-3');
 expect(get('绘制 Word、Excel、OneNote、Microsoft Teams、Microsoft 365 的工具介绍')).toEqual(expect.arrayContaining(['lib-microsoft-365-20','lib-microsoft-365-18','lib-microsoft-365-25','lib-microsoft-365-33']));
 for(const id of ['lib-software-architecture-1','lib-developer-icons-1','lib-developer-icons-4','lib-microsoft-365-21'])expect(activeBuiltin(id)).toBe(true);
 for(const id of ['lib-it-40','lib-wireframe-47','lib-electrical-2','lib-microsoft-365-34'])expect(activeBuiltin(id)).toBe(false);
});
