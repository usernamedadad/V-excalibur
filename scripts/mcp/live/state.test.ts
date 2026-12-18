import {randomUUID} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {Canvases,Timeline,documentOf,LiveError} from './state';
import {liveHost} from './host';

const rect={type:'rectangle',id:'user-node',x:20,y:30,width:90,height:50,version:1};
const second={...rect,id:'other-node',x:340};
const is=(code:string)=>(e:unknown)=>e instanceof LiveError&&e.code===code;

test('agent and browser share one revision and reject stale writes',()=>{
  const canvas=new Timeline('Live test');
  const user=randomUUID(), empty=canvas.latest.revision;
  const first=canvas.applyAgent(empty,documentOf([rect,second]));
  canvas.presence(user,true);
  assert.throws(()=>canvas.assertAgentBase(first.revision),is('browser-editing'));
  const moved=canvas.applyBrowser(first.revision,documentOf([{...rect,x:80},second]),user);
  assert.throws(()=>canvas.applyAgent(first.revision,documentOf([rect])),is('revision-conflict'));
  assert.throws(()=>canvas.applyAgent(moved.revision,documentOf([rect])),is('read-required'));
  const current=canvas.readByAgent();
  assert.equal(current.scene.elements[0].x,80);
  canvas.applyAgent(current.revision,documentOf([...current.scene.elements,{...rect,id:'new'}]));
  assert.ok(canvas.latest.scene.elements.some(e=>e.id==='new'));
  assert.equal(canvas.snapshot(first.revision).scene.elements[0].x,20);
});

test('pending browser leases expire; historical read cannot authorize a current write',()=>{
  let now=100;
  const canvas=new Timeline('Live test',()=>now);
  const empty=canvas.latest.revision;
  canvas.presence(randomUUID(),true);
  assert.equal(canvas.editing,true);
  now+=20_000;
  assert.equal(canvas.editing,false);
  const user=canvas.applyBrowser(empty,documentOf([rect]),randomUUID());
  assert.equal(canvas.readByAgent(empty).revision,empty);
  assert.throws(()=>canvas.assertAgentBase(user.revision),is('read-required'));
});

test('scene rejects missing references, duplicate IDs and image embeddables without changing revision',()=>{
  const canvas=new Timeline;
  const revision=canvas.latest.revision;
  assert.throws(()=>canvas.applyAgent(revision,documentOf([rect,rect])),is('duplicate-id'));
  assert.throws(()=>canvas.applyAgent(revision,documentOf([{...rect,type:'image'}])),is('invalid-scene'));
  assert.throws(()=>canvas.applyAgent(revision,documentOf([rect,{...rect,type:'arrow',id:'arrow',endBinding:{elementId:'missing'}}])),is('invalid-binding'));
  assert.equal(canvas.latest.revision,revision);
});

test('view link stays on loopback and private state requires the matching session',async()=>{
  const canvases=new Canvases(), first=canvases.start(), second=canvases.start();
  const host=liveHost(canvases);
  try{
    const origin=await host.start();
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal((await fetch(origin+'/api/live')).status,401);
    const headers={Authorization:'Bearer '+first.token};
    assert.equal((await fetch(origin+'/api/live',{headers:{...headers,Origin:'https://example.invalid'}})).status,403);
    assert.equal((await fetch(origin+'/api/live',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}'})).status,403);
    const response=await fetch(origin+'/api/live',{headers});
    const value=await response.json() as {sessionId:string};
    assert.equal(value.sessionId,first.id);
    assert.notEqual(value.sessionId,second.id);
    const after=await fetch(origin+'/api/live?after='+first.latest.revision,{headers});
    assert.equal(after.status,204);
    const privatePath=await fetch(origin+'/package.json');
    assert.equal(privatePath.status,404);
    canvases.close(first.id);
    assert.equal((await fetch(origin+'/api/live',{headers})).status,401);
  }finally{host.close();}
});
