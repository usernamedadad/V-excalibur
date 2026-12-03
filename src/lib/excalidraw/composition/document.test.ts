import {expect,it} from 'vitest';
import {compositionFixture} from './composition.fixture';
import {compositionDocument,currentComposition,nativeCompositionDocumentSchema} from './document';
import {subjectAnchor,subjectGroup,relationElement,type CompositionPlan} from './plan';
import type {SceneElement} from '../native/design';

function sceneFor(plan:CompositionPlan):SceneElement[]{
 return [{id:'nc-title',type:'text',text:plan.title},
  ...plan.subjects.flatMap(subject=>[{id:subjectAnchor(subject.id),type:'rectangle',groupIds:[subjectGroup(subject.id)]},
    {id:`nc-caption-${subject.id}`,type:'text',text:subject.name,groupIds:[subjectGroup(subject.id)]}]),
  ...plan.groups.flatMap(group=>[{id:subjectAnchor(group.id),type:'rectangle'},
    {id:`nc-heading-${group.id}`,type:'text',text:group.title}]),
  ...plan.relations.map(relation=>({id:relationElement(relation.id),type:'arrow',
    startBinding:{elementId:subjectAnchor(relation.from)},endBinding:{elementId:subjectAnchor(relation.to)}}))];
}
it('uses manually edited title, scope and descriptions instead of old planning text',()=>{
 const plan=compositionFixture(),scene=sceneFor(plan);
 plan.subjects[2].description='旧模块说明';plan.groups[1].description='旧通信说明';
 Object.assign(scene.find(e=>e.id==='nc-title')!,{text:'用户改过的标题',originalText:'旧标题'});
 Object.assign(scene.find(e=>e.id==='nc-heading-business')!,{text:'新的业务范围',originalText:'旧业务范围'});
 scene.push({id:'nc-description-orders',type:'text',text:'当前职责说明',originalText:'旧模块说明'},
  {id:'nc-note-business',type:'text',text:'当前通信说明',originalText:'旧通信说明'});
 const doc=currentComposition(scene,compositionDocument(plan,scene))!;
 expect(doc.plan.title).toBe('用户改过的标题');
 expect(doc.plan.subjects.find(s=>s.id==='orders')?.description).toBe('当前职责说明');
 expect(doc.plan.groups.find(g=>g.id==='business')).toMatchObject({title:'新的业务范围',description:'当前通信说明'});
 expect(plan.title).toBe('业务架构');expect(plan.subjects[2].description).toBe('旧模块说明');
});
it('does not resurrect deleted visible text or keep deleted strokes in subject bindings',()=>{
 const plan=compositionFixture();plan.subjects[2].description='已经删除的说明';
 const scene=sceneFor(plan).map(e=>['nc-title','nc-heading-business','nc-caption-orders'].includes(e.id)?{...e,isDeleted:true}:e);
 scene.push({id:'old-art',type:'line',groupIds:[subjectGroup('orders')],isDeleted:true});
 const doc=currentComposition(scene,compositionDocument(plan,scene))!;
 expect(doc.plan.title).toBe('');expect(doc.plan.groups.find(g=>g.id==='business')?.title).toBe('');
 expect(doc.plan.subjects.find(s=>s.id==='orders')?.description).toBe('');
 const binding=doc.bindings.find(b=>b.subjectId==='orders')!;
 expect(binding.captionId).toBeUndefined();expect(binding.elementIds).toEqual([subjectAnchor('orders')]);
 expect(nativeCompositionDocumentSchema.safeParse(doc).success).toBe(true);
});
it('reads a relabelled relation from its actual native bound label',()=>{
 const plan=compositionFixture(),scene=sceneFor(plan),id=relationElement('route');
 scene.push({id:'new-bound-label',type:'text',containerId:id,text:'当前请求',originalText:'旧请求'});
 expect(currentComposition(scene,compositionDocument(plan,scene))?.plan.relations.find(r=>r.id==='route')?.label).toBe('当前请求');
});
