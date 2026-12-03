import {expect,it} from 'vitest';
import {assertSketchReadability} from './sketchReadability';
import {compositionFixture} from './composition.fixture';
import type {NativeSkeleton} from '../native/protocol';

const subject=compositionFixture().subjects[0];
const window:NativeSkeleton={id:'window',type:'rectangle',x:12,y:8,width:96,height:70};
const code:NativeSkeleton={id:'code',type:'text',x:18,y:28,text:'Content-Type: application/json',fontSize:8};
it('identifies model-added detail that makes a small diagram object visibly illegible',()=>{
 expect(()=>assertSketchReadability([window,code],subject)).toThrow('内部文字预计仅');
});
it('accepts a readable wrapping alternative without deleting the requested text',()=>{
 expect(()=>assertSketchReadability([window,{...code,fontSize:12,width:78}],subject)).not.toThrow();
 expect(code.text).toBe('Content-Type: application/json');
});
it('keeps internal stock artwork and decorative punctuation outside text rejection',()=>{
 const stock:NativeSkeleton={id:'stock',type:'library',x:0,y:0,width:96,height:70,libraryItemId:'exact'};
 expect(()=>assertSketchReadability([stock],subject)).not.toThrow();
 expect(()=>assertSketchReadability([window,{...code,text:'...',fontSize:5}],subject)).not.toThrow();
});
it('checks the real smaller target of a bar and allows ordinary concise labels',()=>{
 const bar={...subject,presentation:'bar' as const};
 const details:NativeSkeleton={id:'body',type:'rectangle',x:0,y:0,width:120,height:90,label:{text:'API',fontSize:14}};
 expect(()=>assertSketchReadability([details],bar)).toThrow('46×46');
 expect(()=>assertSketchReadability([{...details,width:50,height:34}],bar)).not.toThrow();
});
