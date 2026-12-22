import {expect,it} from 'vitest';
import {planEdits} from './editPlan';
const box=(id:string,x:number)=>({id,type:'rectangle',x,y:0,width:80,height:50,boundElements:[] as {id:string;type:string}[]});
const link={id:'edge',type:'arrow',x:80,y:25,points:[[0,0],[120,0]],startBinding:{elementId:'a'},endBinding:{elementId:'b'},boundElements:[]};
it('adding a link to an existing unselected endpoint allows only reverse-reference maintenance',()=>{
 const a=box('a',0),b=box('b',200);
 const candidate=[{...a,boundElements:[{id:'edge',type:'arrow'}]},{...b,boundElements:[{id:'edge',type:'arrow'}]},link];
 expect(planEdits([a,b],candidate,['a']).select(planEdits([a,b],candidate,['a']).defaults).elements).toEqual(candidate);
});
it('moving a selected node permits its existing bound connector to follow without moving its neighbour',()=>{
 const a={...box('a',0),boundElements:[{id:'edge',type:'arrow'}]},b={...box('b',200),boundElements:[{id:'edge',type:'arrow'}]};
 const candidate=[{...a,x:20},b,{...link,x:100,points:[[0,0],[100,0]]}];
 const plan=planEdits([a,b,link],candidate,['a']);
 expect(plan.select(plan.defaults).elements).toEqual(candidate);
});

it('keeps the newly connected branch atomic but declines disconnected additions',()=>{
 const a=box('a',0),b=box('b',200),added=box('new',360),separate=box('outside',650);
 const edge={...link,endBinding:{elementId:'new'}};
 const changedA={...a,boundElements:[{id:'edge',type:'arrow'}]};
 const changedNew={...added,boundElements:[{id:'edge',type:'arrow'}]};
 const plan=planEdits([a,b],[changedA,b,changedNew,edge,separate],['a']);
 expect(plan.select(plan.defaults).elements).toEqual([changedA,b,changedNew,edge]);
});
it('rejects tampering with an unselected connected node or existing arrow destination/stroke',()=>{
 const a={...box('a',0),boundElements:[{id:'edge',type:'arrow'}]},b={...box('b',200),boundElements:[{id:'edge',type:'arrow'}]},c=box('c',400);
 const original=[a,b,c,link],changedA={...a,x:20};
 for(const changed of [{...link,points:[[0,0],[100,0]],strokeColor:'#f00'},{...link,endBinding:{elementId:'c'}}]){
  const plan=planEdits(original,[changedA,b,c,changed],['a']);
  expect(plan.select(plan.defaults).elements).toEqual(original);
 }
 const plan=planEdits(original,[changedA,{...b,x:700},c,{...link,x:100,points:[[0,0],[100,0]]}],['a']);
 expect(plan.select(plan.defaults).elements).toEqual(original);
});
it('multi-selection may move independently connected endpoints but a locked neighbour is not changed',()=>{
 const a={...box('a',0),boundElements:[{id:'edge',type:'arrow'}]},b={...box('b',200),boundElements:[{id:'edge',type:'arrow'}]},c=box('c',400);
 const original=[a,b,c,link],moved=[{...a,x:20},b,{...c,y:20},{...link,x:100,points:[[0,0],[100,0]]}];
 const plan=planEdits(original,moved,['a','c']);expect(plan.select(plan.defaults).elements).toEqual(moved);
 const locked={...b,locked:true};
 const added={...link,id:'another'};
 const candidate=[{...a,boundElements:[...a.boundElements,{id:'another',type:'arrow'}]}, {...locked,boundElements:[...locked.boundElements,{id:'another',type:'arrow'}]},c,link,added];
 const protectedPlan=planEdits([a,locked,c,link],candidate,['a']);
 expect(protectedPlan.select(protectedPlan.defaults).elements).toEqual([a,locked,c,link]);
});

it('allows a following connector caption to move but not change its wording',()=>{
 const a={...box('a',0),boundElements:[{id:'edge',type:'arrow'}]},b={...box('b',200),boundElements:[{id:'edge',type:'arrow'}]};
 const caption={id:'caption',type:'text',containerId:'edge',text:'request',x:120,y:15};
 const arrow={...link,boundElements:[{id:'caption',type:'text'}]};
 const original=[a,b,arrow,caption],moved=[{...a,x:20},b,{...arrow,x:100,points:[[0,0],[100,0]]},{...caption,x:130}];
 const plan=planEdits(original,moved,['a']);expect(plan.select(plan.defaults).elements).toEqual(moved);
 const bad=planEdits(original,[...moved.slice(0,3),{...moved[3],text:'corrupted'}],['a']);
 expect(bad.select(bad.defaults).elements).toEqual(original);
});
it('a selected bound label may resize only the text host, not move it outside the scope',()=>{
 const a={...box('a',0),boundElements:[{id:'caption',type:'text'}]},caption={id:'caption',type:'text',containerId:'a',text:'old',x:10,y:10};
 const original=[a,caption],renamed=[{...a,width:130},{...caption,text:'longer name'}];
 const plan=planEdits(original,renamed,['caption']);expect(plan.select(plan.defaults).elements).toEqual(renamed);
 const bad=planEdits(original,[{...renamed[0],x:50},renamed[1]],['caption']);expect(bad.select(bad.defaults).elements).toEqual(original);
});
