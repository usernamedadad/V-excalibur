import {expect,it} from 'vitest';
import {selectLibraryCandidates} from './candidates';
import {libraryCatalog} from './catalog';
import { needsDiagramLibrary, needsLibraryLookup, needsSubjectPlanning } from './subjectPlanning';

it('opens symbol discovery on fresh diagrams without widening edit and illustration requests',()=>{
  for (const prompt of ['画一个订票流程图','Travel mind map','Refund sequence diagram','State diagram','Illustrate a feedback loop','画个带图标的时间线']) {
    expect(needsDiagramLibrary(prompt)).toBe(true);
    expect(needsLibraryLookup(prompt)).toBe(false);
  }
  expect(needsDiagramLibrary('画一幅山水画')).toBe(false);
});

it('uses catalogue tools only when the drawing calls for reusable or platform assets', () => {
  for (const prompt of ['画一个海绵宝宝', '画一只正在捉 Bug 的企鹅', '画文件上传组件的三种状态', '把第一行改成绿色']) {
    expect(needsLibraryLookup(prompt)).toBe(false);
  }
  for (const prompt of ['画电商架构图', '用素材库的企鹅图标', '画 AWS 服务部署图', 'Include the official logo']) {
    expect(needsLibraryLookup(prompt)).toBe(true);
  }
});

const items=libraryCatalog.items.map(i=>({id:i.id,name:i.name,elements:[{type:'rectangle',x:0,y:0,width:80,height:80}]}));
it('lets planning discover support subjects absent from the original short request without resurrecting the archive',()=>{
  const query='在线书店架构图，接入、业务服务与公共支撑';
  const ids=selectLibraryCandidates(items,{},query,[],{catalogue:true}).map(i=>i.libraryItemId);
  expect(ids).toEqual(expect.arrayContaining(['lib-software-architecture-1','lib-software-architecture-2','lib-software-architecture-5','lib-software-architecture-6']));
  expect(ids).toContain('lib-aws-architecture-233'); // Available to explicit lookup, not a generic gateway alias.
  expect(ids).not.toContain('lib-aws-architecture-241');
  expect(selectLibraryCandidates(items,{},query).map(i=>i.libraryItemId)).not.toContain('lib-aws-architecture-233');
  expect(ids.length).toBeGreaterThan(500);
  expect(ids.length).toBeLessThan(2000);
});
it('keeps document database categories discoverable and preserves their actual identity',()=>{
  const candidates=selectLibraryCandidates(items,{},'画一个文档数据库');
  expect(candidates.find(i=>i.libraryItemId==='lib-aws-architecture-53')).toMatchObject({name:'AWS DocumentDB'});
  expect(candidates.some(i=>i.libraryItemId==='lib-database-engineering-0')).toBe(false);
});
it('does not apply architecture subject planning to other drawing forms or excluded treatments',()=>{
  expect(needsSubjectPlanning('画一个带工具栏的网页原型')).toBe(false);
  expect(needsSubjectPlanning('画一个目录树，不要画成系统架构图')).toBe(false);
  expect(needsSubjectPlanning('画一个数据库连接弹窗，不画架构图')).toBe(false);
  expect(needsSubjectPlanning('画一个数据库连接弹窗，不要画架构图')).toBe(false);
  expect(needsSubjectPlanning('不要画登录框，而是画系统架构图')).toBe(true);
  expect(needsSubjectPlanning('画一张微服务架构图')).toBe(true);
  expect(needsSubjectPlanning('画 VMware NSX 网络拓扑简图')).toBe(true);
  expect(needsSubjectPlanning('画一个文档归档平台架构')).toBe(true);
  expect(needsSubjectPlanning('在线书店架构')).toBe(true);
  expect(needsSubjectPlanning('云基础设施架构')).toBe(true);
  expect(needsSubjectPlanning('画公司组织架构')).toBe(false);
});
