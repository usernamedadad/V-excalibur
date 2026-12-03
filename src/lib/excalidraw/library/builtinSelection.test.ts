import 'fake-indexeddb/auto';
import {readFileSync} from 'node:fs';
import {afterAll,beforeEach,expect,it,vi} from 'vitest';
import {workspace} from '@/lib/local/database';
import {catalogItems,libraryCatalog,libraryDesignCatalog} from './catalog';
import {activeBuiltin,builtinDefinition,prepareBuiltinItem} from './builtinSelection';
import {localLibrary,seedBuiltinLibrary} from './load';
import {persistLibraryItems} from './personal';
import {instantiateLibrary} from './instantiate';
import {selectLibraryCandidates} from './candidates';

vi.mock('@excalidraw/excalidraw',()=>({restoreLibraryItems:(items:unknown)=>items,
  restoreElements:(items:unknown)=>items,
  getCommonBounds:(parts:Record<string,number>[])=>[Math.min(...parts.map(p=>p.x)),Math.min(...parts.map(p=>p.y)),
    Math.max(...parts.map(p=>p.x+p.width)),Math.max(...parts.map(p=>p.y+p.height))]}));

type SourceItem = { elements: { id: string; type: string; text?: string; [key: string]: unknown }[]; [key: string]: unknown };
const packSources = new Map<string, { libraryItems: SourceItem[] }>();
function source(id:string) {
  const row=catalogItems.get(id)!;
  const pack=libraryCatalog.packs.find(p=>p.id===row.packId)!;
  if (!packSources.has(pack.id)) packSources.set(pack.id, JSON.parse(readFileSync('public'+pack.url,'utf8')));
  return {...structuredClone(packSources.get(pack.id)!.libraryItems[row.itemIndex]),id};
}
beforeEach(async()=>{
  await workspace.libraryItems.clear();await workspace.settings.clear();
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>new Response(readFileSync('public'+url,'utf8'))));
});
afterAll(()=>{workspace.close();vi.unstubAllGlobals();});

it('caps reviewed identity families at two active variants and preserves exact old IDs',()=>{
  const families=new Map<string,string[]>();
  for(const item of libraryCatalog.items) {
    if(!activeBuiltin(item.id))continue;
    const key=builtinDefinition(item.id)!.family;
    families.set(key,[...(families.get(key)||[]),item.id]);
  }
  expect([...families.values()].every(items=>items.length<=2)).toBe(true);
  expect(catalogItems.has('lib-wireframe-47')).toBe(true);
  expect(libraryDesignCatalog().some(item=>item.libraryItemId==='lib-wireframe-47')).toBe(false);
  expect(libraryDesignCatalog(['lib-wireframe-47'])).toHaveLength(1);
});

it.each(['lib-architecture-8','lib-it-22','lib-it-12','lib-it-20','lib-it-21','lib-it-18'])
('removes reviewed generic captions from %s without changing its authored drawing',id=>{
  const original=source(id),snapshot=structuredClone(original),cleaned=prepareBuiltinItem(original);
  const captionIds=new Set(builtinDefinition(id)?.captionIds);
  expect(captionIds.size).toBeGreaterThan(0);
  expect(cleaned.elements.some((part:{id:string})=>captionIds.has(part.id))).toBe(false);
  expect(cleaned.elements.filter((part:{type:string})=>part.type!=='text'))
    .toEqual(original.elements.filter((part:{type:string})=>part.type!=='text'));
  expect(original).toEqual(snapshot);
});

it('keeps brand lettering, user-authored replacements and unrelated personal captions',()=>{
  const branded=source('lib-data-science-logos-0');
  expect(prepareBuiltinItem(branded).elements).toEqual(branded.elements);
  expect(branded.elements.some((e:{text?:string})=>e.text==='pandas')).toBe(true);
  const phone=source('lib-architecture-8');
  const ids=new Set(builtinDefinition(phone.id)?.captionIds);
  phone.elements=phone.elements.map(e=>ids.has(e.id)?{...e,text:'我的测试手机'}:e);
  expect(prepareBuiltinItem(phone).elements).toEqual(phone.elements);
  expect(prepareBuiltinItem({...phone,id:'personal-phone'})).toEqual({...phone,id:'personal-phone'});
});

it('keeps the complete IUPAC periodic table while correcting the source artwork', () => {
  const original = source('lib-periodic-table-0');
  const prepared = prepareBuiltinItem(original);
  const text = prepared.elements.flatMap(part => part.text ? [part.text] : []);
  expect(text.filter(value => /^\d+$/.test(value)).map(Number).sort((a, b) => a - b))
    .toEqual(Array.from({ length: 118 }, (_, i) => i + 1));
  expect(text.filter(value => value === 'Mg')).toHaveLength(1);
  expect(text.filter(value => value === 'Mn')).toHaveLength(1);
  expect(text).not.toContain('Uue');
  expect(text).not.toContain('Ubn');
  expect(original.elements.some(part => part.text === 'Uue')).toBe(true);
});

