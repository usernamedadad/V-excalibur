import {expect,it} from 'vitest';
import {assessDestructiveEdit} from './destructiveEditPolicy';
import type {SceneElement} from './design';
import {directDelete} from './deleteIntent';

const node=(id:string,x:number):SceneElement=>({id,type:'rectangle',x,y:0,width:100,height:50});
const label=(id:string,containerId:string,text:string):SceneElement=>({id,type:'text',containerId,text,x:0,y:0,width:50,height:20});
const arrow=(id:string,start:string,end:string):SceneElement=>({id,type:'arrow',x:0,y:0,width:100,height:0,points:[[0,0],[100,0]],startBinding:{elementId:start},endBinding:{elementId:end}});
const a=node('a',0),b=node('b',200),c=node('c',400);
const al=label('al','a','Gateway'),bl=label('bl','b','Storage'),cl=label('cl','c','Client');
const ab=arrow('ab','a','b'),bc=arrow('bc','b','c');
const cap={...label('ab-cap','ab','request'),containerId:null,customData:{autoFlowConnectorCaption:{arrowId:'ab',captionId:'ab-cap'}}};
const free={id:'title',type:'text',text:'Service topology',x:20,y:-80,width:150,height:20};
const scene=[a,al,b,bl,c,cl,ab,bc,cap,free];
const check=(after:SceneElement[],authorizedIds:string[]=[],before:SceneElement[]=scene)=>assessDestructiveEdit({
 before,after,survivingIds:new Set(after.filter(e=>!e.isDeleted).map(e=>e.id)),authorizedIds
});

