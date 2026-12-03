import { expect,it } from 'vitest';
import type { NativeSkeleton } from './protocol';
import { hasLibraryBusinessCaption } from './libraryCaptionOwnership';
const symbol:NativeSkeleton={id:'symbol',type:'library',libraryItemId:'stock',x:20,y:20,width:80,height:80};
const caption:NativeSkeleton={id:'caption',type:'text',x:20,y:110,text:'员工'};
it('preserves source text for an otherwise unlabelled symbol',()=>{
  expect(hasLibraryBusinessCaption(symbol,[symbol])).toBe(false);
});
it('recognizes the declared caption of a complete owned subject',()=>{
  expect(hasLibraryBusinessCaption({...symbol,children:['caption']},[symbol,caption])).toBe(true);
  expect(hasLibraryBusinessCaption({...symbol,groupIds:['subject']},[{...symbol,groupIds:['subject']},{...caption,groupIds:['subject']}])).toBe(true);
  const card:NativeSkeleton={id:'card',type:'rectangle',x:0,y:0,width:180,height:160,label:{text:'员工'},children:['symbol'],contentLayout:'icon-top'};
  expect(hasLibraryBusinessCaption(symbol,[symbol,card])).toBe(true);
});
it('does not confuse a broad region heading or group with an individual business caption',()=>{
  const second={...symbol,id:'other',x:200,groupIds:['region']};
  expect(hasLibraryBusinessCaption({...symbol,groupIds:['region']},[{...symbol,groupIds:['region']},second,{...caption,groupIds:['region']}])).toBe(false);
  expect(hasLibraryBusinessCaption(symbol,[symbol,{id:'region',type:'rectangle',x:0,y:0,width:1000,height:300,label:{text:'公共支撑'},children:['symbol']}])).toBe(false);
});
