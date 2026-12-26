import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {canvasNodes,canvasConnections} from './nodes';
import {documentOf,Timeline} from './state';
import {draftSequence,operationKey,drawOperation,extensionBase} from './drawing';
import {sceneQuality} from '../../../src/lib/excalidraw/native/quality';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';

const box=(id:string,x=0,extra:Partial<SceneElement>={}):SceneElement=>({
  id,type:'rectangle',x,y:20,width:100,height:60,...extra,
});
const caption=(id:string,containerId:string):SceneElement=>({
  id,type:'text',x:20,y:30,width:80,height:20,text:id,containerId,
});
describe('real native drawing stages',()=>{
  it('retains native binding dependencies without altering the final scene',()=>{
    const base=documentOf([box('old')]);
    const elements=[
      box('old',0,{boundElements:[{id:'edge',type:'arrow'}]}),
      box('new',240,{boundElements:[{id:'edge',type:'arrow'},{id:'name',type:'text'}]}),
      caption('name','new'),
      box('second',480),box('third',720),
      {id:'edge',type:'arrow',x:100,y:30,width:140,height:0,points:[[0,0],[140,0]],startBinding:{elementId:'old'},endBinding:{elementId:'new'}} as SceneElement,
    ];
    const final=documentOf(elements),snapshots=draftSequence(base,final);
    assert.ok(snapshots.length>1);
    assert.ok(snapshots[0].elements.length<final.elements.length);
    for(const stage of snapshots)assert.deepEqual(sceneQuality(stage.elements).dangling,[]);
    assert.deepEqual(snapshots.at(-1),final);
    assert.deepEqual(snapshots.at(-1)?.elements,elements);
  });
  it('does not let a whole-scene group prevent visible stages',()=>{
    const scene=documentOf(Array.from({length:18},(_,i)=>box(String(i),100*i,{groupIds:['whole']})));
    const stages=draftSequence(documentOf(),scene);
    assert.ok(stages.length>1);
    assert.deepEqual(stages.at(-1),scene);
  });
  it('deduplicates canonical requests, preserving semantically meaningful element order and revision',()=>{
    assert.equal(operationKey('scene','r1',{title:'x',other:1}),operationKey('scene','r1',{other:1,title:'x'}));
    assert.notEqual(operationKey('scene','r1',{nodes:[1,2]}),operationKey('scene','r1',{nodes:[2,1]}));
    assert.notEqual(operationKey('scene','r1',{}),operationKey('scene','r2',{}));
  });
});

it('publishes early before final render, and commits once',async()=>{
  const previous=process.env.MCP_OPEN_BROWSER;
  process.env.MCP_OPEN_BROWSER='0';
  const t=new Timeline(),base=t.latest.revision;
  let rendered=0,finished=false;
  const make=async (_:unknown,preview:(scene:ReturnType<typeof documentOf>)=>Promise<void>)=>{
    rendered++;
    const one=documentOf([box('a')]);
    await preview(one);
    assert.equal(t.latest.revision,base);
    finished=true;
    return {scene:documentOf([box('a'),box('b',200),box('c',400)]),result:42};
  };
  let sawEarly=false;
  let timer:ReturnType<typeof setInterval>|undefined;
  try {
    const offline=new Timeline();
    const background=await drawOperation(offline,offline.latest.revision,'art',{},async()=>({
      scene:documentOf([box('a')]),result:42
    }));
    assert.equal(background.snapshot.scene.elements.length,1);
    assert.equal(offline.meta().history.length,2);
    assert.equal(rendered,0);
    assert.equal(t.latest.scene.elements.length,0);
    t.ready('viewer',true,base);
    timer=setInterval(()=>{
      const active=t.meta().working;
      if(!active)return;
      if(active.sequence===1&&!finished)sawEarly=true;
      t.ready('viewer',true,base,{id:active.id,sequence:active.sequence});
    },25);
    const {snapshot}=await drawOperation(t,base,'art',{},make);
    assert.ok(sawEarly);
    assert.equal(snapshot.scene.elements.length,3);
    assert.equal(t.meta().history.length,2);
    const retry=await drawOperation(t,base,'art',{},make);
    assert.equal(retry.replayed,true);
    assert.equal(rendered,1);
  }finally{
    if(timer)clearInterval(timer);
    if(previous===undefined)delete process.env.MCP_OPEN_BROWSER;else process.env.MCP_OPEN_BROWSER=previous;
  }
});

it('requires an explicit base for duplicate extensions and after manual changes',()=>{
  const t=new Timeline(),initial=t.latest.revision;
  assert.equal(extensionBase(t),initial);
  assert.throws(()=>extensionBase(t,true),{code:'read-required'});
  assert.equal(extensionBase(t,true,initial),initial);
  const manual=t.applyBrowser(initial,documentOf([box('manual')]),'viewer');
  assert.throws(()=>extensionBase(t,false),{code:'read-required'});
  assert.equal(extensionBase(t,false,manual.revision),manual.revision);
});

it('a cancellation immediately after final acknowledgement cannot commit',async()=>{
  const t=new Timeline(),base=t.latest.revision,controller=new AbortController();
  t.ready('viewer',true,base);
  const observe=t.waitForObservation.bind(t);
  t.waitForObservation=async(...args)=>{
    await observe(...args);
    controller.abort();
  };
  const timer=setInterval(()=>{
    const active=t.meta().working;
    if(active)t.ready('viewer',true,base,{id:active.id,sequence:active.sequence});
  },25);
  try{
    await assert.rejects(drawOperation(t,base,'art',{},async()=>({scene:documentOf([box('one')]),result:null}),controller.signal),{code:'drawing-cancelled'});
    assert.equal(t.latest.revision,base);
    assert.equal(t.latest.scene.elements.length,0);
    assert.equal(t.meta().history.length,1);
  }finally{clearInterval(timer);}
});

it('uses visible arrowheads for manual connections, including unnamed shape IDs',()=>{
  const a=box('a'),b=box('b',200);
  const edge={...box('edge'),type:'arrow',startBinding:{elementId:'a'},endBinding:{elementId:'b'}};
  for(const [startArrowhead,endArrowhead,ab,ba] of [
    ['arrow',null,false,true],[null,'arrow',true,false],['arrow','arrow',true,true],[null,null,true,true]
  ] as const){
    const elements=[a,b,{...edge,startArrowhead,endArrowhead}];
    assert.deepEqual(canvasConnections(elements),[{id:'edge',a:ab?'a':'b',b:ab?'b':'a',both:ab&&ba}]);
    const nodes=canvasNodes(documentOf(elements));
    assert.deepEqual(nodes.map(n=>n.connectsTo),[ab?['b']:[],ba?['a']:[]]);
  }
});
