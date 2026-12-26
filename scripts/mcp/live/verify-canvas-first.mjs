
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

const entry=process.env.QA_CANDIDATE_ENTRY || 'output/mcp/package/scripts/mcp/server.mjs';
const commandArgs=entry.endsWith('.ts')?['--import','tsx',resolve(entry)]:[resolve(entry)];
const env={...process.env,MCP_OPEN_BROWSER:'0'};
delete env.MCP_BENCHMARK_MODE;
const client=new Client({name:'canvas-first-e2e',version:'1'});
await client.connect(new StdioClientTransport({command:process.execPath,args:commandArgs,stderr:'pipe',env}));
const browser=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL || (process.platform==='win32'?'msedge':undefined)});
const context=await browser.newContext({viewport:{width:1440,height:810},acceptDownloads:true,reducedMotion:'reduce'});
const page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const readJSON=async path=>JSON.parse(await readFile(path,'utf8'));
const graph=await readJSON(new URL('./fixtures/historical-picker.json',import.meta.url));
const artwork=await readJSON(new URL('./fixtures/historical-optimizer.json',import.meta.url));
const baseline=await readJSON(resolve('output/qa-baseline145/reference.json'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,description,timeout=12000){
 const max=Date.now()+timeout;
 while(Date.now()<max){const result=await f();if(result)return result;await sleep(100);}
 assert.fail('Timed out: '+description);
}
const raw=(name,args)=>client.callTool({name,arguments:args},undefined,{timeout:120000});
function parse(result){
 if(result.structuredContent)return result.structuredContent;
 try{return JSON.parse(result.content?.[0]?.text||'{}')}catch{return {message:result.content?.[0]?.text};}
}
async function call(name,args){
 const result=await raw(name,args);
 assert.ok(!result.isError,result.content?.[0]?.text);return parse(result);
}
async function rejected(name,args,code){
 const result=await raw(name,args);
 assert.ok(result.isError,'Expected rejection: '+name);
 if(code)assert.match(JSON.stringify(result),new RegExp(code,'i'));
 return parse(result);
}
async function meta(session){
 const u=new URL(session.url);
 const response=await fetch(u.origin+'/api/live',{headers:{authorization:'Bearer '+u.hash.slice(1)}});
 assert.equal(response.status,200);
 return response.json();
}
const createArgs=(s,spec)=>({...spec,sessionId:s.sessionId,baseRevision:s.revision});
const read=(session)=>call('canvas_read',{sessionId:session.sessionId,includeScene:true});
async function ready(p,s){
 await p.goto(s.url);
 await p.locator('.live-board canvas.excalidraw__canvas.static').waitFor({timeout:30000});
 await until(async()=> (await meta(s)).viewerReady===true,'real browser editor ready',20000);
}
function signatures(scene){
 const elements=scene.elements;
 const ids=new Map(elements.map((e,i)=>[e.id,i]));
 const groups=new Map();
 const ref=id=>id==null?null:ids.get(id)??String(id).replace(/^mcp-[0-9a-f]+-/,'');
 const rounded=n=>typeof n==='number'?Math.round(n*10000)/10000:n;
 const object=e=>{
  if(e===null||typeof e!=='object')return rounded(e);
  if(Array.isArray(e))return e.map(object);
  return Object.fromEntries(Object.entries(e).map(([k,v])=>[k,object(v)]));
 };
 return elements.map(e=>{
  const fields=['type','x','y','width','height','angle','points','text','originalText','fontSize','fontFamily','textAlign','verticalAlign','strokeColor','backgroundColor','strokeStyle','strokeWidth','fillStyle','opacity','roughness','roundness','startArrowhead','endArrowhead','locked','isDeleted'];
  const sig=Object.fromEntries(fields.filter(k=>e[k]!==undefined).map(k=>[k,object(e[k])]));
  sig.containerId=ref(e.containerId);sig.frameId=ref(e.frameId);
  sig.startBinding=e.startBinding?{...object(e.startBinding),elementId:ref(e.startBinding.elementId)}:null;
  sig.endBinding=e.endBinding?{...object(e.endBinding),elementId:ref(e.endBinding.elementId)}:null;
  sig.boundElements=(e.boundElements??[]).map(x=>({...x,id:ref(x.id)}));
  sig.groupIds=(e.groupIds??[]).map(g=>{if(!groups.has(g))groups.set(g,groups.size);return groups.get(g);});
  return sig;
 });
}
function parity(actual,expected,description){
 const a=signatures(actual),b=signatures(expected),delta=[],bad=[];
 const walk=(x,y,path)=>{
  if(typeof x==='number'&&typeof y==='number'){
   if(x!==y)delta.push([path,Math.abs(x-y),x,y]);
  }else if(x&&y&&typeof x==='object'&&typeof y==='object'){
   const keys=new Set([...Object.keys(x),...Object.keys(y)]);
   for(const k of keys)walk(x[k],y[k],path+'.'+k);
  }else if(x!==y)bad.push([path,x,y]);
 };
 walk(a,b,'scene');
 delta.sort((x,y)=>y[1]-x[1]);
 if(bad.length||delta.length)console.log(description,'non-numeric differences',bad.length,bad.slice(0,3),'max numeric differences',delta.slice(0,5));
 assert.equal(bad.length,0,description+' text/type/style/relationships must be identical');
  // Existing renderer rough-sketch icon bounds vary by run (even repeated 1.4.5).
 // Preserve a tight half-pixel bound for every other field and geometry;
 // a two-pixel budget applies ONLY to decorative art coordinates/dimensions.
 const drift=delta.filter(([path,d])=>{
  const m=/^scene[.]([0-9]+)[.](x|y|width|height|points)(?:[.]|$)/.exec(path);
  const icon=m&&/^mcp-[0-9a-f]+-art-n[0-9]+-/.test(expected.elements[Number(m[1])]?.id??'');
  return d>(icon?2:.5);
 });
 assert.equal(drift.length,0,description+' geometry drift beyond tolerance: '+JSON.stringify(drift.slice(0,5)));
}
const canvas=page.locator('.live-board canvas.excalidraw__canvas.static');
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
// Hold the first observed ACK while the test proves the browser is already
// displaying native draft data but the underlying committed scene/history is still untouched.
async function startWithHeldAck(p,session,name,args){
 let release,seen,observed,gate;
 const first=new Promise(r=>seen=r);
 const route=async route=>{
  const body=route.request().postDataJSON();
  if(body?.observed?.sequence>0){
   if(!gate){observed=body.observed;gate=new Promise(r=>{release=r;seen();});}
   await gate;
  }
  try{await route.continue();}catch{/* navigation may cancel this request */}
 };
 await p.route('**/api/ready',route);
 const pending=raw(name,args);
 // Do not await the tool promise before the first observation.
 try{
  await Promise.race([first,pending.then(r=>{throw Error('Tool returned before a real observed draft: '+JSON.stringify(parse(r)).slice(0,500));}),new Promise((_,reject)=>setTimeout(()=>reject(Error('No draft observed within 45 seconds')),45000).unref())]);
 }catch(error){if(release)release();await p.unroute('**/api/ready',route);throw error;}
 return {pending,observed,done:async()=>{release?.();await p.unroute('**/api/ready',route)}};
}
async function checkFirst(sceneName,session,tool,spec,before){
 const flight=await startWithHeldAck(page,session,tool,createArgs(session,spec));
 try{
  const early=await meta(session);
  assert.equal(early.snapshot.revision,session.revision);
  assert.equal(early.snapshot.scene.elements.length,0);
  assert.equal(early.history.length,1);
  assert.equal(early.working.id,flight.observed.id);
  assert.equal(early.working.sequence,flight.observed.sequence);
  assert.ok(early.working.scene.elements.length>0);
  assert.ok(early.working.scene.elements.length<baseline.scenes[sceneName].elements.length,'first batch must be a genuine partial scene');
  const board=page.locator('.live-board');
  assert.equal(await board.getAttribute('data-work-id'),flight.observed.id);
  assert.equal(Number(await board.getAttribute('data-work-sequence')),flight.observed.sequence);
  assert.notEqual(digest(await canvas.screenshot()),before,'canvas pixels must change while committed revision remains empty');
 }finally{await flight.done();}
 const response=await flight.pending;
 assert.ok(!response.isError,response.content[0]?.text);
 assert.ok(!response.content?.some(item=>item.type==='image'),'normal drawing tool must not return an image');
 const result=parse(response);
 const data=await read(session);
 assert.equal(data.revision,result.revision);
 assert.equal(new Set(data.scene.elements.map(e=>e.id)).size,data.scene.elements.length);
 parity(data.scene,baseline.scenes[sceneName],sceneName+' final layout and native bindings vs v1.4.5');
 const state=await meta(session);
 assert.equal(state.history.length,2);
 assert.ok(!state.working);
 // Retrying the identical original operation may not append the whole picture again.
 const retry=await call(tool,createArgs(session,spec));
 assert.equal(retry.revision,result.revision);
 const reread=await read(session);
 assert.deepEqual(reread.scene.elements,data.scene.elements);
 console.log(sceneName,'native elements:',data.scene.elements.length,'draft observed before final, layout/semantic parity (subpixel tolerance, decorative art up to 2px), retry retained single revision');
 return data;
}
try{
 const version=client.getServerVersion();
 assert.notEqual(version.version,'1.4.5');
 const list=await client.listTools();const names=list.tools.map(t=>t.name);
 for(const name of ['canvas_start','canvas_read','canvas_edit','scene_create','diagram_create','diagram_export'])assert.ok(names.includes(name),name);
 await rejected('scene_create',artwork);
 await rejected('diagram_create',graph);
 console.log('Public tools:',names.join(', '),'; standalone creation rejected');
 const a=await call('canvas_start',{title:'Historical picker'});
 let state=await meta(a);
 assert.equal(state.viewerReady,false);assert.equal(state.snapshot.scene.elements.length,0);
 // Unauthenticated link preview fetching HTML, or a read of existing session metadata, never grants readiness.
 const preview=await fetch(a.url);assert.equal(preview.status,200);
 const badReady=await fetch(new URL('/api/ready',a.url),{method:'POST',headers:{'content-type':'application/json',origin:'https://unrelated.example'},body:'{}'});assert.equal(badReady.status,403);

 assert.equal((await meta(a)).history.length,1);
 // A hidden page
 // is emulated by overriding document visibility (browser background tab semantics vary in headless mode).
 const hiddenContext=await browser.newContext();
 const hidden=await hiddenContext.newPage();
 await hidden.addInitScript(()=>{
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
 });
 await hidden.goto(a.url);await hidden.locator('.live-board').waitFor({timeout:30000});
 await sleep(1200);
 assert.equal((await meta(a)).viewerReady,false);
 const hiddenSession=await call('canvas_start',{title:'Background graph'});
 await hidden.goto(hiddenSession.url);
 await hidden.locator('.live-board').waitFor();
 assert.equal((await meta(hiddenSession)).viewerReady,false);
 await call('diagram_create',createArgs(hiddenSession,graph));
 parity((await read(hiddenSession)).scene,baseline.scenes.graph,'background graph');
 // Reverse a manually bound arrow without reversing its point order.
 {
 const target=new URL(hiddenSession.url);
 const manualScene=(await read(hiddenSession)).scene;
 manualScene.elements=[
   {id:'left',type:'rectangle',x:0,y:0,width:80,height:60},
   {id:'right',type:'rectangle',x:200,y:0,width:80,height:60},
   {id:'reverse',type:'arrow',x:80,y:30,width:120,height:0,points:[[0,0],[120,0]],
    startBinding:{elementId:'left'},endBinding:{elementId:'right'},startArrowhead:'arrow',endArrowhead:null}
 ];
 const saved=await fetch(target.origin+'/api/live',{method:'POST',headers:{origin:target.origin,
   authorization:'Bearer '+target.hash.slice(1),'content-type':'application/json'},
   body:JSON.stringify({baseRevision:(await meta(hiddenSession)).revision,clientId:crypto.randomUUID(),scene:manualScene})});
 assert.equal(saved.status,200);
 const revision=(await saved.json()).revision;
 const outline=await call('canvas_read',{sessionId:hiddenSession.sessionId,includeScene:false});
 assert.deepEqual(outline.nodes.find(n=>n.id==='right').connectsTo,['left']);
 assert.deepEqual((await call('diagram_trace',{revision,from:'right',to:'left'})).edges,['reverse']);
 assert.deepEqual((await call('diagram_trace',{revision,from:'left',upstream:true})).edges,['reverse']);
 assert.deepEqual((await call('diagram_trace',{revision,from:'left'})).edges,[]);
 }
 await call('canvas_close',{sessionId:hiddenSession.sessionId});
 await hiddenContext.close();
 await ready(page,a);
 const first=await checkFirst('graph',a,'diagram_create',graph,digest(await canvas.screenshot()));
 const b=await call('canvas_start',{title:'Historical optimization'});
 assert.equal((await meta(b)).snapshot.scene.elements.length,0);
 assert.equal((await meta(a)).snapshot.revision,first.revision);
 const artPage=page;await ready(artPage,b);
 const second=await checkFirst('artwork',b,'scene_create',artwork,digest(await canvas.screenshot()));
 const exportResult=await call('diagram_export',{revision:second.revision,format:'excalidraw'});
 assert.deepEqual(signatures(exportResult),signatures(second.scene));
 const firstAgain=await read(a);assert.deepEqual(firstAgain.scene.elements,first.scene.elements);
 // Browser save, then read the actual user change from the agent path.
 const nativeDownload=page.waitForEvent('download');
 await page.getByTitle('下载原生可编辑图稿').click();
 const download=await nativeDownload;
 assert.match(download.suggestedFilename(),/\.excalidraw$/);
 const downloaded=JSON.parse(await readFile(await download.path(),'utf8'));
 assert.deepEqual(signatures(downloaded),signatures(second.scene));
 // Draw an actual rectangle on the editable canvas. Existing scene stays untouched.
 await page.locator('label:has([data-testid=toolbar-rectangle])').click();
 const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/live')&&r.ok(),{timeout:7000});
 assert.ok(await page.getByTestId('toolbar-rectangle').isChecked());
 await page.mouse.move(365,570);await page.mouse.down();await page.mouse.move(500,635,{steps:8});await page.mouse.up();
 let browserSaved;try{browserSaved=(await (await saved).json()).snapshot;}catch(error){await page.screenshot({path:'output/qa-live-manual-failure.png'});console.log('Manual state',JSON.stringify(await meta(b)).slice(0,500));throw error;}
 const after=await read(b);
 assert.equal(browserSaved.revision,after.revision);
 assert.equal(after.scene.elements.length,second.scene.elements.length+1);
 assert.ok(after.scene.elements.some(e=>!e.id.startsWith('mcp-')&&e.type==='rectangle'));
 await rejected('scene_create',createArgs({...b,revision:second.revision},{...artwork,title:'Stale new artwork'}),'revision|conflict');
  const manual=after.scene.elements.find(e=>!e.id.startsWith('mcp-')&&e.type==='rectangle');
 await until(async()=> (await meta(b)).viewerReady===true,'viewer ready after hand edit');
 const edited=await call('canvas_edit',{sessionId:b.sessionId,baseRevision:after.revision,changes:[{id:manual.id,strokeColor:'#2f9e44'}]});
 const editedRead=await read(b);
 assert.equal(editedRead.revision,edited.revision);
 assert.equal(editedRead.scene.elements.find(e=>e.id===manual.id).strokeColor,'#2f9e44');
 assert.deepEqual(signatures({...editedRead.scene,elements:editedRead.scene.elements.filter(e=>e.id!==manual.id)}),signatures({...after.scene,elements:after.scene.elements.filter(e=>e.id!==manual.id)}));
 const png=await raw('diagram_export',{revision:edited.revision,format:'png'});
 assert.ok(!png.isError,png.content?.[0]?.text);
 assert.ok(png.content?.some(x=>x.type==='image'&&x.data.startsWith('iVBOR')));
 console.log('Actual browser editing, manual revision readback, Agent local edit, both native and PNG export, and two-session isolation passed');
 // A separate operation tests cancellation while a real partial draft is displayed.
 const c=await call('canvas_start',{title:'QA cancellation'});
 await ready(page,c);
 const cancelled=await startWithHeldAck(page,c,'scene_create',createArgs(c,artwork));
 try{
  await page.getByRole('button',{name:'停止绘制'}).click();
  await until(async()=>!(await meta(c)).working,'draft cancelled');
 }finally{await cancelled.done();}
 const cancelledResult=await cancelled.pending;
 assert.ok(cancelledResult.isError || parse(cancelledResult).status==='cancelled');
 state=await meta(c);assert.equal(state.history.length,1);assert.equal(state.snapshot.revision,c.revision);assert.equal(state.snapshot.scene.elements.length,0);
 const repeated=await startWithHeldAck(page,c,'scene_create',createArgs(c,artwork));
 try{
  const beforeReload=(await meta(c)).working;
  assert.ok(beforeReload?.scene.elements.length);
  await page.reload();
  await page.locator('.live-board').waitFor({timeout:15000});
 }finally{await repeated.done();}
 const recovered=await repeated.pending;
 assert.ok(!recovered.isError,recovered.content?.[0]?.text);
 const recoveredScene=await read(c);
 parity(recoveredScene.scene,baseline.scenes.artwork,'recovered artwork');
 assert.equal((await meta(c)).history.length,2);
 assert.equal(new Set(recoveredScene.scene.elements.map(e=>e.id)).size,recoveredScene.scene.elements.length);
 console.log('Cancellation held committed history unchanged; retry after cancellation and page reload recovered one final version');
  // Leave a fourth session mid-operation, withhold ACK, then close the tab.
 // Closing the tab must not cancel an ongoing drawing.
 const d=await call('canvas_start',{title:'QA lost viewer'});
 await ready(page,d);
 const disconnected=await startWithHeldAck(page,d,'scene_create',createArgs(d,artwork));
 await page.close();
 try{await disconnected.done()}catch{/* closed browser */}
 const background=await disconnected.pending;
 assert.ok(!background.isError,background.content?.[0]?.text);
 const unopened=await meta(d);
 assert.notEqual(unopened.snapshot.revision,d.revision);
 assert.equal(unopened.history.length,2);
 parity(unopened.snapshot.scene,baseline.scenes.artwork,'disconnected background artwork');
 assert.ok(!unopened.working);
 console.log('Tab closed during drawing: one complete, editable version');
 assert.deepEqual(errors,[]);
 console.log('PASS: live-first real stdio + browser, no model requests, no visible desktop window.');
}finally{await browser.close();await client.close();}
