// Real editor regression for manual save/leave guard with an isolated browser and frozen model.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4386').origin;
if(!['127.0.0.1','localhost'].includes(new URL(origin).hostname))throw Error('Use a local preview only');
const browser=await chromium.launch({channel:'msedge',headless:true});
const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
let releaseModel;
try{
 await ctx.addInitScript(()=>{
   localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
   localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(value,...rest){
      if(this.name==='projects'&&window.qaFailHome){window.qaFailHome=false;window.qaHomeFailed=true;throw new DOMException('QA simulated quota','QuotaExceededError');}
      return put.call(this,value,...rest);
   };
 });
 const first=await ctx.newPage();first.setDefaultTimeout(20000);

 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin&&u.protocol!=='blob:'&&u.protocol!=='data:')return route.abort();
  if(req.method()!=='POST')return route.continue();if(u.pathname!=='/api/excalidraw/stream')return route.abort();
  const b=req.postDataJSON();
  const title=b.intentPrompt.includes('diagram B')?'B':'A';
  if(b.intentPrompt.includes('Hold older edit'))await new Promise(r=>{releaseModel=r;});
  const nodes=[0,1,2].map(i=>({id:title+i,type:'rectangle',x:i*185,y:30,width:130,height:76,label:{text:['Alpha','Beta','Gamma'][i]}}));
  const result=b.intentPrompt.includes('Hold older edit')?{action:'edit',node:[{...nodes[0],width:230}],title:'Edited A'}:{action:'create',node:nodes,title:'Diagram '+title};
  const rows=[{type:'started',runId:b.runId},{type:'record',record:{type:'action',action:result.action}},{type:'record',record:{type:'upsert',elements:result.node}},{type:'record',record:{type:'finish',title:result.title}},{type:'complete'}];
  await route.fulfill({contentType:'text/event-stream',body:rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')});
 });
 const wait=async(fn,msg)=>{const stop=Date.now()+22000;do{const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,40));}while(Date.now()<stop);throw Error(msg)};
 const stored=async(page,id)=>page.evaluate(async id=>{
  const db=await new Promise((ok,no)=>{const a=indexedDB.open('AutoFlowWorkspace');a.onsuccess=()=>ok(a.result);a.onerror=()=>no(a.error)});
  const tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const [p,v]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();return {id:p.id,draft:p.draftId,session:p.draftSessionId,title:p.draftTitle,nodes:p.excalidrawData?.elements?.filter(e=>!e.isDeleted&&e.type==='rectangle').map(e=>({id:e.id,x:e.x,width:e.width}))||[],
   messages:(p.messages||[]).map(m=>[m.role,m.content,m.id,m.nativeEdit?.state]),versions:v.map(x=>[x.snapshot.draftId,x.snapshot.draftTitle])};
 },id);
 const ready=async page=>{await page.locator('textarea:visible').last().waitFor({timeout:125000});await wait(()=>page.locator('textarea:visible').last().isEnabled(),'composer');await page.locator('.excalidraw canvas.interactive').first().waitFor({timeout:125000});};
 const submit=async(page,prompt)=>{const input=page.locator('textarea:visible').last();await input.fill(prompt);await input.press('Enter');};
 const selectMiddle=async page=>{const cv=page.locator('.excalidraw canvas.interactive').first(),rect=await cv.boundingBox();await cv.click({position:{x:Math.floor(rect.width/2),y:Math.floor(rect.height/2)}});};
 const navHome=async page=>{await page.locator('.editor-back-button').click({force:true});await page.waitForURL(origin+'/',{timeout:20000});};
 await first.goto(origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});await first.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});await ready(first);
 const pid=new URL(first.url()).searchParams.get('project');const editorUrl=origin+'/canvas/excalidraw?project='+pid;
 await submit(first,'Draw sample A.');const a=await wait(async()=>{const s=await stored(first,pid);return s.nodes.length===3&&s},'first drawing');await ready(first);
 await selectMiddle(first);await first.keyboard.press('ArrowRight');
 const changed=await wait(async()=>{const s=await stored(first,pid);return s.nodes.find(n=>n.id==='A1').x!==a.nodes.find(n=>n.id==='A1').x&&s},'first manual move saved');
 const prevX=changed.nodes.find(n=>n.id==='A1').x,initialX=a.nodes.find(n=>n.id==='A1').x,dx=prevX-initialX;

 let prompts=0;
 const handler=async d=>{if(d.type()==='beforeunload')prompts++;await d.dismiss();};first.on('dialog',handler);
 await first.keyboard.press('ArrowRight');
 await first.reload({waitUntil:'domcontentloaded'}).catch(()=>{});
 assert.equal(prompts,1,'unsaved authored edit must show browser leave confirmation');
 const retained=await wait(async()=>{const r=await stored(first,pid);return r.nodes.find(n=>n.id==='A1').x===prevX+dx&&r;},'cancelled reload allowed save to complete');
 console.log(JSON.stringify({test:'dirty reload cancelled',prompts,x:retained.nodes.find(n=>n.id==='A1').x,passed:true}));
 await first.reload({waitUntil:'domcontentloaded'});await ready(first);
 assert.equal(prompts,1,'normal saved reload is not interrupted');
 const actual=(await stored(first,pid)).nodes.find(n=>n.id==='A1').x;assert.equal(actual,prevX+dx);
 console.log(JSON.stringify({test:'clean reload',prompts:0,x:actual,passed:true}));
 // Selection only must not block native reload.
 await selectMiddle(first);await first.reload({waitUntil:'domcontentloaded'});await ready(first);assert.equal(prompts,1);
 console.log(JSON.stringify({test:'selection-only reload',prompts:0,passed:true}));
 // On an otherwise saved drawing, an in-flight provider is not a manual modification.
 await submit(first,'Hold older edit and widen Alpha node.');await wait(()=>releaseModel,'provider intercepted');
 await first.reload({waitUntil:'domcontentloaded'});releaseModel();releaseModel=undefined;await ready(first);assert.equal(prompts,1);
 console.log(JSON.stringify({test:'pure model pending reload',prompts:0,passed:true}));
 await selectMiddle(first);await first.keyboard.press('ArrowRight');const homeBefore=Date.now();await navHome(first);
 const expected=actual+dx;const homeStored=await stored(first,pid);assert.equal(homeStored.nodes.find(n=>n.id==='A1').x,expected);
 console.log(JSON.stringify({test:'home flush',elapsedMs:Date.now()-homeBefore,x:expected,passed:true}));
 await first.goto(editorUrl,{waitUntil:'domcontentloaded'});await ready(first);await selectMiddle(first);await first.keyboard.press('ArrowRight');
 await first.evaluate(()=>{window.qaFailHome=true;document.querySelector('.editor-back-button').click()});
 await wait(()=>first.evaluate(()=>window.qaHomeFailed),'home quota failure injected');await first.getByText('Could not save the drawing. You are still in the editor.',{exact:true}).waitFor();
 assert.ok(first.url().startsWith(origin+'/canvas/excalidraw'),'failed save must leave editor open');
 await wait(async()=>{const r=await stored(first,pid);return r.nodes.find(n=>n.id==='A1').x===expected+dx;},'subsequent autosave after failed home');
 await navHome(first);const recovered=await stored(first,pid);assert.equal(recovered.nodes.find(n=>n.id==='A1').x,expected+dx);
 console.log(JSON.stringify({test:'home quota failure keeps editor and permits retry',x:expected+dx,passed:true}));
}finally{releaseModel?.();await browser.close()}
