// Actual browser editor / real SSE delivery from an isolated loopback fixture.
// No provider, existing profile, public host or user's storage is used.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4386').origin;
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Use a local preview only');
const received=[];
const server=createServer(async(req,res)=>{
 try {
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Access-Control-Allow-Origin':'*','X-Accel-Buffering':'no'});
  res.flushHeaders();const item={body,res,closed:false};
  req.on('aborted',()=>item.closed=true);res.on('close',()=>item.closed=true);
  received.push(item);console.log('POST',received.length,body.intentPrompt,body.mode);
 }catch(err){res.end();console.error('fixture error',err)}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const fixtureUrl='http://127.0.0.1:'+server.address().port+'/stream';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
let page;
try{
 const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
 await ctx.addInitScript(()=>{localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
  localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');});
 page=await ctx.newPage();page.setDefaultTimeout(25000);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin&&u.protocol!=='blob:'&&u.protocol!=='data:')return route.abort();
  if(req.method()!=='POST')return route.continue();
  if(u.pathname!=='/api/excalidraw/stream')return route.abort();
  return route.continue({url:fixtureUrl});
 });
 await page.goto(origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});
 await page.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});
 const input=page.locator('textarea:visible').last(),history=page.getByRole('button',{name:'Draft history',exact:true}),canvas=page.locator('.excalidraw canvas.interactive').first(),stop=page.getByRole('button',{name:/^(?:stop|cancel|cancel generation)$/i}).first();
 const wait=async(test,msg,timeout=15000)=>{const end=Date.now()+timeout;do{const val=await test();if(val)return val;await page.waitForTimeout(45);}while(Date.now()<end);throw Error(msg+' '+(await page.locator('body').innerText()).slice(-600));};
 const ready=async()=>{await input.waitFor({timeout:125000});await canvas.waitFor({timeout:125000});await wait(()=>input.isEnabled(),'composer ready',25000);};
 async function stored(){return page.evaluate(async()=>{
  const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const id=new URLSearchParams(location.search).get('project'),tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const [p,v]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();
  const visible=(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted);
  return {draft:p.draftId,title:p.draftTitle,ids:visible.map(e=>e.id).sort(),elements:visible,
    messages:(p.messages||[]).map(m=>[m.role,m.content,m.id,m.code?JSON.parse(m.code).outcome:null]),
    drafts:[...new Set(v.map(x=>x.snapshot.draftId).filter(Boolean))]};
 });}
 // Read the rendered SDK scene (not IndexedDB) in the dev editor to verify
 // provisional paint and rollback, not just repository state. Only fixture data.
 async function live(){return page.evaluate(()=>{
  let sdk;
  for(const node of document.querySelectorAll('.excalidraw, .editor-assistant, .excalidraw canvas.interactive')){
   const key=Object.keys(node).find(k=>k.startsWith('__reactFiber$'));let f=node[key];
   for(;f&&!sdk;f=f.return)for(let h=f.memoizedState;h&&!sdk;h=h.next){
    const v=h.memoizedState;
    if(v&&typeof v.getSceneElements==='function')sdk=v;
    if(v?.current&&typeof v.current.getSceneElements==='function')sdk=v.current;
   }
  }
  return sdk?.getSceneElements().filter(e=>!e.isDeleted).map(e=>e.id).sort()??null;
 });}
 const checkLive=async ids=>wait(async()=>JSON.stringify(await live())===JSON.stringify([...ids].sort()),'live ids '+ids,20000);
 const checkStored=async ids=>wait(async()=>{const s=await stored();return JSON.stringify(s.ids)===JSON.stringify([...ids].sort())&&s;},'stored ids '+ids);
 const send=async(item,events)=>{for(const e of events){if(!item.res.destroyed)item.res.write('data: '+JSON.stringify(e)+'\n\n');}};
 const end=item=>{if(!item.res.destroyed)item.res.end();};
 const rect=(id,x=0)=>({id,type:'rectangle',x,y:30,width:150,height:80,label:{text:id}});
 const rows=id=>[{type:'action',action:'create'},{type:'upsert',elements:[rect(id)]}];
 const dispatch=async(prompt,{double=false}={})=>{
  await ready();const old=received.length;await input.fill(prompt);
  if(double){const button=page.getByRole('button',{name:'Send message',exact:true});await button.evaluate(el=>{el.click();el.click()});}
  else await input.press('Enter');
  const item=await wait(()=>received[old],'fixture transport '+prompt,25000);
  assert.equal(received.length,old+1,'single request per submission');
  await send(item,[{type:'started',runId:item.body.runId},{type:'first-token'}]);
  return item;
 };
 const records=async(item,records)=>send(item,records.map(record=>({type:'record',record})));
 const partial=async(item,id)=>{await records(item,rows(id));await checkLive([id,id+'__label']);};
 const finish=async(item,title,extra=[])=>{await records(item,[...extra,{type:'finish',title}]);await send(item,[{type:'complete',title}]);};
 const restoreAfter=async(ids,prompt)=>{await ready();await checkStored(ids);await checkLive(ids);assert.equal(await input.inputValue(),prompt,'failed/cancelled prompt restored');};
 await ready();await checkLive([]);
 // First request fails before any drawing; same prompt is available to retry.
 const p0='Draw a sample workflow that will fail once.';let one=await dispatch(p0);await send(one,[{type:'error',message:'first fixture provider failure'}]);end(one);
 await page.getByText('first fixture provider failure',{exact:false}).first().waitFor();await restoreAfter([],p0);
 // Reuse the earlier user prompt via actual chat action, edit it, and stop after provisional paint.
 await input.fill('');await page.getByRole('button',{name:'Edit again',exact:true}).first().click();assert.equal(await input.inputValue(),p0);
 const p1=p0+' Retry and stop.';one=await dispatch(p1);await partial(one,'ghost-first');
 assert.deepEqual((await stored()).ids,[],'partial generation must not save');
 await stop.click();await restoreAfter([],p1);
 await finish(one,'Late first attempt',[{type:'upsert',elements:[rect('late-first')]}]);end(one);
 await page.waitForTimeout(250);await checkLive([]);await checkStored([]);
 // Refresh during a first drawing also restores the submitted text with no scene.
 const firstReload='Draw a new first diagram interrupted by reload.';
 one=await dispatch(firstReload);await partial(one,'first-reload-ghost');const firstReloadCount=received.length;
 await page.reload({waitUntil:'domcontentloaded'});await ready();await checkLive([]);await checkStored([]);
 await page.getByText('The previous request was interrupted before completion.',{exact:false}).first().waitFor();
 assert.equal(await input.inputValue(),firstReload);assert.equal(received.length,firstReloadCount);
 await finish(one,'Late first refresh',[{type:'upsert',elements:[rect('late-first-reload')]}]);end(one);await checkLive([]);
 // Rapid send is one flow, successful scene saved atomically. Trailing records cannot alter it.
 one=await dispatch(firstReload,{double:true});const countAtA=received.length;
 // A hosted pre-paint reconnect is not a format repair: the next attempt still
 // streams normally and the user's submit and completed draft stay singular.
 await send(one,[{type:'note-delta',text:'Partial note that must not survive'},
   {type:'generation-reset',reason:'transport',attempt:1}]);
 await checkLive([]);await checkStored([]);await partial(one,'A');
 await finish(one,'Diagram A');await send(one,[{type:'record',record:{type:'upsert',elements:[rect('trailing-A')]}},{type:'complete',title:'Unexpected second completion'}]);end(one);
 const a=await checkStored(['A','A__label']);await ready();await checkLive(a.ids);assert.equal(received.length,countAtA);
 await page.reload({waitUntil:'domcontentloaded'});await ready();await checkLive(a.ids);
 assert.deepEqual((await stored()).messages,a.messages,'success reload must not turn a committed request into an interruption');
 assert.equal(await input.inputValue(),'');assert.equal(received.length,countAtA);

 // Abrupt page reload is different from Stop: no partial save or auto retry.
 const reloadPrompt='Draw another new diagram that will be interrupted by a refresh.';
 one=await dispatch(reloadPrompt);await partial(one,'reload-ghost');const requestsAtReload=received.length;
 await page.reload({waitUntil:'domcontentloaded'});await ready();await checkLive(a.ids);await checkStored(a.ids);
 await page.waitForTimeout(450);assert.equal(received.length,requestsAtReload,'reload must not send a second provider request');
 const interrupted=await stored(),retryable=interrupted.messages.some(m=>m[0]==='user'&&m[1]===reloadPrompt)||await input.inputValue()===reloadPrompt;
 assert.ok(retryable,'submitted request must remain available after abrupt refresh');
 await page.getByText('The previous request was interrupted before completion.',{exact:false}).first().waitFor();
 assert.equal(await input.inputValue(),reloadPrompt);
 await wait(async()=>{const current=(await stored()).messages;const i=current.findLastIndex(m=>m[0]==='user'&&m[1]===reloadPrompt);
  return i>=0&&current[i+1]?.[0]==='assistant'&&current[i+1]?.[1].includes('previous request was interrupted');},'interrupted request and explanatory reply persisted');

 console.log('abrupt refresh:',JSON.stringify({retryable,hadUserMessage:interrupted.messages.some(m=>m[1]===reloadPrompt),composer:await input.inputValue()}));
 await finish(one,'Late refresh response',[{type:'upsert',elements:[rect('late-refresh')]}]);end(one);await checkLive(a.ids);
 // Existing diagram: failure after half a real stream must repaint original A.
 const p2='Draw another new diagram B, and fail the first attempt.';one=await dispatch(p2);await partial(one,'ghost-B');
 assert.deepEqual((await stored()).ids,a.ids);assert.equal(await history.isEnabled(),false,'drawing history cannot switch during active generation');
 await send(one,[{type:'error',message:'half-stream fixture provider failure'}]);end(one);
 await page.getByText('half-stream fixture provider failure',{exact:false}).first().waitFor();await restoreAfter(a.ids,p2);
 assert.equal((await stored()).draft,a.draft);
 // Truncated transport (no completion) also rolls back provisional paint.
 const p3='Draw another new diagram B, but truncate transport.';one=await dispatch(p3);await partial(one,'truncated-B');end(one);await restoreAfter(a.ids,p3);assert.equal((await stored()).draft,a.draft);
 // Cancellation before first record and after partial on a nonempty drawing.
 const p4='Draw another new diagram B, stop before paint.';one=await dispatch(p4);await stop.click();await restoreAfter(a.ids,p4);
 await finish(one,'Late cancelled B',[{type:'upsert',elements:[rect('late-B')]}]);end(one);
 const p5='Draw another new diagram B, then stop after paint.';one=await dispatch(p5);await partial(one,'cancelled-B');await stop.click();await restoreAfter(a.ids,p5);
 await finish(one,'Late cancelled preview',[{type:'upsert',elements:[rect('late-preview')]}]);end(one);
 // Immediately retry, while an aborted provider may have tried to flush old output.
 const good=await dispatch('Draw another new diagram B now.');await partial(good,'B');await finish(good,'Diagram B');end(good);
 const b=await checkStored(['B','B__label']);await ready();await checkLive(b.ids);assert.notEqual(b.draft,a.draft);assert.equal(b.drafts.length,2);
 // History round-trip after several failed/late attempts.
 const nav=page.getByRole('navigation',{name:'Saved drafts'}),activate=async name=>{await history.click();await nav.getByRole('button',{name:new RegExp('Diagram '+name)}).click();await page.getByRole('button',{name:'Switch to this draft'}).click();
  await wait(async()=>(await stored()).title==='Diagram '+name,'switch '+name);await ready();await page.waitForTimeout(350);};
 await activate('A');await checkLive(a.ids);assert.equal((await stored()).draft,a.draft);
 await activate('B');await checkLive(b.ids);
 // Frozen table and process examples through the same streaming browser path.
 for(const file of ['courses','pipeline']){
  const fixture=JSON.parse(readFileSync('scripts/benchmark/holdout/'+file+'.records.json','utf8'));
  const item=await dispatch('Draw another new diagram '+file+' ('+fixture.at(-1).title+').');
  // Exact icon IDs are optional; keep all authored native nodes, labels and links.
  const available=new Set(item.body.availableLibraryItems.map(e=>e.libraryItemId));
  const safe=fixture.map(r=>r.type==='upsert'?{...r,elements:r.elements.filter(e=>e.type!=='library'||available.has(e.libraryItemId))}:r).filter(r=>r.type!=='upsert'||r.elements.length);
  await records(item,safe);await send(item,[{type:'complete',title:fixture.at(-1).title}]);end(item);
  const done=await wait(async()=>{const s=await stored();return s.title===fixture.at(-1).title&&s;},'frozen '+file,25000);await ready();assert.ok(done.elements.length>=25);
  assert.ok(done.elements.some(e=>e.type==='arrow'));assert.ok(done.elements.some(e=>e.type==='text'));
  const ids=new Set(done.ids);for(const e of done.elements.filter(e=>e.type==='arrow')){if(e.startBinding)assert.ok(ids.has(e.startBinding.elementId));if(e.endBinding)assert.ok(ids.has(e.endBinding.elementId));}
  await checkLive(done.ids);console.log('frozen fixture',file,'visible native elements',done.ids.length,'arrows',done.elements.filter(e=>e.type==='arrow').length);
 }
 console.log(JSON.stringify({checks:'passed',requests:received.length,drafts:(await stored()).drafts.length}));
}finally{await browser.close();for(const r of received)if(!r.res.destroyed)r.res.destroy();server.closeAllConnections();await new Promise(r=>server.close(r));}