it('does not ask to confirm normal movements, text edits, connections or additions',()=>{
 const result=check([...scene.map(e=>e.id==='a'?{...e,x:20}:e.id==='al'?{...e,text:'Renamed gateway'}:e),node('d',600),arrow('cd','c','d')]);
 expect(result).toMatchObject({allowed:true,requiresConfirmation:false,count:0,removedIds:[]});
});
it('protects an unrequested semantic deletion regardless of selection or model claim',()=>{
 const after=scene.filter(e=>!['a','al','ab','ab-cap'].includes(e.id));
 const result=check(after);
 expect(result).toMatchObject({allowed:false,requiresConfirmation:true,removedIds:['a','al','ab','ab-cap'],objectIds:['a','ab'],count:2});
 // No natural-language assertions or model output are part of this interface.
 expect(check(after, ['b']).allowed).toBe(false);
});
it('accepts a real deterministic single-delete authorization including cascade, but not a neighbour',()=>{
 const command=directDelete('delete',scene,['a']);
 expect(command).toEqual({kind:'remove',ids:['a']});
 const authorized=command?.kind==='remove'?command.ids:[];
 const result=check(scene.filter(e=>!['a','al','ab','ab-cap'].includes(e.id)),authorized);
 expect(result).toMatchObject({allowed:true,requiresConfirmation:false,count:2});
 expect(check(scene.filter(e=>!['a','al','ab','ab-cap','c','cl','bc'].includes(e.id)),authorized).allowed).toBe(false);
});
it('allows a true confirming multi-selection or last-item deletion, but never treats selection itself as approval',()=>{
 expect(check([],[],[a,al])).toMatchObject({requiresConfirmation:true,clearsCanvas:true,entirePreviousDrawingRemoved:true,count:1});
 expect(check([],['a'],[a,al])).toMatchObject({allowed:true,clearsCanvas:true,count:1});
 expect(check([free],['a','b'],[a,al,b,bl,ab,cap,free])).toMatchObject({allowed:true,clearsCanvas:false,count:3});
 expect(check([],scene.map(e=>e.id))).toMatchObject({allowed:true,clearsCanvas:true});
});
it('only evaluates effective deletions after scope/lock planning',()=>{
 const plannedResult=[...scene];
 const result=check(plannedResult);
 expect(result).toMatchObject({allowed:true,count:0});
 expect(check(scene.filter(e=>e.id!=='b')).allowed).toBe(false);
});
it('permits a redraw with new IDs that preserves every underlying subject, label and connection',()=>{
 const revised=[{...a,id:'a2',x:40},{...al,id:'al2',containerId:'a2'},
  {...b,id:'b2',x:340},{...bl,id:'bl2',containerId:'b2'},
  {...c,id:'c2',x:660},{...cl,id:'cl2',containerId:'c2'},
  arrow('ab2','a2','b2'),arrow('bc2','b2','c2'),
  {...cap,id:'cap2',customData:{autoFlowConnectorCaption:{arrowId:'ab2',captionId:'cap2'}}},{...free,id:'title2'}];
 expect(check(revised)).toMatchObject({allowed:true,count:0,entirePreviousDrawingRemoved:false});
 // Same count of unrelated replacements is not preservation.
 const changed=revised.map(e=>e.id==='bl2'?{...e,text:'Unrelated storage name'}:e);
 expect(check(changed).requiresConfirmation).toBe(true);
 // Same nodes but missing a specific connection is genuinely semantic loss.
 expect(check(revised.filter(e=>e.id!=='bc2')).removedIds).toContain('bc');
});
it('does not use one newly drawn object to justify multiple independent same-name nodes',()=>{
 const before=[a,label('a-label','a','Request'),b,label('b-label','b','Request')];
 const revised=[{...a,id:'new'},label('new-label','new','Request')];
 const result=check(revised,[],before);
 expect(result.requiresConfirmation).toBe(true);
 expect(result.count).toBe(1);
 expect(result.objectIds).toHaveLength(1);
});
it('does not treat an arbitrary replacement of an unlabeled glyph/image as proof of preservation',()=>{
 const old={...a,type:'image',fileId:'old-image'};
 const different={...old,id:'new',fileId:'different-image'};
 expect(check([different],[],[old]).requiresConfirmation).toBe(true);
 expect(check([{...a,id:'new',x:15}],[],[a]).allowed).toBe(true);
});
it('allows label re-instantiation on the same host without equating unrelated free text',()=>{
 expect(check([a,label('new','a','Changed title')],[],[a,al]).allowed).toBe(true);
 expect(check([a,{...al,id:'new',containerId:null}],[],[a,al]).requiresConfirmation).toBe(true);
 expect(check([a],[],[a,al]).requiresConfirmation).toBe(true);
});
it('does not charge stock component and styling regeneration as semantic removal',()=>{
 const owner={...a,opacity:0,customData:{autoFlowLibrary:{instanceId:'a',libraryItemId:'fixture'}}};
 const part={id:'stock-part',type:'line',customData:{autoFlowLibrary:{instanceId:'a',libraryItemId:'fixture'}}};
 const dec={...a,id:'vex-style-shadow-a',customData:{vexStyleDecoration:{version:1,ownerId:'a',kind:'shadow'}}};
 expect(check([owner,{...part,id:'replacement-stock'}],[],[owner,part,dec])).toMatchObject({allowed:true,count:0});
 expect(check([owner],[],[owner,part,dec])).toMatchObject({requiresConfirmation:true,count:1});
 expect(check([],[],[owner,part,dec])).toMatchObject({requiresConfirmation:true,count:1,removedIds:['a','stock-part']});
});
it('detects making visible authored items disappear with opacity zero, without flagging intentionally invisible anchors',()=>{
 expect(check([{...a,opacity:0}],[],[a])).toMatchObject({requiresConfirmation:true,clearsCanvas:true,count:1});
 const hidden={...a,opacity:0,customData:{autoFlowLibrary:{instanceId:'a'}}};
 expect(check([hidden],[],[hidden])).toMatchObject({allowed:true,count:0});
});
it('the conservative ID-only check accepts explicit current authorization and does not infer additions as safe',()=>{
 expect(assessDestructiveEdit({before:[a,al],survivingIds:new Set(['replacement']),authorizedIds:[]})).toMatchObject({requiresConfirmation:true});
 expect(assessDestructiveEdit({before:[a,al],survivingIds:new Set(),authorizedIds:['a']})).toMatchObject({allowed:true,count:1});
});
