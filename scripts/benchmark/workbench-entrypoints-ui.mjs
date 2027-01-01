// Isolated workspace & frozen transport only. Never opens a real browser profile.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4386').origin;
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
try {
 const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
 await ctx.addInitScript(()=>{
  localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
  if(!localStorage.getItem('autoflow:model'))localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'qa-custom',apiKey:'fixture'}));
  if(!localStorage.getItem('autoflow:modelSelection'))localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...args){
   if (window.__qaRejectClear && this.name==='projects' && Array.isArray(value?.excalidrawData?.elements) && !value.excalidrawData.elements.some(e=>!e.isDeleted)){
    window.__qaRejectedClear=true;throw new DOMException('QA: cannot persist clear','QuotaExceededError');
   }
   return put.call(this,value,...args);
  };
 });
 let failIngest=true;
 const requests=[],sentModels=[],page=await ctx.newPage();
 page.setDefaultTimeout(25000);
 const world='world-continents-oceans',fixtureModel={id:'qa-shared',label:'QA shared',supportsImage:false,isDefault:true,available:true};
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin && ['https:','http:'].includes(url.protocol))return route.abort();
  if(url.pathname==='/api/experience')return route.fulfill({json:{enabled:true,available:true,models:[fixtureModel,{...fixtureModel,id:'qa-offline',label:'QA offline',available:false,isDefault:false}]}});
  if(req.method()!=='POST')return route.continue();
  if(url.pathname==='/api/context' && req.headers()['content-type']?.includes('multipart/form-data')){
   if(failIngest){failIngest=false;return route.fulfill({status:503,json:{success:false,message:'Fixture cannot read reference'}});}
   return route.continue(); // actual local text file ingestion, no model
  }
  if(url.pathname!=='/api/excalidraw/stream')return route.abort();
  const b=req.postDataJSON();requests.push(b);sentModels.push(JSON.parse(decodeURIComponent(req.headers()['x-autoflow-model']||'%7B%7D')).modelId);
  const rows=[{type:'started',runId:b.runId},{type:'record',record:{type:'action',action:'create'}},{type:'record',record:{type:'upsert',elements:[{type:'rectangle',id:'qa-node',x:10,y:10,width:170,height:80,label:{text:'Reference summary'}}]}},{type:'record',record:{type:'finish',title:'Test document'}},{type:'complete'}];
  return route.fulfill({contentType:'text/event-stream',body:rows.map(i=>'data: '+JSON.stringify(i)+'\n\n').join('')});
 });
 const go=p=>page.goto(origin+p,{waitUntil:'domcontentloaded',timeout:125000});
 const input=page.locator('textarea:visible').last(),button=(name,host=page)=>host.getByRole('button',{name,exact:typeof name==='string'});
 function check(v,msg){assert.ok(v,msg);console.log('PASS',msg);}
 async function project(){return page.evaluate(async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});const id=new URLSearchParams(location.search).get('project');
 const p=await new Promise((r,j)=>{const q=db.transaction('projects').objectStore('projects').get(id);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});db.close();return p;});}
 const ids=p=>(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted).map(e=>e.id);
 async function until(test,why,timeout=18000){const end=Date.now()+timeout;while(Date.now()<end){const v=await test();if(v)return v;await page.waitForTimeout(90);}throw Error(why+': '+(await page.locator('body').innerText()).slice(-900));}
 async function reset(confirm){await button('Reset canvas').click();const dialog=page.getByRole('dialog').last();await button(confirm?'Clear canvas':'Cancel',dialog).click();}
 async function liveIds(){await button('Show Excalidraw source').click();const dlg=page.getByRole('dialog').last();await dlg.waitFor();const text=await until(async()=>{const s=await dlg.innerText();const start=s.indexOf('{');if(start<0)return;try{return JSON.parse(s.slice(start,s.lastIndexOf('}')+1));}catch{}},'native source JSON');await page.keyboard.press('Escape');return text.elements.filter(e=>!e.isDeleted).map(e=>e.id);}
 await go('/templates?preview='+world);await page.getByRole('dialog').getByRole('link',{name:'Use prompt'}).click();
 const expectedWorldPrompt='Draw a hand-drawn world map labeling the seven continents, five oceans, and Greenland, with the equator, prime meridian, and a north compass.';
 await until(async()=>(await input.inputValue())===expectedWorldPrompt,'exact English template prompt');await page.reload({waitUntil:'domcontentloaded'});await until(async()=>(await input.inputValue())===expectedWorldPrompt,'persist template prompt on reload');check(!requests.length,'template use prompt replaces and survives refresh without drawing');
 await go('/templates?preview='+world);await button('Edit a copy',page.getByRole('dialog')).click();await page.waitForURL(/canvas\/excalidraw\?project=/,{timeout:95000});await until(async()=>!(await input.isDisabled()),'workspace ready');
 const original=await project();check(ids(original).length===47,'editable world template has its 47 native elements');
 const model=page.getByRole('button',{name:/Choose drawing model/});
 await model.click();const shared=page.getByRole('menuitemradio',{name:/QA shared/});check(await page.getByRole('menuitemradio',{name:/QA offline/}).isDisabled(),'unavailable shared model is disabled');await shared.click();await page.reload({waitUntil:'domcontentloaded'});await until(()=>model.getAttribute('aria-label').then(s=>s?.includes('QA shared')),'restored model selection');await model.click();await page.getByRole('menuitemradio',{name:/qa-custom/}).click();check((await model.getAttribute('aria-label')).includes('qa-custom'),'real picker can switch shared and custom and survives refresh');
 const file=page.getByLabel('Upload attachment'),ref={name:'qa-ref.txt',mimeType:'text/plain',buffer:Buffer.from('QA_REFERENCE_ONLY_37')};await file.setInputFiles(ref);await button('Remove qa-ref.txt').click();check(ids(await project()).length===47&&!requests.length,'remove queued attachment changes neither canvas nor provider');await file.setInputFiles(ref);await button('Send message').click();await page.getByText('Fixture cannot read reference',{exact:false}).first().waitFor();check((await button('Remove qa-ref.txt').count())===1&&!requests.length,'failed attachment is retained for retry and no drawing is created');await button('Send message').click();await until(async()=>(await project()).contextSources?.some(s=>s.content.includes('QA_REFERENCE_ONLY_37')),'stored text reference');
 check(ids(await project()).length===47&&!requests.length,'text attachment retained as context without automatically generating or editing template');
 await button('Saved instructions').click();const instructions=page.getByRole('dialog');await instructions.getByRole('button',{name:/^Use .*data.flow/i}).first().click();
 await input.fill('Draw another new diagram.');await input.press('Enter');await until(async()=>ids(await project()).includes('qa-node'),'fixture generated from template');await until(async()=>!(await input.isDisabled()),'finish generation');
 check(requests.length===1&&sentModels[0]==='qa-custom'&&requests[0].prompt.includes('QA_REFERENCE_ONLY_37')&&requests[0].prompt.includes('around its main data flow'),'selected OCR instruction + saved reference reach actual drawing request');
 check(await button('Remove selected instruction').count()===0,'successful generation consumes one-shot instruction');
 await reset(false);check((await liveIds()).includes('qa-node')&&ids(await project()).includes('qa-node'),'cancel clear preserves visible and durable scene');
 await page.evaluate(()=>{window.__qaRejectClear=true;});await reset(true);await until(()=>page.evaluate(()=>window.__qaRejectedClear),'fault injected in real IndexedDB write');await page.waitForTimeout(200);
 const retained=ids(await project()).includes('qa-node'),visible=(await liveIds()).includes('qa-node');
 console.log('clear failed: saved scene present=',retained,'live scene present=',visible);
 check(retained&&visible,'failed clear must not erase the visible canvas');
 await page.evaluate(()=>{window.__qaRejectClear=false;});await reset(true);await until(async()=>!ids(await project()).length,'clear saved successfully');await page.reload({waitUntil:'domcontentloaded'});await until(async()=>!(await input.isDisabled()),'reload empty editor');check((await liveIds()).length===0,'successful clear stays empty after reload');
} finally{await browser.close();}
