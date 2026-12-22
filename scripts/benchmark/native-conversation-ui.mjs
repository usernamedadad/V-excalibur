// Workbench conversational reply and unchanged drawing transport regression.
// All model responses come from a private loopback HTTP fixture; no user profile, keys or fees.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
const localOrigin=value=>{const url=new URL(value);if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Use a local preview only');return url.origin;};
const origin=localOrigin(process.argv[2]||'http://127.0.0.1:4386');
const compare=process.argv.includes('--compare'),baseline=localOrigin(process.argv.find(a=>a.startsWith('--baseline='))?.split('=')[1]||'http://127.0.0.1:4384');
const received=[],server=createServer(async(req,res)=>{
 try{const chunks=[];for await(const c of req)chunks.push(c);const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Access-Control-Allow-Origin':'*','X-Accel-Buffering':'no'});res.flushHeaders();
  received.push({body,res});console.log('POST',received.length,body.mode,body.intentPrompt);
 }catch(e){res.end();console.error('fixture request',e)}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const fixtureUrl='http://127.0.0.1:'+server.address().port+'/stream';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
const contexts=[];
try{
 async function editor(target){
  const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});contexts.push(ctx);
  await ctx.addInitScript(()=>{localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
   localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');});
  const page=await ctx.newPage();page.setDefaultTimeout(25000);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==target&&u.protocol!=='blob:'&&u.protocol!=='data:')return route.abort();
   if(req.method()!=='POST')return route.continue();if(u.pathname!=='/api/excalidraw/stream')return route.abort();
   return route.continue({url:fixtureUrl});
  });
  await page.goto(target+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});
  await page.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});
  const input=page.locator('.editor-composer textarea'),history=page.getByRole('button',{name:'Draft history',exact:true}),canvas=page.locator('.excalidraw canvas.interactive').first(),controls=page.locator('.assistant-edit-control[data-state=applied],.assistant-edit-control[data-state=undone]'),stop=page.getByRole('button',{name:/^(?:stop|cancel|cancel generation)$/i}).first();
  const wait=async(test,msg,timeout=15000)=>{const end=Date.now()+timeout;do{const val=await test();if(val)return val;await page.waitForTimeout(40);}while(Date.now()<end);throw Error(msg+' '+(await page.locator('body').innerText()).slice(-700));};
  const ready=async()=>{await input.waitFor({timeout:125000});await canvas.waitFor({timeout:125000});await wait(()=>input.isEnabled(),'composer ready',25000);};
  async function stored(){return page.evaluate(async()=>{
   const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
   const id=new URLSearchParams(location.search).get('project'),tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
   const [p,v]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();
   const visible=(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted);
   return {draft:p.draftId??null,title:p.draftTitle??null,ids:visible.map(e=>e.id).sort(),elements:visible,
    messages:(p.messages||[]).map(m=>[m.role,m.content,m.id,m.nativeEdit?.state??null,m.pending??false]),
    drafts:[...new Set(v.map(x=>x.snapshot.draftId).filter(Boolean))],versionRows:v.map(x=>[x.id,x.versionNumber,x.source]).sort((a,b)=>a[1]-b[1])};
  });}
  async function live(){return page.evaluate(()=>{
   let sdk;for(const node of document.querySelectorAll('.excalidraw, .editor-assistant, .excalidraw canvas.interactive')){
    const key=Object.keys(node).find(k=>k.startsWith('__reactFiber$'));let f=node[key];
    for(;f&&!sdk;f=f.return)for(let h=f.memoizedState;h&&!sdk;h=h.next){const v=h.memoizedState;if(v&&typeof v.getSceneElements==='function')sdk=v;if(v?.current&&typeof v.current.getSceneElements==='function')sdk=v.current;}
   }
   return sdk?{ids:sdk.getSceneElements().filter(e=>!e.isDeleted).map(e=>e.id).sort(),selected:Object.entries(sdk.getAppState().selectedElementIds||{}).filter(([,v])=>v).map(([id])=>id).sort(),background:sdk.getAppState().viewBackgroundColor}:null;
  });}
  const check=async ids=>{const sorted=[...ids].sort();await wait(async()=>JSON.stringify((await live())?.ids)===JSON.stringify(sorted),'visible SDK scene '+ids,20000);return wait(async()=>{let s=await stored();return JSON.stringify(s.ids)===JSON.stringify(sorted)&&s;},'persisted scene '+ids,25000);};
  const dispatch=async prompt=>{await ready();const offset=received.length;await input.fill(prompt);
   const send=page.getByRole('button',{name:'Send message',exact:true});
   await wait(()=>send.isEnabled(),'send button enabled '+prompt,8000);await send.click();
   const item=await wait(()=>received[offset],'fixture request '+prompt,25000);assert.equal(received.length,offset+1);if(target===origin)assert.equal(item.body.replySupported,true,'client advertises terminal reply support');
   emit(item,[{type:'started',runId:item.body.runId},{type:'first-token'}]);return item;};
  const choose=async name=>{await history.click();const nav=page.getByRole('navigation',{name:'Saved drafts'});await nav.getByRole('button',{name:new RegExp('Diagram '+name)}).click();await page.getByRole('button',{name:'Switch to this draft'}).click();
   await wait(async()=>(await stored()).title==='Diagram '+name,'switch '+name);await ready();};
  await ready();
  return {ctx,page,input,history,canvas,controls,stop,wait,ready,stored,live,check,dispatch,choose};
 }
 function emit(item,events){for(const e of events)if(!item.res.destroyed)item.res.write('data: '+JSON.stringify(e)+'\n\n');}
 function records(item,rows){emit(item,rows.map(record=>({type:'record',record})));}
 function end(item){if(!item.res.destroyed)item.res.end();}
 function complete(item,title){records(item,[{type:'finish',title}]);emit(item,[{type:'complete',title}]);end(item);}
 const node=(id,index=0,width=130)=>({id,type:'rectangle',x:index*185,y:30,width,height:76,label:{text:id}});
 const ids=names=>names.flatMap(n=>[n,n+'__label']);
 async function stable(e,before,liveBefore){
  const now=await e.stored();assert.deepEqual(now.ids,before.ids);
  // Excalidraw may normalize its missing fractional index and version bookkeeping
  // after an Undo/Restore. Preserve array order, seed and every authored field.
  const ignoredFields=new Set(['index','version','versionNonce','updated']);
  const content=elements=>elements.map(element=>Object.fromEntries(Object.entries(element).filter(([key])=>!ignoredFields.has(key))));
  assert.deepEqual(content(now.elements),content(before.elements),'reply must not rewrite any authored geometry/style');
  assert.equal(now.draft,before.draft);assert.equal(now.title,before.title);assert.deepEqual(now.drafts,before.drafts);
  await e.wait(async()=>JSON.stringify(await e.live())===JSON.stringify(liveBefore),'reply leaves live canvas and selection untouched',1800);
 }
 async function chat(e,prompt,text,{late=false}={}){
  // Let a prior legitimate drawing/selection autosave settle before observing
  // physical history rows. A chat on a stable scene must not add a version.
  await e.page.waitForTimeout(850);
  const before=await e.stored(),scene=await e.live(),actionCount=await e.controls.count();
  const item=await e.dispatch(prompt);
  emit(item,[{type:'reply',text}]);
  if(late)records(item,[{type:'action',action:'replace'},{type:'upsert',elements:[node('late-ghost')]},{type:'finish',title:'Unexpected late drawing'}]);
  if(late)emit(item,[{type:'complete',title:'Unexpected late drawing'}]);end(item);
  await e.page.getByText(text,{exact:true}).first().waitFor();await e.ready();
  await e.wait(async()=>{const m=(await e.stored()).messages,i=m.findLastIndex(x=>x[0]==='user'&&x[1]===prompt);return i>=0&&m[i+1]?.[0]==='assistant'&&m[i+1]?.[1]===text;},'chat turn persisted');
  await stable(e,before,scene);assert.equal(await e.controls.count(),actionCount);
  assert.ok(!(await e.stored()).messages.at(-1)[3],'plain reply must not produce a canvas action');
  const after=await e.stored();
  console.log('reply',prompt,'mode',item.body.mode,'selection',item.body.selectedIds.length,'versionRows',before.versionRows.length+'→'+after.versionRows.length);
  assert.deepEqual(after.versionRows,before.versionRows,'stable chat must not create any version row (not just no new draft)');
  return item;
 }
 async function create(e,prompt,names,title,action='create'){
  const item=await e.dispatch(prompt);records(item,[{type:'action',action},{type:'upsert',elements:names.map((id,index)=>node(id,index))}]);complete(item,title);
  const result=await e.check(ids(names));await e.ready();assert.equal(result.title,title);return {item,result};
 }
 async function toggle(e,index,label,expected){
  const button=e.controls.nth(index).locator('.assistant-edit-action');await button.click();await e.check(expected);await e.wait(async()=>await button.getAttribute('aria-label')===label,'edit action '+label);await e.ready();
 }
 if(process.argv.includes('--versions-extra')){
  const e=await editor(origin);
  await create(e,'Draw a chart for legacy hydration validation.',['A0','A1','A2'],'Diagram A');
  // Deliberately simulate an older persisted fixture without SDK theme/index.
  // This edits only the test browser's isolated repository, never user data.
  await e.page.evaluate(async()=>{
   const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
   const id=new URLSearchParams(location.search).get('project'),tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects');
   const p=await new Promise((ok,no)=>{const q=store.get(id);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
   delete p.excalidrawData.appState.theme;const label=p.excalidrawData.elements.find(x=>x.id==='A1__label');if(label)label.index=null;
   store.put(p);await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=no;tx.onabort=no});db.close();
  });
  await e.page.reload({waitUntil:'domcontentloaded'});await e.ready();await e.check(ids(['A0','A1','A2']));
  await chat(e,'Can you explain this older diagram?','This diagram still has three steps.');
  // Genuine unsaved canvas movement immediately followed by a conversation:
  // a snapshot flush must save the movement rather than treating it as metadata.
  const before=await e.stored(),oldX=before.elements.find(x=>x.id==='A1').x,rect=await e.canvas.boundingBox();
  await e.canvas.click({position:{x:Math.floor(rect.width/2),y:Math.floor(rect.height/2)}});await e.page.keyboard.press('ArrowRight');
  const prompt='Explain my adjusted middle node.',item=await e.dispatch(prompt);emit(item,[{type:'reply',text:'The selected step has moved right.'}]);end(item);
  await e.page.getByText('The selected step has moved right.',{exact:true}).waitFor();await e.ready();
  const after=await e.wait(async()=>{const p=await e.stored();return p.messages.some(x=>x[1]==='The selected step has moved right.')&&p.elements.find(x=>x.id==='A1').x>oldX&&p;},'actual manual geometry committed');
  assert.equal(after.draft,before.draft);assert.equal(after.versionRows.length,before.versionRows.length+1,'only the genuine canvas movement records a version');
  console.log(JSON.stringify({checks:'legacy hydration and true manual change passed',manualX:[oldX,after.elements.find(x=>x.id==='A1').x],rows:[before.versionRows.length,after.versionRows.length]}));
 }else if(!compare){
  const e=await editor(origin);const blank=await e.check([]);
  // Brief greetings are conversations, not empty diagrams. Terminal reply has no complete.
  await chat(e,'你','我在。想聊什么，或者想画什么图？');
  // A one-use drawing preference is retained by ordinary conversation.
  await e.page.getByRole('button',{name:'Saved instructions',exact:true}).click();
  const picker=e.page.getByRole('dialog');
  await picker.getByRole('button',{name:'View or edit Grouped data flow',exact:true}).click();
  await picker.getByRole('button',{name:'Use once',exact:true}).click();
  const directive=e.page.locator('.instruction-selected');await directive.waitFor();
  await chat(e,'你好','你好！有什么我可以帮你的吗？');await directive.waitFor();
  const thanks=await chat(e,'谢谢','不客气！',{late:true});await directive.waitFor();
  assert.ok(thanks.body.conversation.some(m=>m.role==='user'&&m.content==='你好'),'prior conversation is sent with next prompt');
  await e.page.reload({waitUntil:'domcontentloaded'});await e.ready();const afterReply=await e.check([]);assert.equal(afterReply.draft,blank.draft);assert.deepEqual(afterReply.drafts,blank.drafts);
  // The instruction selection is intentionally session-local in the composer;
  // if refresh reset it, select it again before checking generation consumption.
  if(!await directive.count()){
   await e.page.getByRole('button',{name:'Saved instructions',exact:true}).click();
   await e.page.getByRole('dialog').getByRole('button',{name:'View or edit Grouped data flow',exact:true}).click();
   await e.page.getByRole('dialog').getByRole('button',{name:'Use once',exact:true}).click();
  }
  for(const phrase of ['你','你好','谢谢'])assert.ok((await e.stored()).messages.some(m=>m[1]===phrase));
  // Draw immediately after talking on a blank canvas.
  const a=await create(e,'Draw a flowchart for A.',['A0','A1','A2'],'Diagram A');assert.equal(a.item.body.mode,'generate');assert.equal(a.result.drafts.length,1);
  assert.ok(a.item.body.conversation.some(m=>m.content==='谢谢'));
  await e.wait(async()=>await directive.count()===0,'real drawing consumes the one-use instruction');
  await chat(e,'解释一下这张图的含义','这是一张由三个节点组成的示意流程图。');
  await chat(e,'可以增加什么？','你想加一个判断条件，还是增加一个独立节点？');
  // Real canvas selection, then an English question. Keep the selection and original scene.
  const box=await e.canvas.boundingBox();await e.canvas.click({position:{x:Math.floor(box.width/2),y:Math.floor(box.height/2)}});
  const question=await chat(e,'What is this selected node?','The middle node A1 is selected. It represents a step in the flow.');
  assert.ok(question.body.selectedIds.includes('A1'),'actual scoped input reaches the model');
  // Reuse the selected scope for a real edit. It must not accidentally create a new draft.
  const edit=await e.dispatch('Make the selected node wider.');assert.ok(edit.body.selectedIds.includes('A1'));
  records(edit,[{type:'action',action:'edit'},{type:'upsert',elements:[node('A1',1,185)]}]);complete(edit,'Diagram A');
  await e.wait(async()=> (await e.stored()).elements.find(x=>x.id==='A1')?.width===185,'edit saved');await e.ready();
  assert.equal((await e.stored()).draft,a.result.draft);assert.equal(await e.controls.count(),1);
  await toggle(e,0,'Restore',ids(['A0','A1','A2']));assert.equal((await e.stored()).elements.find(x=>x.id==='A1').width,130);
  await toggle(e,0,'Undo',ids(['A0','A1','A2']));assert.equal((await e.stored()).elements.find(x=>x.id==='A1').width,185);
  // A model-wide remove may only become a draft/revision-bound proposal.
  const confirm=e.page.getByRole('button',{name:/Confirm edit \(will (?:delete|hide|delete or hide) \d+ items?\)/i});
  const cancel=e.page.getByRole('button',{name:'Cancel',exact:true});
  const propose=async prompt=>{
   const before=await e.stored(),scene=await e.live(),item=await e.dispatch(prompt);
   records(item,[{type:'action',action:'edit'},{type:'remove',ids:['A0','A1','A2']}]);complete(item,'Diagram A');
   await e.wait(async()=>await confirm.count()>0,'proposal confirmation for '+prompt,25000);await e.ready();await stable(e,before,scene);return before;
  };
  await e.canvas.click({position:{x:15,y:150}});
  let before=await propose('谢谢，请问目前有几个节点？');
  await cancel.last().click();await e.ready();await e.check(before.ids);assert.equal(await e.controls.count(),1);
  console.log('accidental remove-all offered confirmation and cancel preserved scene');
  // Manual mutation after a proposal must make the confirmation obsolete.
  await e.canvas.click({position:{x:15,y:150}});before=await propose('Describe the current diagram.');
  const oldPos=before.elements.find(x=>x.id==='A1').x,rect=await e.canvas.boundingBox();
  await e.canvas.click({position:{x:Math.floor(rect.width/2),y:Math.floor(rect.height/2)}});await e.page.keyboard.press('ArrowRight');
  const moved=await e.wait(async()=>{const s=await e.stored();return s.elements.find(x=>x.id==='A1').x!==oldPos&&s;},'manual movement saved before stale confirmation');
  if(await confirm.count()&&await confirm.last().isEnabled())await confirm.last().click();
  await e.page.getByText('This proposal has expired. The drawing was not changed. Please send the request again.',{exact:false}).first().waitFor();
  await e.check(moved.ids);assert.equal((await e.stored()).elements.find(x=>x.id==='A1').x,moved.elements.find(x=>x.id==='A1').x);
  assert.equal(await e.controls.count(),1);
  // Actual confirmation commits exactly that proposal, same draft and Undo/Restore.
  await e.canvas.click({position:{x:15,y:150}});before=await propose('Could you empty this entire chart?');
  await confirm.last().click();await e.check([]);await e.ready();assert.equal((await e.stored()).draft,before.draft);assert.equal(await e.controls.count(),2);
  await toggle(e,1,'Restore',before.ids);assert.equal((await e.stored()).elements.find(x=>x.id==='A1').x,moved.elements.find(x=>x.id==='A1').x);
  await toggle(e,1,'Undo',[]);await toggle(e,1,'Restore',before.ids);
  console.log('stale confirmation blocked; confirmed destructive edit is undoable');
  // Model reply cancelled/truncated before its terminal must not become a successful canvas commit.
  const stableBefore=await e.stored(),p0='Explain the chart in more detail.';let pending=await e.dispatch(p0);
  emit(pending,[{type:'note-delta',text:'A partial conversational thought'}]);await e.stop.click();await e.ready();assert.equal(await e.input.inputValue(),p0);
  emit(pending,[{type:'reply',text:'Late cancelled reply'}]);end(pending);
  const p1='What is a flowchart?';pending=await e.dispatch(p1);emit(pending,[{type:'note-delta',text:'Truncated response'}]);end(pending);await e.ready();
  assert.equal(await e.input.inputValue(),p1);await e.check(stableBefore.ids);assert.equal((await e.stored()).draft,stableBefore.draft);
  // Plain chat survives refresh and remains in its own history. Explicit new drawing gets a new draft.
  await chat(e,'继续聊一下','可以，等你需要时再绘图。');
  await e.page.reload({waitUntil:'domcontentloaded'});await e.ready();await e.check(stableBefore.ids);assert.equal(await e.controls.count(),2);
  const b=await create(e,'Draw another new diagram B.',['B0'],'Diagram B');assert.notEqual(b.result.draft,a.result.draft);assert.equal(b.result.drafts.length,2);assert.equal(await e.controls.count(),0);
  await chat(e,'Thanks again','You’re welcome.');
  // Last-node delete is explicitly requested, so it remains allowed and reversible.
  const countBefore=received.length;await e.input.fill('删除 B0 节点');await e.input.press('Enter');await e.check([]);await e.ready();assert.equal(received.length,countBefore);assert.equal(await e.controls.count(),1);
  await toggle(e,0,'Restore',ids(['B0']));await toggle(e,0,'Undo',[]);assert.equal((await e.stored()).draft,b.result.draft);
  await e.choose('A');await e.check(stableBefore.ids);assert.ok((await e.stored()).messages.some(m=>m[1]==='继续聊一下'));assert.ok(!(await e.stored()).messages.some(m=>m[1]==='Thanks again'));
  await e.choose('B');await e.check([]);assert.ok((await e.stored()).messages.some(m=>m[1]==='Thanks again'));await toggle(e,0,'Restore',ids(['B0']));
  console.log(JSON.stringify({checks:'passed',requests:received.length,independentDrafts:(await e.stored()).drafts.length}));
 }else{
  const runs=[];
  for(const filename of ['courses','pipeline']){
   const fixture=JSON.parse(readFileSync('scripts/benchmark/holdout/'+filename+'.records.json','utf8'));
   let expected;
   for(const target of [baseline,origin]){
    const e=await editor(target),startCalls=received.length;
    const item=await e.dispatch('Draw a '+fixture.at(-1).title+'.');
    // Pick identical authored native objects and links. Library-only logos are
    // omitted in both arms to eliminate differing catalogue availability.
    const safe=fixture.map(r=>r.type==='upsert'?{...r,elements:r.elements.filter(x=>x.type!=='library')}:r).filter(r=>r.type!=='upsert'||r.elements.length);
    const prefix=safe.slice(0,Math.min(12,safe.length));const started=performance.now();records(item,prefix);
    await e.wait(async()=>(await e.live())?.ids.length>0,'visible first batch',30000);const firstVisibleMs=Math.round(performance.now()-started);
    records(item,safe.slice(prefix.length));emit(item,[{type:'complete',title:fixture.at(-1).title}]);end(item);
    const done=await e.wait(async()=>{const s=await e.stored();return s.title===fixture.at(-1).title&&s;},'frozen '+filename,30000);await e.ready();
    assert.equal(received.length,startCalls+1);const elements=done.elements;
    const canonical=elements.map(x=>({id:x.id,type:x.type,x:x.x,y:x.y,width:x.width,height:x.height,text:x.text,
      start:x.startBinding?.elementId,end:x.endBinding?.elementId,points:x.points,containerId:x.containerId})).sort((a,b)=>a.id.localeCompare(b.id));
    if(expected)assert.deepEqual(canonical,expected,'same frozen records must render the same authored geometry');
    else expected=canonical;
    const stats={file:filename,target,firstVisibleMs,nativeElements:elements.length,arrows:elements.filter(x=>x.type==='arrow').length,requests:received.length-startCalls};runs.push(stats);console.log('compare',JSON.stringify(stats));
    await e.ctx.close();
   }
  }
  console.log(JSON.stringify({checks:'frozen compare passed',runs}));
 }
}finally{await browser.close();for(const item of received)if(!item.res.destroyed)item.res.destroy();server.closeAllConnections();await new Promise(r=>server.close(r));}
