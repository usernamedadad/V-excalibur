// Real native editor regression for deterministic deletes; model transport is frozen.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4386').origin;
const linked=process.argv.includes('--linked');
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Use a local preview only');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
try{
 const ctx=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
 await ctx.addInitScript(()=>{localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');
  localStorage.setItem('autoflow:model',JSON.stringify({baseUrl:'https://never-called.invalid/v1',modelId:'fixture',apiKey:'offline'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');});
 const page=await ctx.newPage();page.setDefaultTimeout(25000);
 let scenario='A';const requests=[];
 const nodes=(prefix)=>[
  ...[0,1,2].map((i)=>({id:prefix+i,type:'rectangle',x:i*185,y:30,width:130,height:76,label:{text:['Alpha','Beta','Gamma'][i]}})),
  ...(linked?[[0,1],[1,2],[0,2]].map(([a,b])=>({id:prefix+a+b,type:'arrow',connection:{start:{id:prefix+a},end:{id:prefix+b}},label:{text:a+' to '+b,fontSize:14},strokeColor:'#495057',endArrowhead:'arrow'})):[])
 ];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin&&u.protocol!=='blob:'&&u.protocol!=='data:')return route.abort();
  if(req.method()!=='POST')return route.continue();
  if(u.pathname!=='/api/excalidraw/stream')return route.abort();
  const b=req.postDataJSON();requests.push({prompt:b.intentPrompt,mode:b.mode,selected:b.selectedIds});
  console.log('fixture POST',scenario,b.intentPrompt,'selected',b.selectedIds.length);
  const rows=[{type:'started',runId:b.runId}];
  if(scenario==='fail') rows.push({type:'error',message:'Fixture provider failure'});
  else rows.push({type:'record',record:{type:'action',action:'create'}},
    {type:'record',record:{type:'upsert',elements:nodes(scenario)}},
    {type:'record',record:{type:'finish',title:'Diagram '+scenario}},{type:'complete'});
  await route.fulfill({contentType:'text/event-stream',body:rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')});
 });
 await page.goto(origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:125000});
 await page.waitForFunction(()=>location.search.includes('project='),{},{timeout:125000});
 const input=page.locator('textarea:visible').last(),controls=page.locator('.assistant-edit-control'),history=page.getByRole('button',{name:'Draft history',exact:true}),cv=page.locator('.excalidraw canvas.interactive').first();
 const submit=async prompt=>{await input.fill(prompt);await input.press('Enter');};
 const wait=async(test,msg,timeout=15000)=>{const end=Date.now()+timeout;do{const val=await test();if(val)return val;await page.waitForTimeout(45);}while(Date.now()<end);throw Error(msg+' '+(await page.locator('body').innerText()).slice(-700));};
 async function stored(){return page.evaluate(async()=>{
  const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
  const id=new URLSearchParams(location.search).get('project'),tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const [p,v]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();
  const visible=(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted);
  return {draft:p.draftId,title:p.draftTitle,ids:visible.map(e=>e.id).sort(),nodes:visible.filter(e=>e.type==='rectangle').map(e=>e.id).sort(),
    arrows:visible.filter(e=>e.type==='arrow').map(e=>({id:e.id,source:e.startBinding?.elementId,target:e.endBinding?.elementId})).sort((a,b)=>a.id.localeCompare(b.id)),
    messages:(p.messages||[]).map(m=>[m.role,m.content,m.id||null,m.nativeEdit?.state||null]),
    drafts:[...new Set(v.map(x=>x.snapshot.draftId).filter(Boolean))]};
 });}
 const checkNodes=async expected=>wait(async()=>{const s=await stored();if(JSON.stringify(s.nodes)!==JSON.stringify(expected))return;assert.deepEqual(s.ids.filter(id=>[0,1,2].some(i=>id===s.title.at(-1)+i+'__label')),expected.map(node=>node+'__label'),'host labels are deleted/restored atomically');
  if(linked){
   const prefix=s.title.at(-1),wanted=[[0,1],[0,2],[1,2]].filter(([a,b])=>expected.includes(prefix+a)&&expected.includes(prefix+b)).map(([a,b])=>({id:prefix+a+b,source:prefix+a,target:prefix+b}));
   assert.deepEqual(s.arrows,wanted,'remove only incident connectors and restore their bound endpoints');
   for(const [a,b] of [[0,1],[0,2],[1,2]])assert.equal(s.ids.includes(prefix+a+b+'__label'),wanted.some(x=>x.id===prefix+a+b),'incident connector label lifecycle');
   }
  return s;},'nodes '+JSON.stringify(expected));
 const ready=async()=>{await input.waitFor({timeout:125000});await history.waitFor({timeout:125000});await cv.waitFor({timeout:125000});await wait(()=>input.isEnabled(),'composer available',25000)};
 const waitControls=async n=>wait(async()=>await controls.count()===n,'expected controls '+n);
 const actionAt=i=>controls.nth(i).locator('.assistant-edit-action');
 const toggle=async(i,label,expected)=>{const action=actionAt(i);await action.click();await checkNodes(expected);await wait(async()=>await action.getAttribute('aria-label')===label,'action '+label);await ready();};
 const blank=async()=>{await cv.click({position:{x:20,y:150}});};
 const selectAll=async()=>{await blank();await page.keyboard.press('Control+a');};
 const assertLocal=async(prompt,expected,newControlCount)=>{const before=requests.length;await submit(prompt);const data=await checkNodes(expected);await waitControls(newControlCount);await ready();assert.equal(requests.length,before,'deterministic delete must not post to model');assert.equal(await page.getByRole('button',{name:'Apply',exact:true}).count(),0);const matching=data.messages.findLastIndex(m=>m[0]==='user'&&m[1]===prompt);assert.ok(matching>=0&&data.messages[matching+1]?.[3]==='applied','operation and both messages durable in one transaction');return data;};
 await ready();await submit('Draw sample A.');const a=await checkNodes(['A0','A1','A2']);await ready();assert.equal(requests.length,1);
 // Actual canvas selection at middle box (SDK auto-fits new scene).
 const rect=await cv.boundingBox();await cv.click({position:{x:Math.floor(rect.width/2),y:Math.floor(rect.height/2)}});
 await assertLocal('删除',['A0','A2'],1);await toggle(0,'Restore',['A0','A1','A2']);await toggle(0,'Undo',['A0','A2']);
 await page.reload({waitUntil:'domcontentloaded'});await ready();await waitControls(1);await toggle(0,'Restore',['A0','A1','A2']);await toggle(0,'Undo',['A0','A2']);
 if(linked){const final=await stored();assert.equal(requests.length,1);console.log(JSON.stringify({requests,arrows:final.arrows,checks:'linked passed'}));}
 else{
 // Name uniquely selects Alpha by label, not by model/transport.
 await blank();await assertLocal('删除 Alpha 节点',['A2'],2);await toggle(1,'Restore',['A0','A2']);
 // No selection and no requested subject must be a non-mutating clarification.
 await blank();const beforeClarify=await stored(),postsBefore=requests.length;
 await submit('删除');await wait(async()=>{const m=(await stored()).messages;return m.length>=beforeClarify.messages.length+2&&m.at(-1)?.[0]==='assistant';},'clarification reply saved');await ready();
 const clarified=await stored();assert.deepEqual(clarified.ids,beforeClarify.ids);assert.equal(requests.length,postsBefore);await waitControls(2);
 assert.ok(clarified.messages.at(-1)[0]==='assistant'&&!clarified.messages.at(-1)[3],'clarification is not an edit');
 // Model-required compound edit failure leaves scene intact.
 scenario='fail';await submit('删除 Alpha 节点并重新布局所有剩余节点');await page.getByText('Fixture provider failure',{exact:false}).first().waitFor();await ready();assert.deepEqual((await stored()).ids,clarified.ids);assert.equal(requests.length,postsBefore+1);
 // Remove a true multi-selection locally; empty scene remains same draft with action.
 await selectAll();const empty=await assertLocal('删除',[],3);assert.equal(empty.draft,a.draft);assert.equal(empty.drafts.length,1);
 await page.reload({waitUntil:'domcontentloaded'});await ready();await waitControls(3);await toggle(2,'Restore',['A0','A2']);await toggle(2,'Undo',[]);
 // Create a second independent chart with fixture while first draft empty.
 scenario='B';await submit('Draw another new diagram B.');const b=await checkNodes(['B0','B1','B2']);await ready();assert.notEqual(b.draft,a.draft);await waitControls(0);
 const nav=page.getByRole('navigation',{name:'Saved drafts'}),activate=async name=>{await history.click();await nav.getByRole('button',{name:new RegExp('Diagram '+name)}).click();await page.getByRole('button',{name:'Switch to this draft'}).click();await wait(async()=>(await stored()).title==='Diagram '+name,'switch '+name);await ready();};
 await activate('A');assert.equal((await stored()).draft,a.draft);await checkNodes([]);await waitControls(3);await toggle(2,'Restore',['A0','A2']);
 // Delete last node using two named targets and restore independently.
 await blank();await assertLocal('删除 Alpha 节点',['A2'],4);await blank();await assertLocal('删除 Gamma 节点',[],5);await toggle(4,'Restore',['A2']);await toggle(4,'Undo',[]);
 await activate('B');await checkNodes(['B0','B1','B2']);await activate('A');await checkNodes([]);await waitControls(5);
 await toggle(4,'Restore',['A2']);
 const final=await stored();assert.equal(final.drafts.length,2);assert.equal(requests.length,3,'only A/B generation + failed compound edit used provider transport');
 console.log(JSON.stringify({requests,final:final.nodes,drafts:final.drafts.length,checks:'passed'}));
 }
}finally{await browser.close();}
