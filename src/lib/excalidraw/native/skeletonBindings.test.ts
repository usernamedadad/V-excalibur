import {expect,it} from 'vitest';
import {convertibleBindings,convertWithFrames} from './skeletonBindings';

it.each(['arrow','triangle','dot','bar'])('renders an explicitly headed line as a native arrow: %s',head=>{
 const line={id:'directed',type:'line',x:10,y:20,points:[[0,0],[60,0],[60,40]],
  endArrowhead:head,strokeColor:'#a12c43',groupIds:['relation']};
 const snapshot=structuredClone(line),[rendered]=convertibleBindings([line]);
 expect(rendered).toMatchObject({...line,type:'arrow'});
 expect(rendered.startBinding).toBeUndefined();expect(rendered.endBinding).toBeUndefined();
 expect(line).toEqual(snapshot);
});

it('keeps ordinary and explicitly headless lines as lines',()=>{
 const lines=[{id:'plain',type:'line',x:0,y:0,points:[[0,0],[20,0]]},
  {id:'headless',type:'line',x:0,y:20,points:[[0,0],[20,0]],startArrowhead:null,endArrowhead:null}];
 expect(convertibleBindings(lines).map(line=>line.type)).toEqual(['line','line']);
});

it('does not invent an end head for a line whose explicit head is only at the start',()=>{
 const [line]=convertibleBindings([{id:'backward',type:'line',x:0,y:0,points:[[0,0],[80,0]],startArrowhead:'arrow'}]);
 expect(line).toMatchObject({type:'arrow',startArrowhead:'arrow',endArrowhead:null});
 const [arrow]=convertibleBindings([{id:'ordinary',type:'arrow',x:0,y:0,points:[[0,0],[80,0]]}]);
 expect(arrow.endArrowhead).toBeUndefined();
});
import {NativeDesign} from './design';
import {reconcileEndpoints} from './endpoints';
const left={id:'left',type:'line' as const,x:0,y:0,points:[[0,0] as [number,number],[0,300] as [number,number]]};
const right={id:'right',type:'rectangle' as const,x:400,y:0,width:100,height:300};
const message={id:'message',type:'arrow' as const,x:0,y:80,points:[[0,0] as [number,number],[400,30] as [number,number]],start:{id:'left'},end:{id:'right'}};
it('preserves a sloped line contact and retains the supported binding at its other end',()=>{
  const original=structuredClone(message);
  const output=convertibleBindings([left,right,message]);
  expect(output[2]).toMatchObject({id:'message',x:0,y:80,points:[[0,0],[400,30]],startBinding:null,end:{id:'right'}});
  expect(output[2]).not.toHaveProperty('start');expect(message).toEqual(original);
  expect(output[0]).toMatchObject({width:0,height:300,points:left.points});
  expect(output.map(element=>element.id)).toEqual(['left','right','message']);
});
it('supports line contacts in the native protocol without accepting absent targets or self references',()=>{
  const design=new NativeDesign();design.accept({type:'upsert',elements:[left,right,message]});
  expect(()=>design.accept({type:'finish',title:'Messages'})).not.toThrow();
  const invalid=new NativeDesign();invalid.accept({type:'upsert',elements:[{...message,end:{id:'missing'}}]});
  expect(()=>invalid.accept({type:'finish',title:'Invalid'})).toThrow('无效引用');
});
it('keeps the model path on zero-width lines and avoids the SDK binding failure for images too',()=>{
  const free={...message,end:null};expect(reconcileEndpoints(free,new Map([['left',left]]))).toBe(free);
  const image={id:'photo',type:'image',x:0,y:0,width:100,height:100};
  expect(convertibleBindings([image,{...message,start:{id:'photo'},end:null}])[1]).toMatchObject({startBinding:null,points:message.points});
});
it('waits for an explicit endpoint to enter the drawable set, not merely the received ID set',()=>{
 const region={...right,id:'region',children:['later']};
 const edge={...message,start:{id:'region'},end:{id:'right'}};
 const design=new NativeDesign();design.accept({type:'upsert',elements:[region,right,edge]});
 const ready=()=>[...design.changes.values()].filter(e=>design.ready(e));
 expect(ready().map(e=>e.id)).toContain('message');
 expect(convertibleBindings(ready(),true).map(e=>e.id)).toEqual(['right']);
 design.accept({type:'upsert',elements:[{...right,id:'later'}]});
 expect(convertibleBindings(ready(),true).find(e=>e.id==='message')).toMatchObject({start:{id:'region'},end:{id:'right'}});
});

it('adapts partial and saved frames without clipping cross-frame connections',()=>{
  const frame={id:'f',type:'frame',x:0,y:0,children:['node','pending']};
  const source=[frame,{id:'saved',type:'frame'},{id:'node',type:'rectangle',frameId:'f'},
    {id:'other',type:'ellipse'},{id:'edge',type:'arrow',endBinding:{elementId:'other'}}];
  const result=convertWithFrames(source,input=>{
    expect(input[0].children).toEqual(['node']);
    expect(input[1].children).toEqual([]);
    return input.map(e=>e.type==='frame'?{...e,x:42,y:42}:e.type==='arrow'?{...e,frameId:'f'}:e);
  });
  expect(result[0]).toMatchObject({x:0,y:0});
  expect(result.at(-1)?.frameId).toBeNull();
  expect(frame.children).toEqual(['node','pending']);
});
