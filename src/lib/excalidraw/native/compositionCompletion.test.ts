import {expect,it} from 'vitest';
import {NativeDesign} from './design';
import {compositionFixture} from '../composition/composition.fixture';

it('finishes a valid text-only composition without requiring optional illustration primitives',()=>{
  const design=new NativeDesign();
  design.composition=compositionFixture();
  design.composition.subjects.forEach(s=>s.depiction.object='');
  design.accept({type:'finish',title:'订单架构'});
  expect(()=>design.assertComplete()).not.toThrow();
});
it('still rejects an empty or invalid graph and an unfinished composition',()=>{
  const empty=new NativeDesign();
  expect(()=>empty.accept({type:'finish',title:'空图'})).toThrow('没有生成可显示内容');
  empty.composition={...compositionFixture(),roots:['missing']};
  expect(()=>empty.assertComplete()).toThrow('引用');
  const unfinished=new NativeDesign();unfinished.composition=compositionFixture();
  expect(()=>unfinished.assertComplete()).toThrow('没有完成');
});
