import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {libraryCatalog,libraryDesignCatalog} from './catalog';
import {activeBuiltin,builtinDefinition} from './builtinSelection';
import {selectLibraryCandidates} from './candidates';
import {browseCategory} from './browseCategories';
import {executeNativeLibraryTool,trackedLibraryTool} from '@/lib/server/nativeLibraryTools';
import type {LibraryToolEvent} from '@/lib/shared/libraryActivity';
const elements=[{id:'shape',type:'rectangle',x:0,y:0,width:50,height:50}];

it('makes each new community item discoverable from editable artwork and a named request',()=>{
 const packs=libraryCatalog.packs.filter(pack=>pack.seedVersion===20);
 expect(packs).toHaveLength(28);
 const enabled=libraryDesignCatalog();
 const items=packs.flatMap(pack=>{
  const {libraryItems}=JSON.parse(readFileSync('public'+pack.url,'utf8')) as {libraryItems:{elements:typeof elements}[]};
  return libraryCatalog.items.filter(item=>item.packId===pack.id).map(item=>({
   id:item.id,name:item.name,elements:libraryItems[item.itemIndex].elements,
  }));
 });
 expect(items).toHaveLength(362);
 for(const item of items){
  expect(browseCategory(item.id),item.id).toBeDefined();
  const pool=selectLibraryCandidates([item],{},`使用素材库里的 ${item.name}`,[],{catalogue:true});
  expect(pool.map(candidate=>candidate.libraryItemId),item.id).toEqual([item.id]);
  expect(enabled.some(candidate=>candidate.libraryItemId===item.id),item.id).toBe(true);
  expect(executeNativeLibraryTool('get_library_items',{ids:[item.id]},pool).missing).toEqual([]);
 }
});

it('finds bilingual specialist names and keeps fixed reference charts out of unrelated requests',()=>{
 const pool=libraryDesignCatalog();
 const queries=['平开门','黑桃A','元素周期表','蝶阀','高音谱号','UML 聚合关系'];
 const results=executeNativeLibraryTool('search_library',{queries},pool).results;
 expect(results?.map(result=>result.items[0]?.name)).toEqual([
  'Hinged door swing','Ace of spades','元素周期表','Butterfly valve','Treble clef','UML aggregation',
 ]);
 const periodic={id:'lib-periodic-table-0',name:'元素周期表',elements};
 expect(selectLibraryCandidates([periodic],{},'画一张氨基分子示意图',[],{catalogue:true})).toEqual([]);
 expect(selectLibraryCandidates([periodic],{},'画一张元素周期表',[],{catalogue:true}))
  .toMatchObject([{libraryItemId:periodic.id}]);
});

it('keeps the whole enabled directory available to lookup beyond the former 500 item cutoff',()=>{
 const items=Array.from({length:1200},(_,index)=>({id:`personal-${index}`,name:`Object ${index}`,elements}));
 const pool=selectLibraryCandidates(items,{},'画一张图',[],{catalogue:true});
 expect(pool).toHaveLength(1200);
 expect(executeNativeLibraryTool('search_library',{queries:[pool.at(-1)!.name]},pool).results?.[0].items.map(item=>item.libraryItemId)).toContain(pool.at(-1)!.libraryItemId);
 const tooMany=Array.from({length:2001},(_,i)=>({id:`custom-${i}`,name:`Object ${i}`,elements}));
 expect(()=>selectLibraryCandidates(tooMany,{},'画图',[],{catalogue:true})).toThrow('当前启用素材过多');
});

it('adds rare named products and UI stocks without turning fixed examples into parameterized drawings',()=>{
 expect(libraryCatalog.items.filter(item=>activeBuiltin(item.id))).toHaveLength(1333);
 const pool=libraryDesignCatalog();
 expect(executeNativeLibraryTool('search_library',{queries:['AWS Cost Explorer','Google Cloud Cloud Tasks','表单按钮','三档定价卡片示例']},pool)
  .results?.map(row=>row.items[0]?.libraryItemId)).toEqual(['lib-aws-architecture-237','lib-google-cloud-67','lib-form-controls-0','lib-web-components-8']);
 expect(browseCategory('lib-aws-architecture-237')).toBe('aws');expect(browseCategory('lib-form-controls-0')).toBe('forms');
 expect(builtinDefinition('lib-web-components-8')?.template).toBe(true);
 const items=libraryCatalog.items.map(item=>({id:item.id,name:item.name,elements}));
 expect(selectLibraryCandidates(items,{},'为公司设计19、99、199三档价格',[],{catalogue:true}).map(item=>item.libraryItemId)).not.toContain('lib-web-components-8');
 expect(selectLibraryCandidates(items,{},'使用素材库中的三档定价卡片示例',[],{catalogue:true}).map(item=>item.libraryItemId)).toContain('lib-web-components-8');
});

