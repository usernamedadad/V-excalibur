import { expect,it } from 'vitest';
import { createNativeChatEdit,advanceNativeChatEdit,NativeChatEditError } from './chatEditAction';
import type {SceneElement} from './design';

const shape=(id:string,props:Record<string,unknown>={}):SceneElement=>({
  id,type:'rectangle',x:0,y:0,width:100,height:80,version:2,versionNonce:3,isDeleted:false,...props,
});
function json<T>(data:T):T{return JSON.parse(JSON.stringify(data));}
const shown=(scene:SceneElement[])=>scene.filter(e=>!e.isDeleted).map(e=>e.id);
const found=(scene:SceneElement[],id:string)=>scene.find(e=>e.id===id)!;

it('persists only the edit delta and repeatedly toggles without erasing independent later edits',()=>{
 const a=shape('a'),b=shape('b'),a2={...a,width:160},later={...b,x:140},added=shape('new');
 const applied=createNativeChatEdit([a,b],[a2,b],'draft:A');
 expect(applied.changes.map(c=>c.id)).toEqual(['a']);
 let live=[a2,later,added],state=json(applied);
 for(let i=0;i<4;i++){
   const oldVersion=Number(found(live,'a').version);
   const result=advanceNativeChatEdit(live,state,'draft:A');
   live=result.elements;state=json(result.action);
   expect(found(live,'a').width).toBe(i%2===0?100:160);
   expect(Number(found(live,'a').version)).toBeGreaterThan(oldVersion);
   expect(found(live,'b')).toEqual(later);
   expect(found(live,'new')).toEqual(added);
 }
 expect(state.state).toBe('applied');
});

it('does not silently overwrite a directly overlapping edit; allows reversal when the later action was undone',()=>{
 const a=shape('a'),b={...a,width:130},c={...a,width:170};
 const first=createNativeChatEdit([a],[b],'d'),second=createNativeChatEdit([b],[c],'d');
 expect(()=>advanceNativeChatEdit([c],first,'d')).toThrow(NativeChatEditError);
 const secondUndone=advanceNativeChatEdit([c],second,'d');
 const undone=advanceNativeChatEdit(secondUndone.elements,first,'d');
 expect(found(undone.elements,'a').width).toBe(100);
 const firstRedone=advanceNativeChatEdit(undone.elements,undone.action,'d');
 expect(advanceNativeChatEdit(firstRedone.elements,secondUndone.action,'d').elements[0].width).toBe(170);
});

it('protects locks and draft identity even with reused element IDs',()=>{
 const a=shape('a'),b={...a,x:25},edit=createNativeChatEdit([a],[b],'d');
 expect(()=>advanceNativeChatEdit([b],edit,'another')).toThrowError(/different draft/);
 expect(()=>advanceNativeChatEdit([{...b,locked:true}],edit,'d')).toThrowError(/conflict|overlaps/);
 expect(()=>createNativeChatEdit([{...a,locked:true}],[b],'d')).toThrow(NativeChatEditError);
});

it('restores removals and removes additions with fresh native versions, including after serialization drops absent tombstones',()=>{
 const a=shape('a'),b=shape('b'),c=shape('c'),d=shape('d'),action=createNativeChatEdit([a,b,c],[a,c,d],'d');
 const undone=advanceNativeChatEdit([a,c,d],json(action),'d');
 expect(shown(undone.elements)).toEqual(['a','b','c']);
 expect(found(undone.elements,'d')).toMatchObject({isDeleted:true,version:3});
 const redone=advanceNativeChatEdit(undone.elements.filter(e=>!e.isDeleted),json(undone.action),'d');
 expect(shown(redone.elements)).toEqual(['a','c','d']);
 expect(found(redone.elements,'b').isDeleted).toBe(true);
 const again=advanceNativeChatEdit(redone.elements,json(redone.action),'d');
 expect(shown(again.elements)).toEqual(['a','b','c']);
 expect(Number(found(again.elements,'b').version)).toBeGreaterThan(Number(found(redone.elements,'b').version));
});

