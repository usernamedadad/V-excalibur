import { expect, it } from 'vitest';
import { fitPanelHeadings } from './titleDecoration';
import { alignReadingAxis } from './draftSpacing';
import type { NativeSkeleton } from './protocol';

it('aligns whole reading axes while respecting obstacles and groups',()=>{
  const nodes: NativeSkeleton[] = [50,62,51].map((y,i)=>({id:String(i),type:'rectangle',
    x:i*140,y,width:100,height:40,label:{text:String(i)}}));
  const links: NativeSkeleton[] = [0,1].map(i=>({id:'edge'+i,type:'arrow',x:0,y:0,
    connection:{start:{id:String(i)},end:{id:String(i+1)}}}));
  const input = [...nodes,...links];
  expect(alignReadingAxis(input).slice(0,3).map(e=>e.y)).toEqual([51,51,51]);
  expect(alignReadingAxis([...input,{id:'note',type:'text',text:'Note',x:145,y:26,width:65,height:22}])[1].y).toBe(62);
  expect(alignReadingAxis([{...nodes[0],groupIds:['manual']},...input.slice(1)])[1].y).toBe(62);
});

it('fits an overflowing panel heading before text measurement without changing the panel',()=>{
  const panel:NativeSkeleton={type:'rectangle',id:'panel',x:100,y:40,width:260,height:300,children:['subject']};
  const heading:NativeSkeleton={id:'heading',type:'text',x:120,y:60,text:'Group',fontSize:20};
  const [frame,caption]=fitPanelHeadings([panel,heading],(_,size)=>size*13);
  expect(frame).toBe(panel);
  expect(caption).toMatchObject({x:112,fontSize:18,text:'Group'});
});
