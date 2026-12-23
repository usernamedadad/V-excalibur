/** Local workbench + real API + offline OpenAI-wire fixture regression.
 * Usage: node scripts/benchmark/native-layout-recovery-ui.mjs http://127.0.0.1:4397 path/to/old-success.wire.json path/to/recoverable-scene.json
 * Uses no personal browser/profile/provider API, no public network.
 */
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync} from 'node:fs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:4397');
assert.ok(['localhost','127.0.0.1'].includes(origin.hostname),'local preview only');
const readScene=path=>{const file=JSON.parse(readFileSync(path,'utf8'));return typeof file.content==='string'?JSON.parse(file.content):file;};
const clientOnly=process.argv.includes('--client-only');
const clientRecords=clientOnly?JSON.parse(readFileSync(process.argv[process.argv.indexOf('--client-only')+1],'utf8')):null;
const baseline=process.argv.includes('--expect-failure'); const correction=baseline?readScene(process.argv[4]):null;
const cases=[{prompt:'Add a deployment diagram for AWS\nUse matching icons from the asset library for AWS services where appropriate.',scene:readScene(process.argv[3]),name:'AWS replay'}];
if(process.argv[4]&&!baseline&&!clientOnly)cases.push({prompt:'Draw a new deployment diagram with the original relationships preserved.',scene:readScene(process.argv[4]),name:'recoverable geometry'});
let active,requests=0;
const evidence=[];
const mock=createServer(async(req,res)=>{
  try {
    assert.equal(req.url,'/v1/chat/completions');assert.equal(req.headers.authorization,'Bearer offline-fixture');
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));assert.equal(body.model,'fixture');
    requests++;const prompt=body.messages.at(-1).content;
    evidence.push({case:active?.name,stream:body.stream,api: req.url,retry:requests>active.start+1});
    assert.ok(typeof prompt==='string');assert.ok(req.method==='POST');
    if(active.fail){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{message:'Offline provider unavailable'}}));return;}
    const content=JSON.stringify(baseline&&requests>active.start+1?correction:active.scene),chunkSize=500;
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
    const emit=row=>res.write('data: '+JSON.stringify(row)+'\n\n');
    for(let i=0;i<content.length;i+=chunkSize){
      if(res.destroyed)return;
      emit({id:'fixture',object:'chat.completion.chunk',model:'fixture',choices:[{index:0,delta:{content:content.slice(i,i+chunkSize)},finish_reason:null}]});
      await new Promise(r=>setTimeout(r,10));
    }
    emit({id:'fixture',object:'chat.completion.chunk',model:'fixture',choices:[{index:0,delta:{},finish_reason:'stop'}]});
    res.end('data: [DONE]\n\n');
  }catch(e){console.error(e);res.writeHead(500);res.end();}
});
await new Promise(r=>mock.listen(0,'127.0.0.1',r));
const baseUrl=clientOnly?'https://never-called.invalid/v1':'http://127.0.0.1:'+mock.address().port+'/v1';
console.log(clientOnly?'COMPILED CLIENT replay only: SSE intercepted, production server intentionally not called':'FULL STACK replay: real Next development API, local OpenAI-wire fixture');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
try{
 const context=await browser.newContext({locale:'en',viewport:{width:1480,height:920},serviceWorkers:'block'});
 await context.addInitScript(baseUrl=>{localStorage.setItem('autoflow.locale','en');localStorage.setItem('v-excalibur:quick-guide-seen','1');localStorage.setItem('autoflow:model',JSON.stringify({baseUrl,modelId:'fixture',apiKey:'offline-fixture'}));localStorage.setItem('autoflow:modelSelection','{"source":"custom"}');},baseUrl);
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin.origin&&u.protocol!=='blob:'&&u.protocol!=='data:')return route.abort();
  if(req.method()==='POST'&&u.pathname!=='/api/excalidraw/stream')return route.abort();
  if(req.method()==='POST'){const header=decodeURIComponent(req.headers()['x-autoflow-model']||'');assert.ok(header.includes(baseUrl),'never submit to a real model');
   if(clientOnly){
    requests++;evidence.push({case:active.name,replay:'compiled-client-sse',failure:!!active.fail});
    const payload=req.postDataJSON();
    const events=[{type:'started',runId:payload.runId},{type:'first-token',at:Date.now()}];
    if(active.fail)events.push({type:'error',message:'HTTP 503: Offline provider unavailable'});
    else events.push(...clientRecords.map(record=>({type:'record',record})),{type:'complete',title:active.scene.title});
    return route.fulfill({status:200,contentType:'text/event-stream',body:events.map(row=>'data: '+JSON.stringify(row)+'\n\n').join('')});
   }
  }
  return route.continue();
 });
 const page=await context.newPage();
 page.on('pageerror',error=>console.error('pageerror:',error.message));
 page.on('response',async response=>{if(new URL(response.url()).pathname==='/api/excalidraw/stream'){const body=await response.text().catch(()=>null);if(body){const errors=body.split('\n').filter(line=>line.startsWith('data: ')).flatMap(line=>{const row=JSON.parse(line.slice(6));return ['error','generation-reset','complete'].includes(row.type)?[row]:[]});console.log('API',response.status(),JSON.stringify(errors));}else console.log('API',response.status());}});
 const input=page.locator('.editor-composer textarea'),send=page.getByRole('button',{name:'Send message',exact:true});
 const wait=async(test,message,timeout=150000)=>{const end=Date.now()+timeout;do{const result=await test();if(result)return result;await page.waitForTimeout(100);}while(Date.now()<end);throw new Error(message+' '+(await page.locator('body').innerText()).slice(-1300));};
 const ready=async()=>{await input.waitFor({timeout:180000});await page.locator('.excalidraw canvas.interactive').first().waitFor({timeout:180000});await wait(()=>input.isEnabled(),'composer enabled');};
 const stored=()=>page.evaluate(async()=>{
  const db=await new Promise((ok,no)=>{const q=indexedDB.open('AutoFlowWorkspace');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
  const id=new URLSearchParams(location.search).get('project'),tx=db.transaction(['projects','versions']),read=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const [p,v]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('versions').index('projectId').getAll(id))]);db.close();
  return p?{draft:p.draftId,title:p.draftTitle,elements:(p.excalidrawData?.elements||[]).filter(e=>!e.isDeleted),files:p.excalidrawData?.files||{},messages:p.messages,drafts:[...new Set(v.map(x=>x.snapshot.draftId).filter(Boolean))]}:null;
 });
 await page.goto(origin.origin+'/canvas/excalidraw',{waitUntil:'domcontentloaded',timeout:180000});
 await page.waitForFunction(()=>location.search.includes('project='),{},{timeout:180000});await ready();
 async function dispatch(test){
  active={...test,start:requests};await input.fill(test.prompt);await wait(()=>send.isEnabled(),'send enabled');await send.click();await wait(()=>requests>active.start,'local model request');
 }
 let prior;
 for(const test of cases){
  await dispatch(test);
  if(baseline){await wait(async()=>{const s=await stored();return s?.messages.at(-1)?.role==='assistant'&&!s.messages.at(-1)?.pending&&s.messages.some(m=>m.role==='user'&&m.content===test.prompt);},'failed baseline committed'); await ready();const result=await stored();assert.equal(result.elements.length,0);assert.equal(requests-active.start,2);console.log('PASS actual failure reproduced before fix',JSON.stringify(result.messages.at(-1)?.content),JSON.stringify(evidence));break;}
  const finished=await wait(async()=>{const s=await stored();return s?.title===test.scene.title&&s.elements.length>0&&s.messages.at(-1)?.role==='assistant'&&!s.messages.at(-1)?.pending&&s;},'successful committed scene '+test.name);
  for(const source of test.scene.elements)assert.ok(finished.elements.some(e=>e.id===source.id||e.customData?.autoFlowLibrary?.instanceId===source.id),'retained source '+source.id);
  const expected=test.scene.elements.filter(e=>e.type==='arrow');
  const actual=finished.elements.filter(e=>e.type==='arrow');
  for(const e of expected){
   const actualEdge=actual.find(a=>a.id===e.id);
   assert.ok(actualEdge,'retained arrow '+e.id);
   if(e.connection){assert.equal(actualEdge.startBinding?.elementId,e.connection.start.id);assert.equal(actualEdge.endBinding?.elementId,e.connection.end.id);}
  }
  assert.ok(actual.length>=expected.length);
  assert.equal(requests-active.start,1,'no corrective model retries needed');
  if(process.env.REPLAY_EXPORT){writeFileSync(process.env.REPLAY_EXPORT,JSON.stringify({type:'excalidraw',version:2,source:'V-Excalibur',elements:finished.elements,appState:{viewBackgroundColor:'#ffffff'},files:finished.files},null,2));await page.screenshot({path:process.env.REPLAY_EXPORT+'.png'});}
  console.log('PASS',test.name,'input',test.scene.elements.length,'rendered',finished.elements.length,'arrows',actual.length,'requests',requests-active.start);
  await page.reload({waitUntil:'domcontentloaded'});await ready();const reloaded=await stored();
  assert.equal(reloaded.title,finished.title);assert.deepEqual(reloaded.elements.map(e=>e.id).sort(),finished.elements.map(e=>e.id).sort());prior=reloaded;
 }
 if(!baseline){assert.ok(prior);
 await dispatch({prompt:'Draw one more separate diagram about backup.',name:'provider unavailable',fail:true});
 await wait(async()=>{const s=await stored();return s?.messages.at(-1)?.role==='assistant'&&!s.messages.at(-1).pending&&s.messages.some(m=>m.content==='Draw one more separate diagram about backup.');},'failure saved');
 await ready();const after=await stored();
 assert.equal(after.draft,prior.draft);assert.deepEqual(after.elements.map(e=>e.id).sort(),prior.elements.map(e=>e.id).sort());assert.deepEqual(after.drafts,prior.drafts);
 const geometry=scene=>scene.elements.map(e=>({id:e.id,x:e.x,y:e.y,width:e.width,height:e.height,angle:e.angle,points:e.points,text:e.text,startBinding:e.startBinding,endBinding:e.endBinding})).sort((a,b)=>a.id.localeCompare(b.id));
 assert.deepEqual(geometry(after),geometry(prior),'failed request must not modify persistent geometry or texts/bindings');
 const failed=after.messages.at(-1);const diagnostic=failed?.code?JSON.parse(failed.code):null;
 assert.ok(diagnostic?.outcome?.endsWith('-failed')||/failure|failed|unavailable|失败|异常|未完成/i.test(failed?.content||''),'last assistant reports failure, not success');
 console.log('PASS error preserves prior scene and drafts',JSON.stringify(evidence));}
}finally{await browser.close();await new Promise(r=>mock.close(r));}
