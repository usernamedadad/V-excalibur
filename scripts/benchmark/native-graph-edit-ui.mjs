import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4387').origin;
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Use local preview only');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
try{
 const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
 await ctx.addInitScript(()=>{localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
 localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');});
 const page=await ctx.newPage();page.setDefaultTimeout(25000);
 let scenario='create';const requests=[];
 const user={id:'user',type:'rectangle',x:10,y:140,width:150,height:100,label:{text:'Request'}},gate={id:'gate',type:'diamond',x:290,y:140,width:200,height:100,label:{text:'Gateway'}},backend={id:'backend',type:'rectangle',x:620,y:140,width:150,height:100,label:{text:'Request'}};
 const arc=(id,start,end)=>({id,type:'arrow',connection:{start:{id:start},end:{id:end}},endArrowhead:'arrow',strokeColor:'#3b5c8a',label:{text:id,fontSize:14}});
 const nodes=[user,gate,backend,{id:'audit',type:'ellipse',x:325,y:20,width:130,height:70,label:{text:'Audit'}},{id:'data',type:'rectangle',x:315,y:300,width:150,height:80,label:{text:'Storage'}},arc('input','user','gate'),arc('dispatch','gate','backend'),arc('record','gate','data')];
 const wait=async(test,msg,timeout=18000)=>{const end=Date.now()+timeout;do{const val=await test();if(val)return val;await page.waitForTimeout(50);}while(Date.now()<end);throw Error(msg+' '+(await page.locator('body').innerText()).slice(-1200));};
 await ctx.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());if(u.origin!==origin&&!['blob:','data:'].includes(u.protocol))return route.abort();
 if(req.method()!=='POST')return route.continue();if(u.pathname!=='/api/excalidraw/stream')return route.abort();
 const b=req.postDataJSON();requests.push({prompt:b.intentPrompt,mode:b.mode,selected:b.selectedIds});console.log('POST',scenario,b.selectedIds);
 const get=id=>b.elements.find(e=>e.id===id);
 let elements=[];
 if(scenario==='create')elements=nodes;
 if(scenario==='scope-add')elements=[{id:'validation',type:'ellipse',x:315,y:430,width:150,height:70,label:{text:'Validation'}},arc('validate','gate','validation')];
 if(scenario==='scope-connect')elements=[arc('logs','gate','audit')];
 if(scenario==='scope-move'){const e=get('gate');elements=[{...gate,x:e.x+25,y:e.y+20}];}
 if(scenario==='rename')elements=[{...gate,x:get('gate').x,y:get('gate').y,label:{text:'API gateway'}}];
 if(scenario==='multi')elements=[{...gate,x:get('gate').x+20,y:get('gate').y,label:{text:'API gateway'}},{id:'audit',type:'ellipse',x:get('audit').x+20,y:get('audit').y,width:130,height:70,label:{text:'Audit'}}];
 if(scenario==='global')elements=[{...backend,x:get('backend').x+20,y:get('backend').y,label:{text:'Service'}}];
 const rows=[{type:'started',runId:b.runId},{type:'record',record:{type:'action',action:scenario==='create'?'create':'edit'}},{type:'record',record:{type:'upsert',elements}},{type:'record',record:{type:'finish',title:'Gateway workflow'}},{type:'complete'}];
 await route.fulfill({contentType:'text/event-stream',body:rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')});
 });
 await page.goto(origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});
 await page.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});
 const input=page.locator('textarea:visible').last(),controls=page.locator('.assistant-edit-control'),cv=page.locator('.excalidraw canvas.interactive').first();
 const ready=async()=>{await cv.waitFor({timeout:125000});await input.waitFor({timeout:125000});await wait(()=>input.isEnabled(),'composer ready',25000);};
 const submit=async prompt=>{await input.fill(prompt);await input.press('Enter');};
 async function stored(){return page.evaluate(async()=>{
 const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
 const id=new URLSearchParams(location.search).get('project'),tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
 const [p,v]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();
 return {draft:p.draftId,scene:(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted),messages:p.messages||[],drafts:[...new Set(v.map(x=>x.snapshot.draftId).filter(Boolean))]};
 });}
 const txt=e=>String(e.originalText||e.text||'').replace(/\s+/g,' ').trim();
 const find=(s,id)=>s.scene.find(x=>x.id===id),bound=(s,id)=>find(s,id)?.boundElements?.map(e=>e.id)||[];
 const complete=async prompt=>wait(async()=>{const s=await stored(),i=s.messages.findLastIndex(m=>m.role==='user'&&m.content===prompt);return i>=0&&s.messages[i+1]?.role==='assistant'&&!s.messages[i+1]?.pending?s:undefined;},'turn '+prompt);
 const perform=async(prompt,action)=>{scenario=action;await submit(prompt);const s=await complete(prompt);await ready();console.log('result',action,s.messages.at(-1)?.content,'nativeEdit',!!s.messages.at(-1)?.nativeEdit);return s;};
 const blank=async()=>{await cv.click({position:{x:12,y:145}});};
 const center=async(dx=0,dy=0)=>{const rect=await cv.boundingBox();await cv.click({position:{x:Math.floor(rect.width/2)+dx,y:Math.floor(rect.height/2)+dy}});};
 const verifyBindings=s=>{const ids=new Set(s.scene.map(e=>e.id));for(const e of s.scene){for(const ref of [e.containerId,e.frameId,e.startBinding?.elementId,e.endBinding?.elementId,...(e.boundElements||[]).map(x=>x.id)])if(ref)assert.ok(ids.has(ref),'dangling '+e.id+' '+ref);for(const ref of [e.startBinding?.elementId,e.endBinding?.elementId])if(ref)assert.ok(bound(s,ref).includes(e.id),'missing reverse '+e.id+' '+ref);}};
 const toggle=async (index,label)=>{await controls.nth(index).locator('.assistant-edit-action').click();await wait(async()=>await controls.nth(index).locator('.assistant-edit-action').getAttribute('aria-label')===label,'toggle '+label);await ready();return stored();};
 await ready();const fresh=await perform('Draw a gateway workflow.','create');assert.ok(find(fresh,'gate'));verifyBindings(fresh);
 await center();
 const connection=await perform('Connect the selected gateway to Audit.','scope-connect');
 assert.ok(requests.at(-1).selected.includes('gate'),'single native selection');const connected=!!find(connection,'logs');
 assert.ok(connected);verifyBindings(connection);assert.ok(bound(connection,'audit').includes('logs'));await toggle(0,'Restore');assert.ok(!find(await stored(),'logs'));await toggle(0,'Undo');
 await center();const moved=await perform('Move the selected gateway slightly down and right.','scope-move');
 const successMove=Number(find(moved,'gate').x)>Number(find(fresh,'gate').x);
 assert.ok(successMove);verifyBindings(moved);
 // Following move, selection remains on gate. Use explicit native selection if required.
 await center(28,22);const added=await perform('Add and connect a validation step to the selected gateway.','scope-add');
 assert.ok(requests.at(-1).selected.includes('gate'),'new branch derives from selected gateway');assert.ok(find(added,'validation')&&find(added,'validate'));verifyBindings(added);
 await center(28,22);const renamed=await perform('Rename the selected gateway API gateway.','rename');
 assert.ok(requests.at(-1).selected.includes('gate'),'rename retains actual selection');assert.ok(renamed.scene.some(e=>e.containerId==='gate'&&txt(e)==='API gateway'), JSON.stringify(renamed.scene.filter(e=>e.containerId==='gate')));
 assert.equal(renamed.scene.filter(e=>txt(e)==='Request').length,2,'same-name neighbours retained');verifyBindings(renamed);
 await blank();const global=await perform('Rename the right-hand Request node Service and move it slightly.','global');
 assert.deepEqual(requests.at(-1).selected,[]);assert.ok(global.scene.some(e=>e.containerId==='backend'&&txt(e)==='Service'));assert.ok(global.scene.some(e=>e.containerId==='user'&&txt(e)==='Request'));verifyBindings(global);
 const globalIndex=await controls.count()-1;
 await blank();await page.keyboard.press('Control+a');
 const multi=await perform('Move the selected gateway and Audit together.','multi');assert.ok(requests.at(-1).selected.length>1);verifyBindings(multi);
 assert.ok(find(multi,'gate').x>find(global,'gate').x&&find(multi,'audit').x>find(global,'audit').x);
 assert.ok(multi.messages.at(-1).nativeEdit);
 const n=await controls.count();await page.reload({waitUntil:'domcontentloaded'});await ready();await wait(async()=>await controls.count()===n,'restore controls');const postReload=await stored();verifyBindings(postReload);assert.equal(postReload.draft,fresh.draft);assert.equal(postReload.drafts.length,1);
 const multiUndo=await toggle(n-1,'Restore');assert.equal(find(multiUndo,'gate').x,find(global,'gate').x);assert.equal(find(multiUndo,'audit').x,find(global,'audit').x);verifyBindings(multiUndo);
 const undo=await toggle(globalIndex,'Restore');assert.ok(undo.scene.some(e=>e.containerId==='backend'&&txt(e)==='Request'));verifyBindings(undo);
 const redo=await toggle(globalIndex,'Undo');assert.ok(redo.scene.some(e=>e.containerId==='backend'&&txt(e)==='Service'));verifyBindings(redo);
 console.log(JSON.stringify({requests,checks:'passed'}));
}finally{await browser.close();}
