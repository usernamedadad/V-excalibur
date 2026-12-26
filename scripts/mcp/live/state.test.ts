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

test('previews and stale clients cannot register as active viewers',()=>{
  let now=100;
  const c=new Timeline('ready test',()=>now), user=randomUUID(), rev=c.latest.revision;
  assert.equal(c.viewerReady,false);
  c.ready(user,true,randomUUID());
  assert.equal(c.viewerReady,false);
  c.ready(user,true,rev);
  assert.equal(c.viewerReady,true);
  const {id}=c.beginDrawing(rev,'first');
  assert.equal(c.meta().working?.sequence,0);
  now+=9000;
  assert.equal(c.meta().working?.state,'drawing');
  assert.equal(c.publishDraft(id,documentOf([rect])),1);
  c.ready(user,true,rev);
  assert.equal(c.meta().working?.state,'drawing');
  c.ready(user,false,rev,undefined,3);
  c.ready(user,true,rev,undefined,2);
  assert.equal(c.viewerReady,false);
  c.cancelDrawing(id);
  assert.equal(c.latest.revision,rev);
  assert.equal(c.meta().history.length,1);
});

test('drafts are observed before progressing and exactly one version is committed; retries replay completion',async()=>{
  const c=new Timeline, client=randomUUID(), base=c.latest.revision;
  c.ready(client,true,base);
  const {id}=c.beginDrawing(base,'run-1');
  assert.throws(()=>c.beginDrawing(base,'run-1'),is('drawing-in-progress'));
  assert.equal(c.publishDraft(id,documentOf([rect])),1);
  assert.equal(c.meta().working?.scene.elements.length,1);
  assert.equal(c.latest.scene.elements.length,0);
  assert.equal(c.meta().history.length,1);
  assert.throws(()=>c.publishDraft(id,documentOf([rect,second])),is('draft-not-observed'));
  assert.throws(()=>c.commitDrawing(id,documentOf([rect])),is('draft-not-observed'));
  // A forged future sequence is ignored.
  c.ready(client,true,base,{id,sequence:2});
  assert.throws(()=>c.publishDraft(id,documentOf([rect,second])),is('draft-not-observed'));
  c.ready(client,true,base,{id,sequence:1});
  await c.waitForObservation(id,1);
  assert.equal(c.publishDraft(id,documentOf([rect,second])),2);
  c.ready(client,true,base,{id,sequence:2});
  await c.waitForObservation(id,2);
  // Cannot commit hidden changes after the final batch was shown.
  assert.throws(()=>c.commitDrawing(id,documentOf([rect])),is('draft-not-observed'));
  const committed=c.commitDrawing(id,documentOf([rect,second]));
  assert.equal(c.meta().working,undefined);
  assert.equal(c.meta().history.length,2);
  assert.equal(c.latest.scene.elements.length,2);
  assert.equal(c.beginDrawing(base,'run-1').completed?.revision,committed.revision);
  assert.equal(c.meta().history.length,2);
});

test('cancellation clears only uncommitted draft and browser edits invalidate concurrent drawing',async()=>{
  const c=new Timeline, client=randomUUID(), base=c.latest.revision;
  c.ready(client,true,base);
  const {id}=c.beginDrawing(base,'run');
  const seq=c.publishDraft(id,documentOf([rect]));
  const abort=new AbortController();
  abort.abort();
  await assert.rejects(c.waitForObservation(id,seq,abort.signal),is('drawing-cancelled'));
  assert.equal(c.meta().working,undefined);
  assert.equal(c.latest.revision,base);
  const retry=c.beginDrawing(base,'run');
  assert.notEqual(retry.id,id);
  c.publishDraft(retry.id,documentOf([rect]));
  const manual=c.applyBrowser(base,documentOf([second]),client);
  assert.equal(c.meta().lastOperation?.status,'cancelled');
  assert.equal(c.latest.revision,manual.revision);
  assert.deepEqual(c.latest.scene.elements.map(e=>e.id),[second.id]);
  assert.throws(()=>c.commitDrawing(retry.id,documentOf([rect])),is('drawing-cancelled'));
});

