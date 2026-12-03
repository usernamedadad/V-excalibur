import 'fake-indexeddb/auto';
import {readFileSync} from 'node:fs';
import {afterAll,beforeEach,expect,it,vi} from 'vitest';
import {workspace} from '@/lib/local/database';
import {libraryCatalog} from './catalog';
import {seedBuiltinLibrary} from './load';
import {selectLibraryCandidates} from './candidates';
import {designLibraryItemSchema} from './metadata';
import {browseCategory} from './browseCategories';
import type {LibraryItems} from '@excalidraw/excalidraw/types';

const packs=libraryCatalog.packs.filter(pack=>pack.id.startsWith('drwnio-'));
const read=(id:string)=>JSON.parse(readFileSync(`public/libraries/${id}.excalidrawlib`,'utf8')).libraryItems;
const geometry=[{id:'art',type:'rectangle',x:0,y:0,width:70,height:70}];
const items=libraryCatalog.items.map(item=>({id:item.id,name:item.name,elements:geometry}));
const select=(prompt:string)=>selectLibraryCandidates(items,{},prompt);
beforeEach(async()=>{await workspace.libraryItems.clear();await workspace.settings.clear();});
afterAll(()=>workspace.close());

it('adds authored native emotion drawings and hardware rather than additional product logos',()=>{
 expect(packs.map(pack=>pack.id).sort()).toEqual(['drwnio-hardware','drwnio-storytelling']);
 const characters=read('drwnio-storytelling'),hardware=read('drwnio-hardware');
 expect(characters).toHaveLength(15);expect(hardware).toHaveLength(2);
 expect(characters.every((item:{elements:{type:string}[]})=>item.elements.length>10)).toBe(true);
 for(const [i,item] of hardware.entries())expect(item.elements.filter((part:{type:string})=>part.type==='text').map((part:{text:string})=>part.text)).toEqual([i?'GPU':'CPU']);
 for(const item of [...characters,...hardware])expect(item.elements.every((part:{type:string})=>['rectangle','ellipse','diamond','line','arrow','text','freedraw'].includes(part.type))).toBe(true);
 const sourceIds=characters.map((item:{elements:{id:string}[]})=>item.elements.map(part=>part.id).sort().join(','));
 expect(new Set(sourceIds).size).toBe(characters.length);
 expect(libraryCatalog.items.filter(item=>item.packId.startsWith('drwnio-')).some(item=>/github|python/i.test(item.name))).toBe(false);
});

it('offers an emotion or processor when it is meaningful, without turning hardware into LLM artwork',()=>{
 for(const [prompt,id] of [['电脑前生气的人物','lib-drwnio-storytelling-2'],['画 CPU 与 GPU 的分工','lib-drwnio-hardware-0'],['画 CPU 与 GPU 的分工','lib-drwnio-hardware-1']]){
  expect(select(prompt).map(item=>item.libraryItemId)).toContain(id);
 }
 for(const prompt of ['RAG 离线索引与 LLM 生成','绘制订单支付微服务'])expect(select(prompt).some(item=>item.libraryItemId.startsWith('lib-drwnio-'))).toBe(false);
 for(const item of select('悲伤、困惑、惊讶、灵感、CPU 和 GPU'))expect(designLibraryItemSchema.parse(item)).toEqual(item);
 expect(browseCategory('lib-drwnio-hardware-1')).toBe('hardware');
 expect(browseCategory('lib-drwnio-storytelling-2')).toBe('people');
});

it('upgrades an existing version-ten library without reinstalling earlier deletions or overwriting personal edits',async()=>{
 await workspace.settings.put({id:'library-seed-version',value:10});
 const personal={id:'personal-drawing',name:'自己的图形',elements:geometry};
 await workspace.libraryItems.put(personal);
 const loader=vi.fn(async(id:string)=>read(id).map((item:Record<string,unknown>,i:number)=>({...item,id:`lib-${id}-${i}`})) as LibraryItems);
 await seedBuiltinLibrary(loader);
 expect(loader.mock.calls.map(([id])=>id).filter(id=>libraryCatalog.packs.some(pack=>pack.id===id&&pack.seedVersion<=19)).sort()).toEqual(['algorithms','awesome-icons','aws-architecture','azure-compute','azure-network','azure-services','azure-storage','bpmn-notation','circuit-components','computers','database-engineering','dfd-notation','drwnio-hardware','drwnio-storytelling','electrical','form-controls','google-cloud','k8s-resources','k8s-topology','lofi-ui','logic-gates','messaging-parts','office-objects','oracle-cloud','rack-hardware','virtual-machine','virtualization','vmware-network-details','vmware-platform','web-components']);
 expect(await workspace.libraryItems.get('lib-logos-4')).toBeUndefined();
 expect(await workspace.libraryItems.get(personal.id)).toEqual(personal);
 await workspace.libraryItems.delete('lib-drwnio-storytelling-0');loader.mockClear();
 await seedBuiltinLibrary(loader);expect(loader).not.toHaveBeenCalled();
 expect(await workspace.libraryItems.get('lib-drwnio-storytelling-0')).toBeUndefined();
});