it('adds new packs to a version-four workspace without losing archived or personal geometry',async()=>{
  await workspace.settings.put({id:'library-seed-version',value:4});
  await workspace.settings.put({id:'library-initialized',value:true});
  const phone=source('lib-architecture-8'),archived=source('lib-wireframe-47');
  const personal={...source('lib-it-12'),id:'personal-example',name:'我的人物'};
  await workspace.libraryItems.bulkAdd([phone,archived,personal]);
  await seedBuiltinLibrary(async id=>{
    const pack=libraryCatalog.packs.find(p=>p.id===id)!;
    return JSON.parse(readFileSync('public'+pack.url,'utf8')).libraryItems.map((item:Record<string,unknown>,i:number)=>({...item,id:`lib-${id}-${i}`}));
  });
  const visible=await localLibrary();
  expect(visible.some(item=>item.id==='lib-data-science-logos-0')).toBe(true);
  expect(visible.some(item=>item.id===archived.id)).toBe(false);
  expect(visible.some(item=>item.id===phone.id)).toBe(true);
  expect((await localLibrary({includeRetired:true})).find(item=>item.id===phone.id)?.elements.some(e=>e.type==='text'&&e.text==='Device')).toBe(false);
  await persistLibraryItems(visible);
  expect((await workspace.libraryItems.get(archived.id))?.elements).toEqual(archived.elements);
  expect((await workspace.libraryItems.get(personal.id))?.elements).toEqual(personal.elements);
  expect((await workspace.settings.get('library-seed-version'))?.value).toBe(Math.max(...libraryCatalog.packs.map(pack=>pack.seedVersion)));
});

it('adds FastConnect to a version-21 workspace while retaining personal art', async () => {
  await workspace.settings.put({ id: 'library-seed-version', value: 21 });
  const personal = { ...source('lib-it-12'), id: 'personal-fastconnect-test', name: 'My drawing' };
  await workspace.libraryItems.put(personal);
  await seedBuiltinLibrary(async id => libraryCatalog.items.filter(item => item.packId === id).map(item => source(item.id)) as never);
  expect(await workspace.libraryItems.get('lib-system-symbols-10')).toBeTruthy();
  expect((await workspace.libraryItems.get(personal.id))?.elements).toEqual(personal.elements);
});

it('honours an existing personal preference for an otherwise retired built-in',async()=>{
  const archived=source('lib-it-4');
  await workspace.libraryItems.add(archived);
  await workspace.settings.put({id:'library-seed-version',value:Math.max(...libraryCatalog.packs.map(pack=>pack.seedVersion))});
  await workspace.settings.put({id:'library-metadata',value:{[archived.id]:{name:'保留音符',aliases:[],preferred:true,updatedAt:1}}});
  expect((await localLibrary()).map(item=>item.id)).toContain(archived.id);
});

it('uses the same clean artwork for manual insertion and retains an authored brand wordmark',async()=>{
  await workspace.libraryItems.bulkAdd([source('lib-architecture-8'),source('lib-data-science-logos-0')]);
  const phone=await instantiateLibrary({id:'phone',libraryItemId:'lib-architecture-8',x:10,y:10,width:100,height:100});
  expect(phone.some(e=>e.text==='Device')).toBe(false);
  const pandas=await instantiateLibrary({id:'pandas',libraryItemId:'lib-data-science-logos-0',x:10,y:10,width:150,height:100},{businessCaption:true});
  expect(pandas.some(e=>e.text==='pandas')).toBe(true);
});

it('retrieves concrete product identities while keeping hardware and generic models in their actual roles',()=>{
  const items=libraryCatalog.items.map(item=>source(item.id));
  const get=(prompt:string)=>selectLibraryCandidates(items,{},prompt);
  for(const name of ['TensorFlow','Redis','PostgreSQL','RabbitMQ','Jupyter','Obsidian','Terraform']) {
    expect(get('绘制 '+name).some(item=>item.name.toLowerCase()===name.toLowerCase())).toBe(true);
  }
  const ordinary=get('电商架构：用户服务、支付服务、API 网关、设备领用、数据模型');
  for(const id of ['lib-architecture-8','lib-it-22','lib-it-20','lib-it-9','lib-it-17']) {
    expect(ordinary.map(item=>item.libraryItemId)).not.toContain(id);
  }
  expect(get('画一台塔式服务器').map(item=>item.libraryItemId)).toContain('lib-it-20');
  expect(get('画一部智能手机').map(item=>item.libraryItemId)).toContain('lib-architecture-8');
  expect(get('使用素材库里的智能手机图案').map(item=>item.libraryItemId)).toContain('lib-architecture-8');
});
