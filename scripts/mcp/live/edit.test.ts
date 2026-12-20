import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {Timeline,documentOf} from './state';
import {userDelta} from './context';
import {editScene} from './edit';

const a={type:'rectangle',id:'a',x:10,y:20,width:90,height:50};
const b={...a,id:'b'};
const unused=async():Promise<never>=>{throw Error('unexpected render');};
test('autosaves and reads keep user changes until the next agent write',()=>{
  const live=new Timeline();
  live.applyAgent(live.latest.revision,documentOf([a,b]));
  for(let x=11;x<=25;x++)live.applyBrowser(live.latest.revision,documentOf([{...a,x,version:x}]),'client');
  live.readByAgent();
  const delta=userDelta(live.lastWrite.scene,live.readByAgent().scene);
  assert.deepEqual(delta.modified,[{id:'a',fields:{x:[10,25]}}]);
  assert.equal(delta.removed[0].id,'b');
  live.applyAgent(live.latest.revision,live.latest.scene);
  assert.deepEqual(userDelta(live.lastWrite.scene,live.latest.scene).modified,[]);
});
test('remove cleans references and dependent labels, abort on protected elements',async()=>{
  const scene=documentOf([{...a,boundElements:[{id:'c',type:'arrow'}]},b,
    {...a,type:'arrow',id:'c',startBinding:{elementId:'a'},endBinding:{elementId:'b'}},
    {...a,type:'text',id:'t',containerId:'c'}]);
  const before=structuredClone(scene);
  const out=await editScene(scene,{remove:['b'],changes:[{id:'a',dx:20}]},unused);
  assert.deepEqual(out.elements.map(e=>e.id),['a']);
  assert.deepEqual(out.elements[0].boundElements,[]);
  assert.equal(out.elements[0].x,30);
  assert.deepEqual(scene,before);
  scene.elements[2].locked=true;
  await assert.rejects(editScene(scene,{remove:['b']},unused),/locked/);
});

test('path rebasing and float drift are invisible, reshaping and style changes remain visible',()=>{
  const path={...a,type:'line',points:[[12,0],[0,10],[12,20]]};
  const rebased={...path,x:22+1e-13,points:[[0,0],[-12,10],[0,20]]};
  const diff=(p:typeof path)=>userDelta(documentOf([path]),documentOf([p])).modified;
  assert.deepEqual(diff(rebased),[]);
  assert.equal(diff({...rebased,points:[[0,0],[-10,10],[0,20]]}).length,1);
  assert.equal(diff(Object.assign({},rebased,{strokeColor:'#ff0000'})).length,1);
});