it('reports actual lookup progress, empty results and failures without claiming use',()=>{
 const events:LibraryToolEvent[]=[],notify=(event:LibraryToolEvent)=>events.push(event),pool=libraryDesignCatalog();
 trackedLibraryTool('search_library',{queries:['AWS Cost Explorer']},pool,notify);
 expect(events.map(event=>event.call.state)).toEqual(['running','complete']);
 expect(events[0].call.id).toBe(events[1].call.id);expect(events[1].call.matches[0].name).toBe('AWS Cost Explorer');
 expect(events[1].call).not.toHaveProperty('used');
 trackedLibraryTool('search_library',{queries:['nonexistent-library-fixture']},pool,notify);
 expect(events.at(-1)?.call.matches).toEqual([]);expect(events.at(-1)?.call.state).toBe('complete');
 expect(()=>trackedLibraryTool('search_library',{queries:[]},pool,notify)).toThrow();
 expect(events.at(-1)?.call.state).toBe('error');
});

it('looks up specialist symbols across languages and sorts mixed-source assets by function',()=>{
 const checks=[
  ['Azure 应用程序网关','lib-azure-network-8','azure'],
  ['K8s Pod','lib-k8s-resources-18','kubernetes'],
  ['XOR gate','lib-logic-gates-5','logic'],
  ['BPMN exclusive gateway','lib-bpmn-notation-28','bpmn'],
  ['DFD external entity','lib-dfd-notation-3','dfd'],
  ['paper clip','lib-office-objects-13','office'],
 ] as const;
 const pool=libraryDesignCatalog();
 const results=executeNativeLibraryTool('search_library',{queries:checks.map(([query])=>query)},pool).results;
 expect(results?.map(row=>row.items[0]?.libraryItemId)).toEqual(checks.map(([,id])=>id));
 for(const [,id,category] of checks)expect(browseCategory(id)).toBe(category);
 expect(browseCategory('lib-software-architecture-5')).toBe('web');
 expect(browseCategory('lib-software-architecture-6')).toBe('hardware');
 expect(browseCategory('lib-software-architecture-1')).toBe('data');
 expect(browseCategory('lib-virtual-machine-0')).toBe('virtualization');
 expect(browseCategory('lib-vmware-platform-12')).toBe('vmware');
 expect(browseCategory('lib-oracle-cloud-7')).toBe('oci');
 expect(browseCategory('lib-aws-architecture-99')).toBe('architecture');
});

it('distinguishes the new Kubernetes and VMware entries from generic objects and explicit templates',()=>{
 const pool=libraryDesignCatalog();
 const k8s=executeNativeLibraryTool('search_library',{library:'kubernetes',queries:['StatefulSet','NetworkPolicy','Node','kube-apiserver']},pool);
 expect(k8s.results?.map(row=>row.items[0]?.libraryItemId)).toEqual([
  'lib-k8s-topology-1','lib-k8s-topology-5','lib-k8s-topology-17','lib-k8s-topology-11',
 ]);
 expect(browseCategory('lib-k8s-topology-1')).toBe('kubernetes');
 expect(browseCategory('lib-vmware-network-details-0')).toBe('architecture');
 expect(browseCategory('lib-vmware-network-details-1')).toBe('vmware');
 const stock=libraryCatalog.items.find(i=>i.id==='lib-vmware-network-details-1')!;
 const items=[{id:stock.id,name:stock.name,elements}];
 expect(selectLibraryCandidates(items,{},'画一张普通 NSX Edge 拓扑',[],{catalogue:true})).toEqual([]);
 expect(selectLibraryCandidates(items,{},'使用素材库中的 VMware NSX Edge 节点接口示例',[],{catalogue:true}))
  .toMatchObject([{libraryItemId:stock.id}]);
});

it('does not reinterpret generic service, task, event, stream or console roles as named cloud resources',()=>{
 const items=libraryCatalog.items.map(item=>({id:item.id,name:item.name,elements}));
 const ids=selectLibraryCandidates(items,{},'Draw a User Service handling a Task and an Event in a Stream, with a Console').map(item=>item.libraryItemId);
 for(const id of ['lib-aws-architecture-57','lib-aws-architecture-101','lib-aws-architecture-102','lib-aws-architecture-111','lib-google-cloud-74'])expect(ids).not.toContain(id);
});
