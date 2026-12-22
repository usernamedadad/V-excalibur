
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

const oldEntry=process.env.QA_ID_OLD_ENTRY || 'output/qa-id-old146/package/scripts/mcp/server.mjs';
const newEntry=process.env.QA_CANDIDATE_ENTRY || 'output/mcp/package/scripts/mcp/server.mjs';
const fixture=name=>readFile(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8').then(JSON.parse);
const collision=await fixture('qwen-optimizer-collision');
assert.equal(collision.elements.length,101);
const occurrences=collision.elements.map((e,i)=>({e,i})).filter(({e})=>e.id==='cB');
assert.deepEqual(occurrences.map(x=>x.i),[14,30]);
const fixed=structuredClone(collision);
fixed.elements[30].id='cB__dup_2';
const specs=[
 ['historical-picker','diagram_create',await fixture('historical-picker')],
 ['historical-yew','diagram_create',await fixture('historical-yew')],
 ['historical-optimizer','scene_create',await fixture('historical-optimizer')],
 ['historical-power','scene_create',await fixture('historical-power')],
 ['historical-states','scene_create',await fixture('historical-states')],
 ['corrected-collision','scene_create',fixed],
];
const env={...process.env,MCP_OPEN_BROWSER:'0'};delete env.MCP_BENCHMARK_MODE;
const browser=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL || (process.platform==='win32'?'msedge':undefined)});
const ctx=await browser.newContext({viewport:{width:1440,height:810},reducedMotion:'reduce'});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,message,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await f())return;await sleep(100)}assert.fail(message);}
let client;
async function connect(entry){
 const c=new Client({name:'canvas-id-regression',version:'1'});
 await c.connect(new StdioClientTransport({command:process.execPath,args:entry.endsWith('.ts')?['--import','tsx',resolve(entry)]:[resolve(entry)],stderr:'pipe',env}));
 return c;
}
const raw=(name,args)=>client.callTool({name,arguments:args},undefined,{timeout:120000});
function parse(result){if(result.structuredContent)return result.structuredContent;try{return JSON.parse(result.content?.[0]?.text||'{}')}catch{return {message:result.content?.[0]?.text};}}
async function call(name,args){const r=await raw(name,args);assert.ok(!r.isError,r.content?.[0]?.text);return parse(r);}
async function meta(session){const u=new URL(session.url);const r=await fetch(u.origin+'/api/live',{headers:{authorization:'Bearer '+u.hash.slice(1)}});assert.equal(r.status,200);return r.json();}
async function ready(s){await page.goto('about:blank');await page.goto(s.url);await page.locator('.live-board canvas.excalidraw__canvas.static').waitFor({timeout:30000});await until(async()=> (await meta(s)).viewerReady,'viewer did not initialize');}
async function create(title){const s=await call('canvas_start',{title});await ready(s);return s;}
const args=(s,spec)=>({sessionId:s.sessionId,baseRevision:s.revision,...spec});
const read=s=>call('canvas_read',{sessionId:s.sessionId,includeScene:true});
async function close(s){await page.goto('about:blank');await call('canvas_close',{sessionId:s.sessionId});}
function signature(scene){
 const es=scene.elements,ids=new Map(es.map((e,i)=>[e.id,i])),groups=new Map();
 const ref=id=>id==null?null:ids.get(id)??String(id).replace(/^mcp-[0-9a-f]+-/,'');
 const map=v=>typeof v==='number'?Math.round(v*10000)/10000:Array.isArray(v)?v.map(map):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,map(x)])):v;
 return es.map(e=>({
  ...Object.fromEntries(['type','x','y','width','height','angle','points','text','originalText','fontSize','fontFamily','textAlign','verticalAlign','strokeColor','backgroundColor','strokeStyle','strokeWidth','fillStyle','opacity','roughness','roundness','startArrowhead','endArrowhead','locked','isDeleted'].filter(k=>e[k]!==undefined).map(k=>[k,map(e[k])])),
  containerId:ref(e.containerId),frameId:ref(e.frameId),
  startBinding:e.startBinding?{...map(e.startBinding),elementId:ref(e.startBinding.elementId)}:null,
  endBinding:e.endBinding?{...map(e.endBinding),elementId:ref(e.endBinding.elementId)}:null,
  boundElements:(e.boundElements??[]).map(x=>({...x,id:ref(x.id)})),
  groupIds:(e.groupIds??[]).map(g=>{if(!groups.has(g))groups.set(g,groups.size);return groups.get(g);})
 }));
}
function compare(actual,expected,name){
 const bad=[],drift=[];let maximum=0;
 const walk=(a,b,path)=>{
  if(typeof a==='number'&&typeof b==='number'){
   const d=Math.abs(a-b);maximum=Math.max(maximum,d);
   const m=/^scene[.]([0-9]+)[.](x|y|width|height|points)(?:[.]|$)/.exec(path);
   const art=m&&/^mcp-[0-9a-f]+-art-n[0-9]+-/.test(expected.elements[Number(m[1])]?.id??'');
   if(d>(art?2:.5))drift.push([path,a,b,d]);
  }else if(a&&b&&typeof a==='object'&&typeof b==='object'){
   for(const k of new Set([...Object.keys(a),...Object.keys(b)]))walk(a[k],b[k],path+'.'+k);
  }else if(a!==b)bad.push([path,a,b]);
 };
 walk(signature(actual),signature(expected),'scene');
 assert.equal(bad.length,0,name+' semantic difference '+JSON.stringify(bad.slice(0,4)));
 assert.equal(drift.length,0,name+' geometry drift '+JSON.stringify(drift.slice(0,4)));
 console.log(name,'native elements',actual.elements.length,'maximum numeric drift',maximum.toFixed(4));
}
async function captureOld(){
 client=await connect(oldEntry);
 const version=client.getServerVersion();assert.equal(version.version,'1.4.6');
 const baseline={version,scenes:{}};
 console.log('Capturing 1.4.6 package, fixed inputs');
 for(const [name,tool,spec] of specs){
  const s=await create(name);
  const out=await call(tool,args(s,spec)),result=await read(s);
  assert.equal(out.revision,result.revision);assert.ok(result.scene.elements.length>1);
  baseline.scenes[name]=result.scene;
  console.log(name,result.scene.elements.length,'baseline native elements');
  await close(s);
 }
 await mkdir('output/qa-id-old146',{recursive:true});
 await writeFile('output/qa-id-old146/reference.json',JSON.stringify(baseline));
 return baseline;
}
async function hold(p,s,name,arguments_){
 let release,signal,gate;
 const first=new Promise(r=>signal=r);
 const route=async r=>{
  if(r.request().postDataJSON()?.observed?.sequence>0){if(!gate){gate=new Promise(r=>release=r);signal();}await gate;}
  try{await r.continue()}catch{/* navigation */}
 };
 await p.route('**/api/ready',route);
 const pending=raw(name,arguments_);
 await Promise.race([first,pending.then(r=>{throw Error('Returned before an observed native draft: '+JSON.stringify(parse(r)).slice(0,1000));}),new Promise((_,reject)=>setTimeout(()=>reject(Error('No native draft observed')),45000).unref())]);
 return {pending,done:async()=>{release?.();await p.unroute('**/api/ready',route)}};
}
async function runNew(baseline){
 client=await connect(newEntry);
 console.log('Candidate',client.getServerVersion());
 for(const [name,tool,spec] of specs.slice(0,5)){
  const s=await create(name);
  const out=await call(tool,args(s,spec)),result=await read(s);
  assert.equal(result.revision,out.revision);
  assert.equal((await meta(s)).history.length,2);
  compare(result.scene,baseline.scenes[name],name);
  await close(s);
 }
 const s=await create('Unreferenced duplicate ID repair');
 const rawRequest=args(s,collision);
 const flight=await hold(page,s,'scene_create',rawRequest);
 try{
  const state=await meta(s);
  assert.equal(state.history.length,1);assert.equal(state.snapshot.scene.elements.length,0);
  assert.ok(state.working.scene.elements.length>0);
 }finally{await flight.done();}
 const reply=await flight.pending;assert.ok(!reply.isError,reply.content?.[0]?.text);
 const result=parse(reply),scene=(await read(s)).scene;
 assert.equal(scene.elements.length,baseline.scenes['corrected-collision'].elements.length);
 assert.equal(new Set(scene.elements.map(e=>e.id)).size,scene.elements.length);
 assert.equal(result.idRepairs.length,1);
 const repair=result.idRepairs[0];assert.equal(repair.inputIndex,30);assert.equal(repair.originalId,'cB');assert.equal(repair.repairedId,'cB__dup_2');
 if(repair.finalIds?.length)for(const id of repair.finalIds)assert.ok(scene.elements.some(e=>e.id===id));
 const oldRect=scene.elements.find(e=>e.id.endsWith('-cB'));
 const text=scene.elements.find(e=>e.id.endsWith('-cB__dup_2'));
 assert.equal(oldRect.type,'rectangle');assert.equal(text.type,'text');assert.equal(text.text.split(String.fromCharCode(10)).join(' '),collision.elements[30].text);
 compare(scene,baseline.scenes['corrected-collision'],'fresh collision vs explicit old repair');
 const same=await call('scene_create',rawRequest);assert.equal(same.revision,result.revision);assert.deepEqual((await read(s)).scene.elements,scene.elements);assert.equal((await meta(s)).history.length,2);
 console.log('Real 101-element Cb collision rendered without loss; idRepairs and replay same revision passed');
 // Request with an actual ambiguous arrow: the server cannot know which of two shapes is the endpoint.
 const base=await read(s); await until(async()=> (await meta(s)).viewerReady,'viewer ready after original repair');
 const ambiguous={title:'Ambiguous duplicate reference',elements:[
  {id:'ambiguous',type:'rectangle',x:50,y:80,width:150,height:70},
  {id:'ambiguous',type:'rectangle',x:300,y:80,width:150,height:70},
  {id:'target',type:'rectangle',x:600,y:80,width:150,height:70},
  {id:'edge',type:'arrow',connection:{start:{id:'ambiguous'},end:{id:'target'}}}
 ]};
 const h=[];
 const observed=r=>{
  if(r.url().includes('/api/live')&&r.request().method()==='GET'&&r.ok()&&r.status()===200)void r.json().then(x=>h.push(x.working)).catch(()=>{});
 };
 page.on('response',observed);
 let observing=true;
 const sampler=(async()=>{while(observing){h.push((await meta(s)).working);await sleep(15)}})();
 const bad=await raw('scene_create',args({...s,revision:base.revision},ambiguous));
 observing=false;await sampler;page.off('response',observed);
 assert.ok(bad.isError,bad.content?.[0]?.text);
 const error=parse(bad),message=JSON.stringify(error);
 assert.match(message,/ambiguous-duplicate-id/);assert.match(message,/ambiguous/);
 // Require a reference locator (element index or the authored arrow id plus field).
 assert.match(message,/edge|connection|inputIndex|index|elements/i);
 assert.ok(h.every(x=>!x),'ambiguous validation must precede ANY operation/draft state');
 const current=await read(s);assert.equal(current.revision,base.revision);assert.deepEqual(current.scene.elements,base.scene.elements);assert.equal((await meta(s)).history.length,2);
 // Missing endpoint is a distinct invalid input: an unrelated duplicate can
 // be safely repaired, but an arrow cannot bind to an element never authored.
 const absent={title:'Missing arrow endpoint',elements:[
  {id:'safe-dupe',type:'rectangle',x:50,y:80,width:150,height:70},
  {id:'safe-dupe',type:'text',x:50,y:200,text:'This duplicate is otherwise safe to rename.'},
  {id:'real-target',type:'rectangle',x:600,y:80,width:150,height:70},
  {id:'missing-arrow',type:'arrow',connection:{start:{id:'not-authored'},end:{id:'real-target'}}}
 ]};
 await until(async()=> (await meta(s)).viewerReady,'viewer ready for missing-endpoint validation');
 await page.evaluate(()=>{
  const board=document.querySelector('.live-board');
  globalThis.__qaUnexpectedDraft=[];
  globalThis.__qaDraftObserver=new MutationObserver(()=>{const id=board.getAttribute('data-work-id'),seq=board.getAttribute('data-work-sequence');if(id)globalThis.__qaUnexpectedDraft.push([id,seq]);});
  globalThis.__qaDraftObserver.observe(board,{attributes:true,attributeFilter:['data-work-id','data-work-sequence']});
 });
 const missingStates=[];
 let pollMissing=true;
 const missingSampler=(async()=>{while(pollMissing){missingStates.push((await meta(s)).working);await sleep(15)}})();
 let missing;
 try{missing=await raw('scene_create',args({...s,revision:base.revision},absent));}
 finally{pollMissing=false;await missingSampler;}
 const domDrafts=await page.evaluate(()=>{globalThis.__qaDraftObserver.disconnect();return globalThis.__qaUnexpectedDraft;});
 assert.ok(missing.isError,missing.content?.[0]?.text);
 const missingError=parse(missing);
 assert.equal(missingError.code,'missing-element-reference');
 assert.equal(missingError.retryable,true);
 assert.ok(missingError.references?.some(ref=>ref.id==='not-authored'&&ref.ownerId==='missing-arrow'&&ref.inputIndex===3&&ref.path==='connection.start.id'));
 assert.match(JSON.stringify(missingError),/not-authored/);
 assert.match(JSON.stringify(missingError),/connection[.]start[.]id/);
 assert.match(JSON.stringify(missingError),/"inputIndex":3/);
 assert.deepEqual(domDrafts,[],'missing endpoint must not enter actual browser draft state');
 assert.ok(missingStates.every(x=>!x),'missing endpoint must not enter API working state');
 const afterMissing=await read(s);assert.equal(afterMissing.revision,base.revision);
 assert.deepEqual(afterMissing.scene.elements,base.scene.elements);assert.equal((await meta(s)).history.length,2);
 console.log('Unrelated safe duplicate + missing arrow endpoint: structured reference locator, zero visible/working draft, original committed revision unchanged');
 const corrected=structuredClone(ambiguous);corrected.elements[1].id='second';
 // Corrected request now specifies an unambiguous first endpoint and one additional valid reference.
 corrected.elements.push({id:'edge2',type:'arrow',connection:{start:{id:'second'},end:{id:'target'}}});
 const correctedArgs=args({...s,revision:base.revision},corrected); await until(async()=> (await meta(s)).viewerReady,'viewer still ready after validation failure');
 const cancelled=await hold(page,s,'scene_create',correctedArgs);
 try{await page.getByRole('button',{name:'停止绘制'}).click();await until(async()=> !(await meta(s)).working,'cancel did not clear working');}
 finally{await cancelled.done();}
 const cancelledResult=await cancelled.pending;assert.ok(cancelledResult.isError||parse(cancelledResult).status==='cancelled');
 assert.equal((await read(s)).revision,base.revision);assert.deepEqual((await read(s)).scene.elements,base.scene.elements);
 await until(async()=> (await meta(s)).viewerReady,'viewer ready after cancel'); const created=await call('scene_create',correctedArgs);
 const after=await read(s);
 assert.equal(after.revision,created.revision);
 assert.deepEqual(after.scene.elements.slice(0,base.scene.elements.length),base.scene.elements,'old canvas must be unmodified');
 const appended=after.scene.elements.slice(base.scene.elements.length);
 const expectedRefs=[['edge','ambiguous'],['edge2','second']];
 for(const [id,start] of expectedRefs){
  const edge=appended.find(e=>e.id.endsWith('-'+id));
  const source=appended.find(e=>e.id.endsWith('-'+start));
  const target=appended.find(e=>e.id.endsWith('-target'));
  assert.equal(edge.startBinding.elementId,source.id);assert.equal(edge.endBinding.elementId,target.id);
 }
 const retry=await call('scene_create',correctedArgs);assert.equal(retry.revision,created.revision);
 assert.deepEqual((await read(s)).scene.elements,after.scene.elements);
 assert.equal((await meta(s)).history.length,3);
 console.log('Ambiguous duplicate reference rejected before draft, same base corrected retry, cancellation preserved original canvas, valid endpoint bindings confirmed, no duplicate replay');
 await close(s);
}
try{
 const baseline=process.env.QA_ID_USE_BASELINE==='1'?JSON.parse(await readFile('output/qa-id-old146/reference.json','utf8')):await captureOld();
 if(client){await client.close();client=undefined;}
 if(process.env.QA_ID_BASELINE_ONLY!=='1')await runNew(baseline);
 assert.deepEqual(errors,[]);
 console.log('PASS: real stdio + browser duplicate-ID regression.');
}finally{await browser.close();if(client)await client.close();}
