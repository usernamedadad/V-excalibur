import {expect,it} from 'vitest';
import {placeNewConnectedSubjects} from './newSubjectPlacement';
import type {NativeSkeleton} from './protocol';

const rect=(id:string,x:number,y:number,width:number,height:number)=>({id,type:'rectangle' as const,x,y,width,height});
const connected=(id:string):NativeSkeleton=>({id:'new-edge',type:'arrow',x:0,y:0,connection:{start:{id:'old',side:'bottom'},end:{id,side:'top'}}});
it('keeps the existing canvas and moves an overlapping addition with its artwork and caption',()=>{
 const old=rect('old',250,0,100,50),note=rect('note',0,100,400,50);
 const label={id:'note-label',type:'text',x:10,y:110,width:300,height:25,text:'已有说明',containerId:'note'};
 const added=rect('added',250,100,100,80),art=rect('art',270,110,30,30);
 const caption={id:'caption',type:'text',x:270,y:155,width:60,height:20,text:'归档'};
 const scene=[old,note,label,added,art,caption];
 const result=placeNewConnectedSubjects(scene,[{...added,type:'rectangle'},connected('added')],new Set(['old','note','note-label']));
 expect(result.slice(0,3)).toEqual(scene.slice(0,3));
 expect(result[3].y).toBe(166);expect(result[4].y).toBe(176);expect(result[5].y).toBe(221);
 expect(scene[3].y).toBe(100);
 expect(placeNewConnectedSubjects(result,[{...added,type:'rectangle'},connected('added')],new Set(['old','note','note-label']))).toBe(result);
});
it('allows an addition within a real existing region and leaves manual edits and unconnected artwork alone',()=>{
 const region=rect('region',0,0,500,500),node=rect('node',100,100,80,50);
 const scene=[region,node];
 expect(placeNewConnectedSubjects(scene,[{...node,type:'rectangle'},connected('node')],new Set(['region']))).toBe(scene);
 expect(placeNewConnectedSubjects(scene,[{...node,type:'rectangle'},connected('node')],new Set(['region','node']))).toBe(scene);
 const overlap=[rect('note',50,50,100,100),node];
 expect(placeNewConnectedSubjects(overlap,[{...node,type:'rectangle'}],new Set(['note']))).toBe(overlap);
});
it('keeps explicit grouping of existing content out of automatic placement',()=>{
 const old=rect('old',0,0,100,50),wrapper={...rect('wrapper',0,0,120,80),children:['old']};
 const scene=[old,wrapper];
 expect(placeNewConnectedSubjects(scene,[{...wrapper,type:'rectangle'},connected('wrapper')],new Set(['old']))).toBe(scene);
 const grouped=[{...old,groupIds:['old-content']},wrapper];
 expect(placeNewConnectedSubjects(grouped,[{...wrapper,type:'rectangle',children:['old-content']},connected('wrapper')],new Set(['old']))).toBe(grouped);
});

it('moves declared artwork groups and decorative arrows as one subject, leaving relationship edges for routing',()=>{
 const note=rect('note',0,100,400,50),node={...rect('node',250,100,100,80),children:['artwork']};
 const caption={id:'caption',type:'text',x:270,y:190,width:60,height:20,text:'图案',groupIds:['artwork']};
 const decoration={id:'decoration',type:'arrow',x:270,y:110,width:20,height:10,points:[[0,0],[20,10]],groupIds:['artwork']};
 const edge=connected('node');
 const scene=[note,node,caption,decoration,edge];
 const result=placeNewConnectedSubjects(scene,[node,edge],new Set(['note']));
 const shift=Number(result[1].y)-Number(node.y);
 expect(shift).toBeGreaterThan(0);
 expect(Number(result[2].y)-caption.y).toBe(shift);
 expect(Number(result[3].y)-decoration.y).toBe(shift);
 expect(result[0]).toBe(note);expect(result[4]).toBe(edge);
});
