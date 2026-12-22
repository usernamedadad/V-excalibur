// Real editor and persistence, frozen model transport. No existing browser profile.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4385').origin;
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Use a local preview only');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
let release;
try {
 const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
 await ctx.addInitScript(()=>{localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
  localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));
  localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');
 });
 const page=await ctx.newPage();page.setDefaultTimeout(25000);
 let scenario,requests=[];
 const boxes=doc=>[0,1,2].map((i)=>({id:doc+i,type:'rectangle',x:i*185,y:30,width:130,height:76,label:{text:doc+i}}));
 const choose=(action,doc,other={})=>{scenario={action,doc,...other};};
 await ctx.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url());
  if(u.origin!==origin && u.protocol!=='blob:' && u.protocol!=='data:')return route.abort();
  if(request.method()!=='POST')return route.continue();
  if(u.pathname!=='/api/excalidraw/stream')return route.abort();
  const b=request.postDataJSON(),s=scenario;
  requests.push({prompt:b.intentPrompt,mode:b.mode,ids:b.elements.map(e=>e.id),sel:b.selectedIds});console.log('fixture:',b.mode,s.action,b.intentPrompt,'selection',b.selectedIds.length);
  const targetId=s.id||b.selectedIds[0]||s.doc+'0',target=b.elements.find(e=>e.id===targetId);
  const shape=s.edit?{...boxes(s.doc)[0],id:targetId,x:target?.x??0,y:target?.y??30,label:{text:targetId},width:s.width||166}:null;
  const rows=[{type:'started',runId:b.runId},{type:'record',record:{type:'action',action:s.action}},
   {type:'record',record:{type:'upsert',elements:shape?[shape]:boxes(s.doc)}}];
  if(s.wait)await new Promise(r=>{release=r;});
  if(s.fail)rows.push({type:'error',message:'Fixture provider failure'});
  else rows.push({type:'record',record:{type:'finish',title:'Diagram '+s.doc}},{type:'complete'});
  try {await route.fulfill({contentType:'text/event-stream',body:rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')});}
  catch(err){if(!s.wait)throw err;}
 });
 await page.goto(origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});
 await page.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});
 const input=page.locator('textarea:visible').last(),apply=page.getByRole('button',{name:'Apply',exact:true}),controls=page.locator('.assistant-edit-control'),history=page.getByRole('button',{name:'Draft history',exact:true});
 const waitUI=async()=>{await input.waitFor({timeout:125000});await history.waitFor({timeout:125000});await page.waitForFunction(()=>!!document.querySelector('.excalidraw canvas.interactive'),{},{timeout:125000});};
 const submit=async prompt=>{await input.fill(prompt);await input.press('Enter');};
 const wait=async(test,msg,timeout=15000)=>{const end=Date.now()+timeout;do{const val=await test();if(val)return val;await page.waitForTimeout(40);}while(Date.now()<end);throw Error(msg+' '+(await page.locator('body').innerText()).slice(-550));};
 async function stored(){
  return page.evaluate(async()=>{const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
   const id=new URLSearchParams(location.search).get('project'),tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
   const [p,versions]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();
   return {draft:p.draftId,title:p.draftTitle,ids:(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted).map(e=>e.id),
     edits:(p.excalidrawData?.elements||[]).map(e=>[e.id,e.width,e.x,e.y]),messages:(p.messages||[]).map(m=>[m.role,m.content,m.id||null,m.nativeEdit?.state||null]),drafts:[...new Set(versions.map(v=>v.snapshot.draftId).filter(Boolean))]};
  });
 }
 const commit=async(name,prompt)=>wait(async()=>{const s=await stored();if(s.title!=='Diagram '+name)return;
   const u=s.messages.findIndex(([role,text])=>role==='user'&&text===prompt);assert.ok(u>=0 && s.messages[u+1]?.[0]==='assistant','drawing and entire turn in same first observed transaction');
   assert.deepEqual(s.ids.filter(id=>!id.includes('__label')),[name+'0',name+'1',name+'2']);assert.equal(await apply.count(),0);return s;
 },'missing commit '+name);
 const fresh=async(prompt,doc,action='create')=>{choose(action,doc);await submit(prompt);const s=await commit(doc,prompt);
  const r=requests.at(-1);assert.equal(r.mode,'generate');assert.deepEqual(r.ids,[]);assert.deepEqual(r.sel,[]);return s;};
 const getWidth=async id=>(await stored()).edits.find(([x])=>x===id)?.[1];
 const width=async(id,value)=>wait(async()=>await getWidth(id)===value,'width '+id+' becomes '+value);
 const actionAt=index=>controls.nth(index).locator('.assistant-edit-action');
 const latestAction=()=>controls.last().locator('.assistant-edit-action');
 const clickAction=async (button,state,id,value)=>{await button.click();await width(id,value);await wait(async()=>await button.innerText()===state,'action label '+state);};
 const count=async n=>wait(async()=>await controls.count()===n,'exact edit controls '+n);
 const selectAll=async()=>{const cv=page.locator('.excalidraw canvas.interactive').first();await cv.focus();await cv.click({position:{x:16,y:150}});await page.keyboard.press('Control+a');};
 await waitUI();
 const a='Draw sample A.';const sa=await fresh(a,'A');assert.equal(sa.drafts.length,1);
 await selectAll();
 const localized='Widen the selected boxes.';choose('edit','A',{edit:true,width:160});await submit(localized);await width('A0',160);await count(1);assert.equal(await apply.count(),0);
 assert.equal(requests.at(-1).mode,'edit');assert.ok(requests.at(-1).sel.length>1,'known real SDK multi-selection');
 await clickAction(latestAction(),'Restore','A0',130);
 await clickAction(latestAction(),'Undo','A0',160);
 await clickAction(latestAction(),'Restore','A0',130);
 assert.equal((await stored()).draft,sa.draft);
 await selectAll();
 const b='再画一张新的架构图，展示 B。';const sb=await fresh(b,'B');assert.notEqual(sb.draft,sa.draft);await count(0);
 // Refresh immediately, not after a save debounce.
 await page.reload({waitUntil:'domcontentloaded'});await waitUI();assert.deepEqual((await stored()).messages,sb.messages);assert.equal((await stored()).draft,sb.draft);
 const nav=page.getByRole('navigation',{name:'Saved drafts'});
 const activate=async name=>{await history.click();await nav.getByRole('button',{name:new RegExp('Diagram '+name)}).click();await page.getByRole('button',{name:'Switch to this draft'}).click();
  await wait(async()=>(await stored()).title==='Diagram '+name,'draft switch');await waitUI();await page.waitForTimeout(400);};
 await activate('A');assert.deepEqual((await stored()).ids,sa.ids);assert.ok(!(await stored()).messages.some(([,v])=>v===b));
 await count(1);await clickAction(latestAction(),'Undo','A0',160);await clickAction(latestAction(),'Restore','A0',130);
 await activate('B');assert.deepEqual((await stored()).messages,sb.messages);
 const c='Draw another flowchart about C.';const sc=await fresh(c,'C','edit');assert.equal(sc.drafts.length,3); // even a mislabeled fresh response cannot edit B
 const independent='Show the unrelated network as its own subject.';choose('replace','F');await submit(independent);
 const sf=await commit('F',independent);assert.equal(requests.at(-1).mode,'edit');assert.equal(sf.drafts.length,4); // semantic fallback, no unnecessary Apply
 const change='Widen the first box.';choose('edit','F',{edit:true,width:188});await submit(change);await width('F0',188);await count(1);assert.deepEqual(requests.at(-1).sel,[]);assert.equal((await stored()).draft,sf.draft);assert.equal(await apply.count(),0);
 await clickAction(latestAction(),'Restore','F0',130);await clickAction(latestAction(),'Undo','F0',188);
 await page.reload({waitUntil:'domcontentloaded'});await waitUI();await count(1);await clickAction(latestAction(),'Restore','F0',130);await clickAction(latestAction(),'Undo','F0',188);
 // Select just the middle box by its editable outline. Current viewport auto-fits the three boxes.
 const cv=page.locator('.excalidraw canvas.interactive').first(),rect=await cv.boundingBox();
 await cv.click({position:{x:Math.floor(rect.width/2),y:Math.floor(rect.height/2)}});choose('edit','F',{edit:true,width:202});await submit('Update this selected box only.');await count(2);
 const selected=requests.at(-1);assert.ok(selected.sel.length>=1 && selected.sel.length<3,'single/smaller selection kept');assert.equal(selected.mode,'edit');const chosen=selected.sel[0];await width(chosen,202);assert.equal(await apply.count(),0);
 // The edit is on the middle box, so undoing F0 must preserve the later F1 edit.
 assert.notEqual(chosen,'F0','middle click chooses another element');
 const oldPosition=(await stored()).edits.find(([id])=>id===chosen).slice(2);
 await cv.click({position:{x:Math.floor(rect.width/2),y:Math.floor(rect.height/2)}});await page.keyboard.press('ArrowRight');
 const manualPosition=await wait(async()=>{const pos=(await stored()).edits.find(([id])=>id===chosen).slice(2);return pos.some((v,i)=>v!==oldPosition[i])&&pos;},'manual movement saved');
 await actionAt(1).click();await controls.nth(1).getByRole('alert').waitFor();
 assert.equal(await getWidth(chosen),202);assert.deepEqual((await stored()).edits.find(([id])=>id===chosen).slice(2),manualPosition);
 await clickAction(actionAt(0),'Restore','F0',130);assert.equal(await getWidth(chosen),202);assert.deepEqual((await stored()).edits.find(([id])=>id===chosen).slice(2),manualPosition);
 await clickAction(actionAt(0),'Undo','F0',188);assert.equal(await getWidth(chosen),202);
 await page.reload({waitUntil:'domcontentloaded'});await waitUI();await count(2);
 // Later edit of the same object must prevent reverting the older action.
 choose('edit','F',{edit:true,id:'F0',width:222});await submit('Widen the first box again.');await count(3);await width('F0',222);
 await actionAt(0).click();await controls.nth(0).getByRole('alert').waitFor();assert.equal(await getWidth('F0'),222);
 await clickAction(actionAt(2),'Restore','F0',188);await clickAction(actionAt(0),'Restore','F0',130);await clickAction(actionAt(0),'Undo','F0',188);
 assert.equal(await getWidth(chosen),202);
 choose('create','Broken',{fail:true});await submit('Draw a new chart of errors.');await page.getByText('Fixture provider failure',{exact:false}).first().waitFor();
 assert.equal((await stored()).draft,sf.draft);assert.equal((await stored()).drafts.length,4);
 choose('create','Stopped',{wait:true});await submit('Draw another diagram of a warehouse.');await wait(()=>release,'intercepted request');
 const stop=page.getByRole('button',{name:/^(?:stop|cancel|cancel generation|停止生成)$/i}).first();await stop.click();release();release=undefined;
 await wait(async()=>!await stop.isVisible(),'cancel completed');const last=await stored();assert.equal(last.draft,sf.draft);assert.equal(last.drafts.length,4);
 console.log(JSON.stringify({origin,requests:requests.map(({prompt,mode,sel})=>[prompt,mode,sel.length]),durableDrafts:last.drafts.length,checks:'passed'}));
} finally {release?.();await browser.close();}
