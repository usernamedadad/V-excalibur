// Browser-only persistence regression with frozen transport and isolated IndexedDB fault injection.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4386').origin;
if(!['127.0.0.1','localhost'].includes(new URL(origin).hostname))throw Error('Use a local preview only');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
let releaseModel;
try{
 await ctx.addInitScript(()=>{
   localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
   localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(value,...rest){
      if(this.name==='projects'&&window.qaFailCommit&&value?.messages?.some(m=>m.nativeEdit&&m.role==='assistant'&&m.content.includes('Deleted'))){
        window.qaFailCommit=false;window.qaFailed=true;throw new DOMException('QA simulated quota','QuotaExceededError');
      }
      if(this.name==='projects'&&window.qaDelayCommit&&value?.messages?.some(m=>m.nativeEdit&&m.role==='assistant'&&m.content.includes('Deleted'))){
        window.qaDelayCommit=false;window.qaDelayed=true;const until=Date.now()+1100;
        const keepAlive=()=>{if(Date.now()>=until)return;const r=this.get(value.id);r.onsuccess=keepAlive;};
        const request=put.call(this,value,...rest);keepAlive();return request;
      }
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
 await first.goto(origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});await first.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});await ready(first);
 const pid=new URL(first.url()).searchParams.get('project');const editorUrl=origin+'/canvas/excalidraw?project='+pid;
 await submit(first,'Draw sample A.');const a=await wait(async()=>{const s=await stored(first,pid);return s.nodes.length===3&&s},'first drawing');await ready(first);
 // Frozen late model output vs another tab switching drafts.
 await submit(first,'Draw another new diagram B.');const b=await wait(async()=>{const s=await stored(first,pid);return s.title==='Diagram B'&&s},'B');
 const switchTo=async(page,name)=>{await page.getByRole('button',{name:'Draft history',exact:true}).click();await page.getByRole('navigation',{name:'Saved drafts'}).getByRole('button',{name:new RegExp('Diagram '+name)}).click();await page.getByRole('button',{name:'Switch to this draft'}).click();await wait(async()=>{const s=await stored(page,pid);return s.title==='Diagram '+name&&s},'switch '+name);await page.waitForFunction(()=>new URL(location.href).searchParams.has('draft'));await page.getByRole('dialog').waitFor({state:'hidden'});await ready(page);await page.waitForTimeout(650);};
 await switchTo(first,'A');
 const second=await ctx.newPage();second.setDefaultTimeout(20000);await second.goto(editorUrl,{waitUntil:'domcontentloaded'});await ready(second);
 await submit(first,'Hold older edit and widen Alpha node.');await wait(()=>releaseModel,'provider intercepted');
 await switchTo(second,'B');await second.goto(editorUrl,{waitUntil:'domcontentloaded'});await ready(second);await second.waitForTimeout(600);const switched=await stored(second,pid);releaseModel();releaseModel=undefined;
 await wait(async()=>await first.locator('textarea:visible').last().isEnabled(),'stale model finishes');const final=await stored(second,pid);
 assert.equal(final.draft,b.draft);assert.deepEqual(final.nodes,switched.nodes);assert.deepEqual(final.messages,switched.messages);
 console.log(JSON.stringify({test:'late-provider-after-draft-switch',oldDraft:a.draft,newDraft:b.draft,actualDraft:final.draft,ids:final.nodes.map(n=>n.id),messagesUnchanged:JSON.stringify(final.messages)===JSON.stringify(switched.messages),passed:final.draft===b.draft&&final.nodes.every(n=>n.id.startsWith('B'))&&JSON.stringify(final.messages)===JSON.stringify(switched.messages)}));
 // Two different clarification turns share a native draft and never write scene data.
 await first.goto(editorUrl,{waitUntil:'domcontentloaded'});await ready(first);await first.waitForTimeout(400);
 const beforeBoth=await stored(second,pid);
 await Promise.all([submit(first,'Delete'),submit(second,'删除')]);
 const merged=await wait(async()=>{const data=await stored(second,pid);return data.messages.length>=beforeBoth.messages.length+4&&data;},'both cross-tab clarification turns persisted');
 assert.deepEqual(merged.nodes,beforeBoth.nodes);assert.ok(merged.messages.some(m=>m[0]==='user'&&m[1]==='Delete'));assert.ok(merged.messages.some(m=>m[0]==='user'&&m[1]==='删除'));
 console.log(JSON.stringify({test:'cross-tab-chat-only-merge',newMessages:merged.messages.length-beforeBoth.messages.length,passed:true}));
 // Failure and delayed local edit transactions on the current isolated draft.
 await second.evaluate(()=>window.qaFailCommit=true);await selectMiddle(second);await submit(second,'Delete');await wait(async()=>await second.evaluate(()=>window.qaFailed),'injection reached');await wait(async()=>await second.locator('textarea:visible').last().isEnabled(),'failed txn completes');
 const failed=await stored(second,pid),injection=await second.evaluate(()=>Boolean(window.qaFailed));
 assert.ok(injection);assert.deepEqual(failed.nodes,switched.nodes);assert.ok(!failed.messages.some(m=>m[3]));
 console.log(JSON.stringify({test:'storage-quota-abort',injection,nodes:failed.nodes.map(n=>n.id),applied:failed.messages.filter(m=>m[3]).length,passed:injection&&failed.nodes.length===3&&!failed.messages.some(m=>m[3])}));
 await second.evaluate(()=>window.qaDelayCommit=true);await selectMiddle(second);await submit(second,'Delete');await wait(()=>second.evaluate(()=>window.qaDelayed),'delayed commit injection');
 const back=second.locator('.editor-back-button');console.log(JSON.stringify({test:'back-during-transaction',buttonEnabled:await back.isEnabled()}));
 if(await back.isEnabled())await back.click({force:true});await wait(async()=>{const s=await stored(second,pid);return s.nodes.length===2&&s},'delayed commit eventually durable');
 if(!second.url().includes('/canvas/'))await second.goto(editorUrl,{waitUntil:'domcontentloaded'});
 await ready(second);const end=await stored(second,pid);
 assert.deepEqual(end.nodes.map(n=>n.id),['B0','B2']);assert.ok(end.messages.some(m=>m[3]==='applied'));
 console.log(JSON.stringify({test:'delayed-local-commit-navigation',nodes:end.nodes.map(n=>n.id),edit: end.messages.findLast(m=>m[3]),passed:end.nodes.length===2&&end.messages.some(m=>m[3]==='applied')}));
}finally{releaseModel?.();await browser.close();}