test('HTTP ready/observation/cancel are authenticated same-origin and draft cursor works before committed revision changes',async()=>{
  const canvases=new Canvases(), first=canvases.start(), secondCanvas=canvases.start();
  const host=liveHost(canvases);
  try{
    const origin=await host.start();
    const revision=first.latest.revision,clientId=randomUUID();
    const headers={Authorization:'Bearer '+first.token,Origin:origin,'Content-Type':'application/json'};
    const post=(path:string,body:unknown,extra={})=>fetch(origin+path,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
    const initial=await fetch(origin+'/api/live',{headers});
    const value=await initial.json() as ReturnType<Timeline['meta']>;
    assert.equal(value.viewerReady,false);
    assert.equal(first.viewerReady,false);
    assert.equal((await post('/api/ready',{clientId,visible:true,revision},{Origin:'https://example.invalid'})).status,403);
    assert.equal((await post('/api/ready',{clientId,visible:true,revision},{Authorization:'Bearer '+secondCanvas.token})).status,204);
    assert.equal(first.viewerReady,false);
    assert.equal(secondCanvas.viewerReady,false);
    assert.equal((await post('/api/ready',{clientId,visible:true,revision})).status,204);
    const {id}=first.beginDrawing(revision,'http-test');
    const sequence=first.publishDraft(id,documentOf([rect]));
    const draft=await fetch(origin+'/api/live?after='+revision+'&cursor='+encodeURIComponent(value.cursor),{headers});
    const current=await draft.json() as ReturnType<Timeline['meta']>&{snapshot:{scene:{elements:unknown[]}}};
    assert.equal(current.working?.sequence,sequence);
    assert.equal(current.working?.scene.elements[0].id,rect.id);
    assert.equal(current.snapshot.scene.elements.length,0);
    assert.equal((await fetch(origin+'/api/live?after='+revision+'&cursor='+encodeURIComponent(current.cursor),{headers})).status,204);
    assert.equal((await post('/api/ready',{clientId,visible:true,revision,observed:{id,sequence}})).status,204);
    await first.waitForObservation(id,sequence);
    assert.equal((await post('/api/cancel',{id})).status,204);
    assert.equal(first.meta().working,undefined);
    assert.equal(first.latest.revision,revision);
    assert.equal(secondCanvas.latest.scene.elements.length,0);
  }finally{host.close();}
});


test('disconnected viewers allow background completion but cannot bypass a pending edit',async()=>{
  const canvas=new Timeline,client=randomUUID(),base=canvas.latest.revision;
  canvas.ready(client,true,base);
  const {id}=canvas.beginDrawing(base,'recover');
  const seq=canvas.publishDraft(id,documentOf([rect]));
  canvas.ready(client,false,base);
  await canvas.waitForObservation(id,seq);
  assert.equal(canvas.latest.revision,base);
  canvas.presence(client,true);
  assert.throws(()=>canvas.commitDrawing(id,documentOf([rect])),is('browser-editing'));
  canvas.presence(client,false);
  assert.throws(()=>canvas.commitDrawing(id,documentOf([second])),is('draft-not-observed'));
  canvas.commitDrawing(id,documentOf([rect]));
  assert.equal(canvas.meta().history.length,2);
});

test('slow first rendering stage renews visible ready with sequence zero but never authorizes commit',async()=>{
  let clock=100;
  const canvases=new Canvases(()=>clock), canvas=canvases.start('Slow renderer');
  const host=liveHost(canvases);
  try {
    const origin=await host.start(), revision=canvas.latest.revision,clientId=randomUUID();
    const headers={Authorization:'Bearer '+canvas.token,Origin:origin,'Content-Type':'application/json'};
    const ready=(serial:number,observed?:{id:string;sequence:number})=>fetch(origin+'/api/ready',{
      method:'POST',headers,body:JSON.stringify({clientId,visible:true,revision,serial,observed})
    });
    assert.equal((await ready(1)).status,204);
    const {id}=canvas.beginDrawing(revision,'slow-first-render');
    assert.equal(canvas.meta().working?.sequence,0);
    // Keep the window painted while the model/renderer takes over one lease.
    // Use the injectable monotonic clock rather than making the test sleep.
    for(let i=2;i<=7;i++){
      clock+=3_000;
      const first=await ready(i,{id,sequence:0});
      assert.equal(first.status,204);
    }
    assert.equal(canvas.viewerReady,true);
    assert.equal(canvas.latest.revision,revision);
    assert.throws(()=>canvas.commitDrawing(id,canvas.latest.scene),is('draft-not-observed'));
    const sequence=canvas.publishDraft(id,documentOf([rect]));
    assert.equal(sequence,1);
    assert.throws(()=>canvas.commitDrawing(id,documentOf([rect])),is('draft-not-observed'));
    assert.equal((await ready(8,{id,sequence})).status,204);
    await canvas.waitForObservation(id,sequence);
    const final=canvas.commitDrawing(id,documentOf([rect]));
    assert.equal(final.scene.elements.length,1);
    assert.equal(canvas.meta().history.length,2);
  } finally { host.close(); }
});

test('closing a tab between acknowledged preview and final layout keeps the operation valid',async()=>{
  const canvas=new Timeline,client=randomUUID(),base=canvas.latest.revision;
  canvas.ready(client,true,base);
  const {id}=canvas.beginDrawing(base,'between-batches');
  const first=canvas.publishDraft(id,documentOf([rect]));
  canvas.ready(client,true,base,{id,sequence:first});
  await canvas.waitForObservation(id,first);
  canvas.ready(client,false,base);
  const final=documentOf([rect,second]);
  const last=canvas.publishDraft(id,final);
  await canvas.waitForObservation(id,last);
  assert.equal(canvas.commitDrawing(id,final).scene.elements.length,2);
  assert.equal(canvas.meta().history.length,2);
});
