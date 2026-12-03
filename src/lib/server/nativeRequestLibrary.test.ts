import {expect,it} from 'vitest';
import {nativeLibraryDirectory,nativeLibraryIntent,requestNativeLibrary} from './nativeRequestLibrary';
import {nativeSceneLibraryContext} from './nativeLibraryContext';
import {executeNativeLibraryTool,trackedLibraryTool} from './nativeLibraryTools';
import {assertNativeMaterialIdentity} from './nativeMaterialIdentity';
import type {LibraryToolEvent} from '@/lib/shared/libraryActivity';
import {libraryDesignCatalog} from '@/lib/excalidraw/library/catalog';
import {browseCategory} from '@/lib/excalidraw/library/browseCategories';
import {needsLibraryLookup} from '@/lib/excalidraw/library/subjectPlanning';

const item=(libraryItemId:string,name:string,aliases:string[]=[])=>({libraryItemId,name,aliases,width:70,height:70});
const all=[item('aws-api','AWS API Gateway',['API网关']),item('aws-lambda','AWS Lambda'),item('dns','AWS Route 53'),
  item('k8s','Kubernetes Pod'),item('gcp','Google Cloud API Gateway'),item('person','用户',['user']),
  item('db','数据库',['database']),item('generic','微服务',['microservice'])];

it('makes programming-language stock discoverable from the real user request without naming the library or brands',()=>{
  const prompt='画一个程序员通过学习各种语言，然后成功开发并且部署了一个网站的图';
  expect(needsLibraryLookup(prompt)).toBe(true);
  const pool=requestNativeLibrary(libraryDesignCatalog(),prompt);
  expect(nativeLibraryDirectory(pool)).toEqual(expect.arrayContaining([
    expect.objectContaining({library:'languages',label:'编程语言',count:expect.any(Number)}),
    expect.objectContaining({library:'people'}),expect.objectContaining({library:'hardware'}),
  ]));
  const read=executeNativeLibraryTool('read_library',{library:'languages',limit:40},pool);
  expect(read.items?.some(item=>/^python$/i.test(item.name))).toBe(true);
  expect(read.items?.every(item=>browseCategory(item.libraryItemId)==='languages')).toBe(true);
  expect(read.items?.some(item=>/Cloud SQL|Lambda|Kubernetes/.test(item.name))).toBe(false);
  expect(needsLibraryLookup('画一个海绵宝宝')).toBe(false);
  for(const prompt of ['JPEG encoding','a foreign language course','学习多种外国语言'])expect(needsLibraryLookup(prompt)).toBe(false);
});

it('uses the same platform identity for real brand logos in directory reads and explicit exclusions',()=>{
  const stock=libraryDesignCatalog().filter(item=>['lib-azure-services-6','lib-logos-12'].includes(item.libraryItemId));
  expect(stock).toHaveLength(2);
  const prompt='画 AWS 架构，禁止使用 Azure 和 Kubernetes';
  expect(requestNativeLibrary(stock,nativeLibraryIntent(prompt,prompt))).toEqual([]);
  expect(requestNativeLibrary(stock,nativeLibraryIntent(prompt,prompt),['lib-logos-12']).map(item=>item.libraryItemId)).toEqual(['lib-logos-12']);
});

