import 'fake-indexeddb/auto';
import {readFileSync} from 'node:fs';
import {afterAll,beforeEach,expect,it,vi} from 'vitest';
import {workspace} from '@/lib/local/database';
import {libraryCatalog,catalogItems} from './catalog';
import {builtinDefinition,prepareBuiltinItem,activeBuiltin} from './builtinSelection';
import {selectLibraryCandidates} from './candidates';
import {seedBuiltinLibrary} from './load';
import {persistLibraryItems} from './personal';
import type {LibraryItems} from '@excalidraw/excalidraw/types';

const geometry=[{id:'shape',type:'rectangle',x:0,y:0,width:80,height:80}];
const items=libraryCatalog.items.map(item=>({id:item.id,name:item.name,elements:geometry}));
const select=(prompt:string)=>selectLibraryCandidates(items,{},prompt).map(i=>i.libraryItemId);
const ids=(pack:string)=>libraryCatalog.items.filter(i=>i.packId===pack&&activeBuiltin(i.id)).map(i=>i.id);
function raw(id:string) {
  const row=catalogItems.get(id)!,pack=libraryCatalog.packs.find(p=>p.id===row.packId)!;
  return {...JSON.parse(readFileSync('public'+pack.url,'utf8')).libraryItems[row.itemIndex],id};
}

beforeEach(async()=>{await workspace.libraryItems.clear();await workspace.settings.clear();});
afterAll(()=>workspace.close());

it('adds subject coverage without importing every pose or incomplete component',()=>{
  expect(ids('biology')).toHaveLength(4);
  expect(ids('electrical')).toHaveLength(13);
  expect(ids('network-locations')).toHaveLength(5);
  expect(ids('expressive-people')).toHaveLength(2);
  expect(ids('aws-serverless')).toHaveLength(0);
  expect(activeBuiltin('lib-electrical-2')).toBe(false);
  expect(activeBuiltin('lib-aws-3')).toBe(false);
});

it('retrieves relevant references for new Chinese subjects',()=>{
  expect(select('画一张生物科普图，介绍病毒、细菌、动物细胞和人脑')).toEqual(expect.arrayContaining(ids('biology')));
  expect(select('画数据中心与公司总部的网络部署图')).toEqual(expect.arrayContaining(['lib-network-locations-0','lib-network-locations-4']));
  expect(select('用讲解人物和思考人物辅助说明')).toEqual(expect.arrayContaining(ids('expressive-people')));
  expect(select('画电气电路图，包含光伏板、带铁芯变压器、电感、电阻、接地符号')).toEqual(expect.arrayContaining(['lib-electrical-0','lib-electrical-4','lib-electrical-6','lib-electrical-10','lib-electrical-11']));
});

it('keeps product identities and specialist symbols out of generic system requests',()=>{
  const prompt='电商微服务架构，API 网关连接用户、商品、订单、支付、库存，数据库与消息队列提供支持';
  const result=select(prompt);
  for(const pack of ['biology','electrical','aws-serverless','expressive-people','network-locations']) {
    expect(result.some(id=>id.startsWith('lib-'+pack+'-'))).toBe(false);
  }
  expect(select('软件熔断与降级，circuit breaker 控制 API 网关流量')).not.toContain('lib-electrical-7');
  expect(select('比较 Microsoft Office 软件与网页编辑器')).not.toContain('lib-network-locations-1');
  expect(select('计算机病毒防护流程')).not.toContain('lib-biology-0');
});

it('does not offer removed AWS packs even when named explicitly',()=>{
  expect(select('绘制 AWS 无服务器架构')).toEqual(expect.arrayContaining(['lib-aws-architecture-87','lib-aws-architecture-233']));
  expect(select('绘制 DynamoDB 与 CloudFront')).toEqual(expect.arrayContaining(['lib-aws-architecture-54','lib-aws-architecture-209']));
  expect(select('绘制 API Gateway 与通用 WAF')).not.toContain('lib-aws-serverless-2');
  expect(select('绘制 API Gateway 与通用 WAF')).not.toContain('lib-aws-serverless-17');
});