it('preserves group members and prevents breaking a later connector to an AI-added element',()=>{
 const a=shape('a'),b=shape('b'),edge=shape('edge',{type:'arrow',startBinding:{elementId:'a'},endBinding:{elementId:'b'}});
 const edit=createNativeChatEdit([],[a],'d');
 expect(()=>advanceNativeChatEdit([a,b,edge],edit,'d')).toThrow(NativeChatEditError);
 const old=[a,b,edge],after=[{...a,x:25},b,{...edge,points:[[0,0],[5,0]]}];
 const groupEdit=createNativeChatEdit(old,after,'d');
 expect(()=>advanceNativeChatEdit([after[0],{...b,x:90},after[2]],groupEdit,'d')).toThrow(NativeChatEditError);
 expect(advanceNativeChatEdit(after,groupEdit,'d').elements[0].x).toBe(0);
 const joined=shape('joined',{groupIds:['group']});
 const grouped=shape('a',{groupIds:['group']});
 const groupAdd=createNativeChatEdit([joined],[joined,grouped],'d');
 const undone=advanceNativeChatEdit([joined,grouped],groupAdd,'d');
 expect(()=>advanceNativeChatEdit([...undone.elements,shape('later',{groupIds:['group']})],undone.action,'d')).toThrow(NativeChatEditError);
});

it('rejects actions introducing missing native links without forcing cleanup of old malformed imports',()=>{
 const b=shape('b'),e=shape('e',{type:'arrow',startBinding:{elementId:'a'},endBinding:{elementId:'b'}});
 expect(()=>createNativeChatEdit([shape('a'),b,e],[b,e],'d')).toThrowError(/break existing links/);
 const broken=[b,e],after=[{...b,x:40},e];
 expect(createNativeChatEdit(broken,after,'d').changes).toHaveLength(1);
});

it('reversible ordering does not lose independent objects or falsify the native order',()=>{
 const abcd=['a','b','c','d'].map(id=>shape(id));
 const edit=createNativeChatEdit(abcd,[abcd[2],abcd[0],abcd[3],abcd[1]],'d');
 const first=advanceNativeChatEdit([abcd[2],shape('later'),abcd[0],abcd[3],abcd[1]],edit,'d');
 expect(shown(first.elements).filter(id=>id!=='later')).toEqual(['a','b','c','d']);
 const second=advanceNativeChatEdit(first.elements,first.action,'d');
 expect(shown(second.elements).filter(id=>id!=='later')).toEqual(['c','a','d','b']);
 expect(found(second.elements,'later')).toBeDefined();
});

it('supports detached side captions and checks independent paths kept by native motion',()=>{
 const a=shape('a'),line=shape('l',{type:'line'}),cap=shape('cap',{type:'text',customData:{autoFlowConnectorCaption:{arrowId:'l',captionId:'cap'}}}),
  motion=shape('m',{customData:{vexMotion:[{type:'path',pathId:'l'}]}});
 const action=createNativeChatEdit([a,line,cap,motion],[a,{...line,x:10},{...cap,x:10},motion],'d');
 expect(()=>advanceNativeChatEdit([a,{...line,x:10},{...cap,x:10},{...motion,x:10}],action,'d')).toThrow(NativeChatEditError);
});

it('round trips every ordering of five elements',()=>{
 const scene=['a','b','c','d','e'].map(id=>shape(id));
 function permutations<T>(values:T[]):T[][]{return values.length===0?[[]]:values.flatMap((value,i)=>permutations(values.filter((_,j)=>i!==j)).map(rest=>[value,...rest]));}
 for(const target of permutations(scene)){
  if(shown(target).join()===shown(scene).join())continue;
  const edit=createNativeChatEdit(scene,target,'d');
  const undone=advanceNativeChatEdit(target,edit,'d');expect(shown(undone.elements)).toEqual(shown(scene));
  expect(shown(advanceNativeChatEdit(undone.elements,undone.action,'d').elements)).toEqual(shown(target));
 }
});