it('supplies an AWS starting vocabulary without searching and keeps its registry scoped',()=>{
  const pool=requestNativeLibrary(all,'画一个AWS架构图');
  expect(pool.map(item=>item.libraryItemId)).toEqual(['aws-api','aws-lambda','dns','person','db','generic']);
  expect(nativeSceneLibraryContext(pool,'画一个AWS架构图',[])).toMatchObject({rows:[['aws-api',expect.anything(),70,70,expect.anything()],
    ['aws-lambda',expect.anything(),70,70,expect.anything()]]});
  expect(nativeLibraryDirectory(pool)).toMatchObject([{library:'general',count:3},{library:'aws',count:3}]);
  expect(executeNativeLibraryTool('read_library',{library:'kubernetes'},pool).items).toEqual([]);
  expect(executeNativeLibraryTool('get_library_items',{ids:['k8s']},pool).missing).toEqual(['k8s']);
});
it('preserves existing stock during editing but does not suggest unrelated platforms for a free drawing',()=>{
  expect(requestNativeLibrary(all,'画一只企鹅').map(item=>item.libraryItemId)).toEqual(['person','db','generic']);
  expect(requestNativeLibrary(all,'调整已有图',['k8s']).map(item=>item.libraryItemId)).toContain('k8s');
  expect(requestNativeLibrary(all,'绘制Lambda的事件处理').map(item=>item.libraryItemId)).toContain('aws-lambda');
});
it('reads exact request-local identities in bounded pages and records the actual catalogue',()=>{
  const events:LibraryToolEvent[]=[];
  expect(trackedLibraryTool('read_library',{library:'aws',limit:2},all,event=>events.push(event)))
    .toMatchObject({total:3,nextOffset:2,items:all.slice(0,2)});
  expect(executeNativeLibraryTool('read_library',{library:'aws',offset:2,limit:2},all))
    .toMatchObject({items:[all[2]],nextOffset:null});
  expect(events[1].call).toMatchObject({tool:'read_library',library:'aws',state:'complete',matches:[{id:'aws-api',name:'AWS API Gateway'},{id:'aws-lambda',name:'AWS Lambda'}]});
});
it('handles bilingual query alternatives without treating the whole phrase as a literal identity',()=>{
  const results=executeNativeLibraryTool('search_library',{queries:['API网关 gateway','数据库 database','微服务 microservice']},requestNativeLibrary(all,'画AWS架构图')).results!;
  expect(results.map(row=>row.items.map(item=>item.libraryItemId))).toEqual([['aws-api'],['db'],['generic']]);
});
it('does not let a product icon silently change identity to an unrelated actor',()=>{
  const symbol={id:'actor',type:'library' as const,libraryItemId:'dns',x:0,y:0,width:70,height:70,name:'用户 / 客户端'};
  expect(()=>assertNativeMaterialIdentity([symbol],all)).toThrow('素材身份不匹配');
  expect(()=>assertNativeMaterialIdentity([{...symbol,name:'域名解析（AWS Route 53）'}],all)).not.toThrow();
  expect(()=>assertNativeMaterialIdentity([{...symbol,libraryItemId:'asg',name:'Auto Scaling弹性伸缩'}],
    [item('asg','AWS EC2 Auto Scaling',['EC2 Auto Scaling Group'])])).not.toThrow();
});
it('uses preferences, attachments and the current platform for retrieval without overriding an explicit change',()=>{
  for(const context of ['画这套系统的架构\n常用绘图偏好：采用AWS产品','画这套系统的架构\n资料：部署采用AWS']){
    const intent=nativeLibraryIntent('画这套系统的架构',context);
    expect(requestNativeLibrary(all,intent).map(item=>item.libraryItemId)).toContain('aws-lambda');
  }
  const existing=all.filter(item=>item.libraryItemId==='aws-api');
  expect(requestNativeLibrary(all,nativeLibraryIntent('给当前架构加队列','给当前架构加队列',existing))
    .map(item=>item.libraryItemId)).toContain('aws-lambda');
  const changed=nativeLibraryIntent('改为 Google Cloud 架构','改为 Google Cloud 架构\n旧偏好：AWS',existing);
  expect(requestNativeLibrary(all,changed,['aws-api']).map(item=>item.libraryItemId)).toEqual(['aws-api','gcp','person','db','generic']);
});
it('does not reopen a platform forbidden by the current request through old preferences or instances',()=>{
  const request='Draw a generic architecture, do not use AWS.';
  const intent=nativeLibraryIntent(request,`${request}\nDrawing preference: AWS`,[all[1]]);
  expect(requestNativeLibrary(all,intent,['aws-lambda']).map(item=>item.libraryItemId)).toEqual(['aws-lambda','person','db','generic']);
});
