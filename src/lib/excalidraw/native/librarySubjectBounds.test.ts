import {expect,it} from 'vitest';
import {encloseLibraryCaptions,refreshCaptionConnections} from './librarySubjectBounds';
import type {NativeSkeleton} from './protocol';

it('keeps artwork still and binds below a clearly owned caption',()=>{
  const source={id:'phone',type:'library' as const,x:100,y:0,width:60,height:80,groupIds:['phone-subject']};
  const anchor={...source,type:'rectangle',strokeColor:'transparent',backgroundColor:'transparent',customData:{autoFlowLibrary:{instanceId:'phone'}}};
  const caption={id:'caption',type:'text',x:85,y:90,width:90,height:24,text:'手机App',groupIds:['phone-subject']};
  const gateway={id:'gateway',type:'rectangle',x:50,y:200,width:200,height:50};
  const connection={start:{id:'phone',side:'bottom' as const},end:{id:'gateway',side:'top' as const}};
  const edge:NativeSkeleton={id:'edge',type:'arrow',x:0,y:0,connection};
  const scene=[anchor,caption,gateway,{...edge,x:130,y:80,points:[[0,0],[0,120]]}],next=encloseLibraryCaptions(scene,[source]);
  expect(next.elements[0]).toMatchObject({x:85,y:0,width:90,height:114});
  expect(next.elements[1]).toBe(caption);expect(next.elements[2]).toBe(gateway);
  const result=refreshCaptionConnections(next.elements,[edge],next.changed,()=>undefined);
  expect(result[3].y).toBe(114);expect(result[3].startBinding).toMatchObject({elementId:'phone'});
  expect(anchor.height).toBe(80);
});
it('does not swallow a heading, an unowned caption, or a group containing several stock subjects',()=>{
  const icon={id:'a',type:'library' as const,x:0,y:0,width:40,height:50,groupIds:['scope']};
  const other={...icon,id:'b',x:100};
  const scene=[{...icon,type:'rectangle',strokeColor:'transparent',backgroundColor:'transparent'},
    {id:'heading',type:'text',x:0,y:-200,width:120,height:30,text:'标题',groupIds:['scope']}];
  expect(encloseLibraryCaptions(scene,[icon,other]).changed.size).toBe(0);
  expect(encloseLibraryCaptions(scene,[icon]).changed.size).toBe(0);
});
it('recognises a unique immediately-below caption but leaves an ambiguous one untouched',()=>{
 const a={id:'a',type:'library' as const,x:0,y:0,width:40,height:50};
 const b={...a,id:'b',x:20};
 const anchor={...a,type:'rectangle',strokeColor:'transparent',backgroundColor:'transparent'};
 const caption={id:'caption',type:'text',x:-10,y:58,width:60,height:20,text:'Web端'};
 expect(encloseLibraryCaptions([anchor,caption],[a]).changed.has('a')).toBe(true);
 const ambiguous={...caption,x:0,width:60};
 expect(encloseLibraryCaptions([anchor,{...anchor,id:'b',x:20},ambiguous],[a,b]).changed.size).toBe(0);
});

it('does not claim a card heading as an external icon caption',()=>{
  const icon:NativeSkeleton={id:'icon',type:'library',x:10,y:10,width:50,height:50,groupIds:['subject']};
  const card:NativeSkeleton={id:'card',type:'rectangle',x:0,y:0,width:200,height:80,
    contentSlots:{artwork:['icon'],title:'caption',layout:'icon-left'},children:['icon','caption']};
  const anchor={...icon,type:'rectangle',strokeColor:'transparent',backgroundColor:'transparent'};
  const heading={type:'text',id:'caption',text:'Account',x:70,y:20,width:100,height:20,groupIds:['subject']};
  const result=encloseLibraryCaptions([anchor,heading],[icon,card]);
  expect(result.changed.size).toBe(0);
  expect(result.elements[0]).toEqual(anchor);
});
