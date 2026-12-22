import { expect, it } from "vitest";
import { compositionAdvice, nativeCompositionGuidance } from "./nativeCompositionGuidance";
import {needsSubjectPlanning} from '@/lib/excalidraw/library/subjectPlanning';

it("uses structural guidance across unrelated diagram families without prescribing one layout", () => {
  expect(nativeCompositionGuidance("画微服务架构图，包含网关和注册中心", "generate"))
    .toContain("Architecture or network");
  expect(nativeCompositionGuidance("画 RAG 离线索引和在线问答流程图", "generate"))
    .toContain("Process or data flow");
  expect(nativeCompositionGuidance("绘制 TCP 时序图", "generate"))
    .toContain("Sequence:");
  expect(nativeCompositionGuidance("绘制组织架构图", "generate"))
    .toContain("Hierarchy or mind map");
  expect(nativeCompositionGuidance("绘制在线课程用户旅程图", "generate"))
    .toContain("Journey or roadmap");
  expect(nativeCompositionGuidance("绘制图书馆 ER 图", "generate"))
    .toContain("ER or class diagram");
});

it("keeps edits and unspecified sketches free of inferred type templates", () => {
  expect(nativeCompositionGuidance("画一个很有趣的想法", "generate"))
    .not.toContain("Process or data flow");
  expect(nativeCompositionGuidance("把网关移到左侧", "edit")).toBe("");
});
it('selects distinct professional semantics while leaving UI sketches free',()=>{
 expect(needsSubjectPlanning('画公司的组织架构图')).toBe(false);
 expect(nativeCompositionGuidance('画一个登录UI组件','generate')).toBe('');
 expect(nativeCompositionGuidance('画项目甘特图','generate')).toContain('time scale');
 expect(nativeCompositionGuidance('画 UML 类图','generate')).toContain('Class diagram:');
 expect(nativeCompositionGuidance('画订单状态图','generate')).toContain('State diagram:');
 expect(nativeCompositionGuidance('画应用架构图','generate')).toContain('viewpoint');
});

it.each([
 ['画一个图片上传网页组件，不画流程图',''],
 ['画项目文件结构，不要画架构图',''],
 ['画一个登录界面，不用甘特图',''],
 ['画数组和链表的对比，不画流程图','Before drawing'],
 ['别画时序图，画支付状态图','State diagram:'],
 ['不画状态图，而是画用户登录时序图','Sequence:'],
] as const)('chooses knowledge from the requested expression in %s',(prompt,expected)=>{
 const actual=nativeCompositionGuidance(prompt,'generate');
 if(!expected)expect(actual).toBe('');
 else expect(actual).toContain(expected);
 if(prompt.includes('数组'))expect(actual).not.toContain('Process or data flow');
});

it('leaves mixed visual compositions open without changing structured diagrams or edits', () => {
  expect(compositionAdvice('An infographic with a lifecycle and a cutaway illustration', 'generate').freeform).toBe(true);
  expect(compositionAdvice('Draw wireframes for a travel diary', 'generate').freeform).toBe(true);
  expect(compositionAdvice('画一个采购流程图', 'generate').freeform).toBe(false);
  expect(compositionAdvice('Draw wireframes', 'edit').freeform).toBe(false);
});

it('distinguishes responsibility lanes from formal BPMN notation', () => {
  const hiring = compositionAdvice('Draw a swimlane diagram of a hiring process across the candidate, the recruiter, the hiring manager and the interview panel, from application to offer.', 'generate');
  const handoff = compositionAdvice('画一张客服和运营处理退货的泳道图', 'generate');
  for (const value of [hiring, handoff]) {
    expect(value.freeform).toBe(false);
    expect(value.hint).toContain('participant responsible');
    expect(value.hint).not.toMatch(/gateway|BPMN/);
  }
  expect(compositionAdvice('Draw a BPMN process with swimlanes and parallel gateways', 'generate').hint).toContain('gateway');
});
