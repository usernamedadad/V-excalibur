import {expect,it} from 'vitest';
import {executeNativeLibraryTool} from './nativeLibraryTools';
const pool=[{libraryItemId:'doc',name:'AWS DocumentDB',aliases:['文档数据库','document database'],width:65,height:65},
  {libraryItemId:'dev',name:'程序员',aliases:['programmer'],width:80,height:70}];
it('discovers the actual resource without treating another object from its pack as a match',()=>{
 const result=executeNativeLibraryTool('search_library',{queries:['文档数据库','document database','不存在的对象']},pool);
 expect(result.results?.map(row=>row.items.map(item=>item.libraryItemId))).toEqual([['doc'],['doc'],[]]);
});
it('only inspects current request-local IDs and bounds tool parameters',()=>{
 expect(executeNativeLibraryTool('get_library_items',{ids:['doc','not-enabled']},pool)).toEqual({items:[pool[0]],missing:['not-enabled']});
 expect(()=>executeNativeLibraryTool('get_library_items',{ids:['../../.env.local']},pool)).not.toThrow();
 expect(executeNativeLibraryTool('get_library_items',{ids:['../../.env.local']},pool)).toEqual({items:[],missing:['../../.env.local']});
 expect(()=>executeNativeLibraryTool('search_library',{queries:Array(7).fill('x')},pool)).toThrow();
 expect(()=>executeNativeLibraryTool('other',{},pool)).toThrow('未知素材工具');
});

it('keeps cloud and Kubernetes resources out of unqualified partial matches',()=>{
 const symbols=[
  {libraryItemId:'azure',name:'Azure Application Gateway',aliases:['Azure 应用程序网关'],width:65,height:65},
  {libraryItemId:'k8s',name:'Kubernetes User',width:65,height:65},
  {libraryItemId:'bpmn',name:'BPMN 排他网关',aliases:['BPMN exclusive gateway'],width:65,height:65},
 ];
 const result=executeNativeLibraryTool('search_library',{queries:['网关','user','Azure 应用程序网关','BPMN exclusive gateway']},symbols);
 expect(result.results?.map(row=>row.items.map(item=>item.libraryItemId))).toEqual([['bpmn'],[],['azure'],['bpmn']]);
});

it('looks up short service names inside a chosen platform without crossing catalogues',()=>{
 const candidates=[
  {libraryItemId:'aws-gateway',name:'AWS API Gateway',width:65,height:65},
  {libraryItemId:'gcp-gateway',name:'Google Cloud API Gateway',width:65,height:65},
  {libraryItemId:'gcp-run',name:'Google Cloud Cloud Run',width:65,height:65},
  {libraryItemId:'neutral-vm',name:'虚拟机',aliases:['Virtual Machine'],width:65,height:65},
 ];
 const {results}=executeNativeLibraryTool('search_library',{library:'gcp',queries:['API Gateway','Google Cloud Run','Virtual Machine']},candidates);
 expect(results?.map(row=>row.items.map(item=>item.libraryItemId))).toEqual([['gcp-gateway'],['gcp-run'],[]]);
 expect(executeNativeLibraryTool('search_library',{queries:['Virtual Machine']},candidates).results?.[0].items).toEqual([candidates[3]]);
});