it('removes reviewed external catalogue text without deleting product glyphs or symbol annotations',()=>{
  for(const id of [...ids('network-locations'),...ids('aws-serverless')]) {
    const source=raw(id),snapshot=structuredClone(source),prepared=prepareBuiltinItem(source);
    const captions=new Set(builtinDefinition(id)?.captionIds);
    expect(captions.size,id).toBeGreaterThan(0);
    expect(prepared.elements.some((e:{id:string})=>captions.has(e.id))).toBe(false);
    expect(source).toEqual(snapshot);
    expect(prepared.elements.filter((e:{type:string})=>e.type!=='text')).toEqual(source.elements.filter((e:{type:string})=>e.type!=='text'));
  }
  expect(prepareBuiltinItem(raw('lib-electrical-7')).elements.some((e:{text?:string})=>e.text==='CB')).toBe(true);
});

async function loadTestPack(id:string):Promise<LibraryItems> {
  const pack=libraryCatalog.packs.find(p=>p.id===id)!;
  return JSON.parse(readFileSync('public'+pack.url,'utf8')).libraryItems.map((item:Record<string,unknown>,i:number)=>({...item,id:`lib-${id}-${i}`}));
}

it('adds restored circuit symbols to existing libraries without replacing saved art or re-adding earlier active items',async()=>{
  await workspace.settings.put({id:'library-seed-version',value:15});
  const saved={...raw('lib-electrical-6'),name:'我的电感'};
  await workspace.libraryItems.put(saved);
  const loader=vi.fn(loadTestPack);
  const added=await seedBuiltinLibrary(loader);
  expect(loader.mock.calls).toContainEqual(['electrical']);
  expect(added.filter(i=>i.id.startsWith('lib-electrical-')&&activeBuiltin(i.id))).toHaveLength(11);
  expect(await workspace.libraryItems.get(saved.id)).toEqual(saved);
  expect(await workspace.libraryItems.get('lib-electrical-0')).toBeUndefined();
});

it('upgrades a version-five workspace once and retains personal art and archived instances',async()=>{
  await workspace.settings.put({id:'library-initialized',value:true});
  await workspace.settings.put({id:'library-seed-version',value:5});
  const old=raw('lib-network-1'),personal={...raw('lib-it-12'),id:'personal-employee',name:'我的员工'};
  await workspace.libraryItems.bulkPut([old,personal]);
  const loader=vi.fn(loadTestPack);
  const added=await seedBuiltinLibrary(loader);
  expect(loader.mock.calls.map(([id])=>id).filter(id=>libraryCatalog.packs.some(pack=>pack.id===id&&pack.seedVersion<=19)).sort()).toEqual(['algorithms','awesome-icons','aws-architecture','azure-compute','azure-network','azure-services','azure-storage','biology','bpmn-notation','circuit-components','common-web-apps','computers','database-engineering','dfd-notation','drwnio-hardware','drwnio-storytelling','electrical','expressive-people','form-controls','google-cloud','k8s-resources','k8s-topology','lofi-ui','logic-gates','messaging-parts','microsoft-365','microsoft-apps','network-locations','office-objects','oracle-cloud','rack-hardware','software-architecture','system-design','virtual-machine','virtualization','vmware-network-details','vmware-platform','web-components']);
  expect((await workspace.settings.get('library-seed-version'))?.value).toBe(Math.max(...libraryCatalog.packs.map(pack=>pack.seedVersion)));
  await persistLibraryItems(added.filter(i=>activeBuiltin(i.id)));
  expect(await workspace.libraryItems.get(old.id)).toEqual(old);
  expect(await workspace.libraryItems.get(personal.id)).toEqual(personal);
  await workspace.libraryItems.delete('lib-biology-0');loader.mockClear();
  await seedBuiltinLibrary(loader);
  expect(loader).not.toHaveBeenCalled();
  expect(await workspace.libraryItems.get('lib-biology-0')).toBeUndefined();
});
