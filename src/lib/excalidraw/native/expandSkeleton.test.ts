import { expect,it } from 'vitest';
import { NativeSceneDecoder } from './sceneStream';
import { NativeDesign } from './design';
import { expandSkeleton } from './expandSkeleton';
it('preserves the symbol and moves an unambiguous stock-label request into a caption',()=>{
  const source={id:'user',type:'library',libraryItemId:'stock',x:10,y:20,width:80,height:60,label:{text:'员工',fontSize:18}};
  const expanded=expandSkeleton(source) as Record<string,unknown>[];
  expect(expanded[0]).toMatchObject({id:'user',libraryItemId:'stock',children:['user__caption']});
  expect(expanded[0].label).toBeUndefined();
  expect(expanded[1]).toMatchObject({id:'user__caption',text:'员工',y:90,fontFamily:5});
  expect(source.label.text).toBe('员工');
});
it('accepts complete streamed labelled-library scenes without an LLM repair or lost caption',()=>{
  const decoder=new NativeSceneDecoder(true),design=new NativeDesign([],[],['stock']);
  const scene=JSON.stringify({action:'create',note:'员工',title:'员工',elements:[{id:'worker',type:'library',libraryItemId:'stock',x:0,y:0,width:80,height:80,label:{text:'员工'}}]});
  const records=[...scene].flatMap(char=>decoder.feed(char));records.push(...decoder.feed('',true));
  records.forEach(record=>design.accept(record));expect(()=>design.assertComplete()).not.toThrow();
  expect(design.changes.get('worker__caption')?.text).toBe('员工');
});
it('does not silently discard an invalid label or invent an unknown library ID',()=>{
  const decoder=new NativeSceneDecoder(true);
  expect(()=>decoder.feed(JSON.stringify({action:'create',note:'x',title:'x',elements:[{id:'x',type:'library',x:0,y:0,width:80,height:80,label:{text:''}}]}),true)).toThrow();
});