it.each([null,undefined,[]])('accepts empty reverse bindings hydrated to []: %j',boundElements=>{
 const label=shape('label',{type:'text',boundElements}),changed={...label,text:'AI update'};
 const action=createNativeChatEdit([label],[changed],'d');
 const hydrated={...changed,boundElements:[],version:7,versionNonce:123,index:'a0'};
 const undone=advanceNativeChatEdit([hydrated],action,'d');
 expect(undone.action.state).toBe('undone');
 expect(advanceNativeChatEdit(undone.elements.map(e=>({...e,boundElements:[]})),undone.action,'d').elements[0].text).toBe('AI update');
 expect(()=>advanceNativeChatEdit([{...hydrated,boundElements:[{id:'new',type:'arrow'}]}],action,'d')).toThrow(NativeChatEditError);
});

it('accepts only the SDK deduplication of identical reverse references on hydration',()=>{
 const bind={id:'label',type:'text'},label=shape('label',{type:'text',containerId:'host'});
 const old=shape('host',{boundElements:[bind]}),duplicate={...old,x:40,boundElements:[bind,{type:'text',id:'label'}]};
 const action=createNativeChatEdit([old,label],[duplicate,label],'d');
 const hydrated={...duplicate,boundElements:[bind]};
 const undone=advanceNativeChatEdit([hydrated,label],action,'d');expect(found(undone.elements,'host').x).toBe(0);
 expect(advanceNativeChatEdit(undone.elements,undone.action,'d').elements[0].x).toBe(40);
 for(const extra of [{id:'label',type:'arrow'},{id:'other',type:'text'},{...bind,extra:1}])
   expect(()=>advanceNativeChatEdit([{...hydrated,boundElements:[bind,extra]},label],action,'d')).toThrow(NativeChatEditError);
});

it('accepts SDK origin recentering of straight/orthogonal lines without overlooking real path edits',()=>{
 const old=shape('edge',{type:'arrow',x:150,y:190,width:120,height:19,points:[[0,0],[120,19]]});
 const moved=shape('edge',{type:'arrow',x:161,y:190.5,width:170.21770203408465,height:19.769378779549214,points:[[.5,.5],[169.71770203408465,19.269378779549214]]});
 const restored={...moved,x:161.5,y:191,width:169.21770203408465,height:18.769378779549214,points:[[0,0],[169.21770203408465,18.769378779549214]]};
 const action=createNativeChatEdit([old],[moved],'d');
 const undo=advanceNativeChatEdit([restored],action,'d');expect(undo.action.state).toBe('undone');expect(undo.elements[0].points).toEqual(old.points);
 const redo=advanceNativeChatEdit(undo.elements,undo.action,'d');expect(redo.action.state).toBe('applied');
 expect(advanceNativeChatEdit([restored],redo.action,'d').action.state).toBe('undone');
 for(const changed of [{...restored,x:restored.x+.1},{...restored,points:[[0,0],[169.21770203408465,18.869378779549214]]},
   {...restored,endBinding:{elementId:'other'}},{...restored,width:200}]){
  expect(()=>advanceNativeChatEdit([changed],action,'d')).toThrow(NativeChatEditError);
 }
 const angle={...moved,angle:.5},rotated=createNativeChatEdit([old],[angle],'d');
 expect(()=>advanceNativeChatEdit([{...restored,angle:.5}],rotated,'d')).toThrow(NativeChatEditError);
});
it('recanonicalizes a persisted legacy guard for an adjacent arrow, without bypassing actual movement',()=>{
 const host=shape('host',{boundElements:[{id:'line',type:'arrow'}]});
 const line=shape('line',{type:'arrow',x:161,y:190.5,width:170.21770203408465,height:19.769378779549214,points:[[.5,.5],[169.71770203408465,19.269378779549214]],endBinding:{elementId:'host'}});
 const next={...host,strokeColor:'#f00'},action=createNativeChatEdit([host,line],[next,line],'d');
 const legacy={...action,guards:action.guards.map(g=>g.id==='line'?{...g,content:JSON.stringify(line)}:g)};
 const hydrated={...line,x:161.5,y:191,width:169.21770203408465,height:18.769378779549214,points:[[0,0],[169.21770203408465,18.769378779549214]]};
 expect(advanceNativeChatEdit([next,hydrated],legacy,'d').action.state).toBe('undone');
 expect(()=>advanceNativeChatEdit([next,{...hydrated,y:191.1}],legacy,'d')).toThrow(NativeChatEditError);
});
