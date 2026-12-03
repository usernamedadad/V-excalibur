import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {libraryCatalog} from './catalog';
import {activeBuiltin,prepareBuiltinItem} from './builtinSelection';
import {selectLibraryCandidates} from './candidates';

const geometry=[{id:'art',type:'rectangle',x:0,y:0,width:60,height:60}];
const items=libraryCatalog.items.map(item=>({id:item.id,name:item.name,elements:geometry}));
const ids=(prompt:string)=>selectLibraryCandidates(items,{},prompt).map(item=>item.libraryItemId);
const servers=['lib-architecture-9','lib-it-20','lib-network-5'];

it('restores all eleven source components and removes the two rejected editions',()=>{
 const group=libraryCatalog.items.filter(item=>item.packId==='architecture');
 expect(group).toHaveLength(11);
 expect(group.every(item=>activeBuiltin(item.id))).toBe(true);
 for(const id of ['lib-it-12','lib-system-design-5']){
  expect(activeBuiltin(id)).toBe(false);
  const item={id,name:'User Mobile',elements:geometry};
  expect(selectLibraryCandidates([item],{[id]:{name:item.name,aliases:[],preferred:true,updatedAt:1}},
   '使用素材库里的 User Mobile',[id],{includeArchived:true,includeGeneric:true})).toEqual([]);
 }
});

it.each(['RAG 文档检索与 LLM 生成答案','订单、支付、库存等业务服务',
 '画一个大语言模型推理过程','LLM generation and embedding pipeline'])('does not offer a host chassis for %s',prompt=>{
 for(const id of servers)expect(ids(prompt)).not.toContain(id);
});

it('offers server artwork for actual hardware and keeps model and host descriptions distinct',()=>{
 const candidates=selectLibraryCandidates(items,{},'LLM 模型部署在服务器上，展示服务器与模型的关系');
 expect(candidates.map(item=>item.libraryItemId)).toContain('lib-architecture-9');
 expect(candidates.find(item=>item.libraryItemId==='lib-architecture-9')?.appearance).toContain('不表示 LLM 生成');
 expect(ids('A server hosts an inference model')).toContain('lib-architecture-9');
});

it('allows a real browser logo to represent a browser without suggesting it for unrelated objects',()=>{
 expect(ids('用户从浏览器访问网站')).toContain('lib-microsoft-365-32');
 expect(ids('A browser opens the web application')).toContain('lib-microsoft-365-32');
 expect(ids('画一个 Microsoft Edge 产品介绍')).toContain('lib-microsoft-365-32');
 expect(ids('LLM 生成答案')).not.toContain('lib-microsoft-365-32');
});

it('removes external source captions while preserving every reviewed drawing stroke',()=>{
 const pack=JSON.parse(readFileSync('public/libraries/architecture.excalidrawlib','utf8'));
 for(let index=6;index<11;index++){
  const source={...pack.libraryItems[index],id:`lib-architecture-${index}`};
  const before=structuredClone(source);
  const prepared=prepareBuiltinItem(source);
  expect(prepared.elements.filter((element:{type:string})=>element.type==='text')).toEqual([]);
  expect(prepared.elements).toEqual(source.elements.filter((element:{type:string})=>element.type!=='text'));
  expect(source).toEqual(before);
 }
 expect(ids('用户通过智能手机发送邮件')).toEqual(expect.arrayContaining(['lib-architecture-6','lib-architecture-8','lib-architecture-10']));
});
