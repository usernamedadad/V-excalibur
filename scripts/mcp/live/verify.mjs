import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import {mkdir,readFile} from 'node:fs/promises';
import {main,extra} from './fixture.mjs';
const client=new Client({name:'live-local-e2e',version:'1'});
const transport=new StdioClientTransport({command:process.execPath,args:process.argv[2]?[process.argv[2]]:['--import','tsx','scripts/mcp/server.ts'],stderr:'pipe',env:{...process.env}});
transport.stderr?.on('data',data=>process.stderr.write(data));
await client.connect(transport);
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined)});
const shots='output/mcp-live-check';
await mkdir(shots,{recursive:true});
const page=await browser.newPage({viewport:{width:1360,height:840},acceptDownloads:true});
const errors=[], outside=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:')&&!r.url().startsWith('blob:'))outside.push(r.url())});
const call=(name,args={})=>client.callTool({name,arguments:args},undefined,{timeout:60_000});
const tool=async(name,args={})=>{
  const r=await call(name,args);
  if(r.isError)throw new Error(r.content[0]?.text);
  return r.structuredContent;
};
const get=(scene,id)=>scene.elements.find(e=>e.id===id);
const label=(scene,text)=>scene.elements.find(e=>e.type==='text'&&e.text===text);
const savedInPage=()=>page.waitForResponse(res=>res.url().endsWith('/api/live')&&res.request().method()==='POST'&&res.status()===200,{timeout:8000});
try{
  const empty=await tool('canvas_start',{title:'配送调度 · 订单架构'});
  const {sessionId,url}=empty;
  const origin=new URL(url).origin;
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{48}$/);
  assert.equal((await fetch(origin+'/api/live')).status,401);
  await page.goto(url);
  await page.getByText('实时连接').waitFor({timeout:25_000});
  await page.getByText('这张画布已为本次会话预留').waitFor();
  await page.screenshot({path:shots+'/01-blank.png'});
  const first=await tool('diagram_create',{sessionId,baseRevision:empty.revision,...main});
  await page.getByText(first.revision.slice(0,8),{exact:false}).waitFor();
  await page.screenshot({path:shots+'/02-main.png'});
  const dispatch=first.anchors.find(a=>a.nodeId==='dispatch'), inventory=first.anchors.find(a=>a.nodeId==='inventory');
  const next=await tool('diagram_create',{sessionId,baseRevision:first.revision,...extra,
    attach:[{from:dispatch.elementId,to:'retry',label:'暂时失败'}]});
  await page.getByText(next.revision.slice(0,8),{exact:false}).waitFor();
  await page.screenshot({path:shots+'/03-branch.png'});
  assert.equal((await tool('canvas_start',{sessionId})).url,url);
  const staged=await tool('canvas_read',{sessionId});
  assert.ok(staged.scene.elements.some(e=>e.type==='arrow'&&e.startBinding?.elementId===dispatch.elementId&&
    e.endBinding?.elementId===next.anchors.find(a=>a.nodeId==='retry').elementId));
  const connectorCaption=label(staged.scene,'暂时失败');
  assert.ok(connectorCaption?.containerId,'The new cross-section connector and its caption remain editable and bound');
  const db=get(staged.scene,inventory.elementId), dispatchCaption=label(staged.scene,'配送服务');
  // Map a native anchor center into the fixed browser viewport after the viewer fits the scene.
  const board=await page.locator('.live-board').boundingBox();
  const zoomText=await page.locator('.zoom-button').first().textContent({timeout:600}).catch(()=>null);
  const zoom=Number(zoomText?.match(/\d+/)?.[0]||100)/100;
  const minX=Math.min(...staged.scene.elements.map(e=>e.x));
  const maxX=Math.max(...staged.scene.elements.map(e=>e.x+e.width));
  const minY=Math.min(...staged.scene.elements.map(e=>e.y));
  const maxY=Math.max(...staged.scene.elements.map(e=>e.y+e.height));
  const screen=(x,y)=>[board.x+board.width/2+(x-(minX+maxX)/2)*zoom,board.y+board.height/2+(y-(minY+maxY)/2)*zoom];
  const [dbX,dbY]=screen(db.x+db.width/2,db.y+db.height*.31);
  const movedResponse=savedInPage();
  await page.mouse.move(dbX,dbY);
  await page.mouse.down();
  await page.mouse.move(dbX+76,dbY+44,{steps:12});
  await page.mouse.up();
  const moved=await (await movedResponse).json();
  const movedDB=get(moved.snapshot.scene,inventory.elementId);
  assert.ok(Math.abs(movedDB.x-db.x)>30,'Dragging the actual inventory group changes its native position');
  const linked=moved.snapshot.scene.elements.find(e=>e.type==='arrow'&&e.endBinding?.elementId===inventory.elementId);
  assert.ok(linked?.startBinding);
  let oldLabel=label(moved.snapshot.scene,'库存系统');
  const [captionX,captionY]=screen(oldLabel.x+oldLabel.width*.5,oldLabel.y+oldLabel.height*.5);
  await page.screenshot({path:shots+'/04a-moved.png'});
  await page.mouse.dblclick(captionX,captionY);
  const editor=page.locator('textarea.excalidraw-wysiwyg, textarea[data-testid="wysiwyg"]');
  if(!await editor.count()){ await page.mouse.dblclick(captionX,captionY); }
  if(!await editor.count()){ await page.keyboard.press('Enter'); }
  await editor.waitFor({timeout:5000}).catch(async e=>{
    await page.screenshot({path:shots+'/04b-edit-missing.png'});
    console.log({captionX,captionY,oldLabel,dom:await page.locator('textarea').evaluateAll(list=>list.map(e=>[e.className,e.title,e.value,e.outerHTML.slice(0,160)]))});
    throw e;
  });
  await editor.fill('中心库存');
  const renamedResponse=savedInPage();
  await editor.press('Escape');
  const renamed=await (await renamedResponse).json();
  assert.ok(label(renamed.snapshot.scene,'中心库存'));
  await page.screenshot({path:shots+'/04-browser-edited.png'});

  const stale=await call('canvas_edit',{sessionId,baseRevision:next.revision,changes:[{id:dispatchCaption.id,text:'不应覆盖'}]});
  assert.ok(stale.isError);
  assert.equal(JSON.parse(stale.content[0].text).code,'revision-conflict');
  const current=await tool('canvas_read',{sessionId});
  assert.ok(label(current.scene,'中心库存'));
  assert.ok(get(current.scene,inventory.elementId).x!==db.x);
  assert.ok(current.userChanges.modified.some(e=>e.fields.text?.[1]==='中心库存'));
  const agentEdit=await tool('canvas_edit',{sessionId,baseRevision:current.revision,changes:[{id:dispatchCaption.id,text:'配送调度'}]});
  await page.getByText(agentEdit.revision.slice(0,8),{exact:false}).waitFor();

  await page.context().setOffline(true);
  await page.getByText('暂时离线').waitFor({timeout:7000});
  const offline=await tool('canvas_read',{sessionId});
  const branchLabel=label(offline.scene,'人工复核');
  const reconnect=await tool('canvas_edit',{sessionId,baseRevision:offline.revision,changes:[{id:branchLabel.id,text:'人工确认'}]});
  await page.context().setOffline(false);
  await page.getByText(reconnect.revision.slice(0,8),{exact:false}).waitFor({timeout:8000});
  const latest=await tool('canvas_read',{sessionId});
  assert.ok(label(latest.scene,'配送调度') && label(latest.scene,'中心库存') && label(latest.scene,'人工确认'));
  assert.equal(get(latest.scene,inventory.elementId).x,movedDB.x);
  assert.equal(get(latest.scene,inventory.elementId).y,movedDB.y);
  assert.ok(latest.scene.elements.some(e=>e.type==='arrow'&&e.endBinding?.elementId===inventory.elementId&&e.startBinding));
  const history=await tool('canvas_read',{sessionId,revision:first.revision});
  assert.ok(label(history.scene,'库存系统'));
  assert.equal(label(history.scene,'中心库存'),undefined);
  await page.screenshot({path:shots+'/05-reconnected.png'});
  const downloading=page.waitForEvent('download');
  await page.getByRole('button',{name:'下载原稿'}).click();
  const downloaded=await downloading;
  const json=JSON.parse(await readFile(await downloaded.path(),'utf8'));
  assert.equal(json.type,'excalidraw');
  assert.deepEqual(json.elements,latest.scene.elements);
  assert.deepEqual(errors,[]);
  assert.deepEqual(outside,[]);
  const batch=await tool('canvas_edit',{sessionId,baseRevision:latest.revision,
    add:[{type:'rectangle',id:'newA',x:2300,y:100,width:120,height:80},
         {type:'ellipse',id:'newB',x:2600,y:100,width:120,height:80},
         {type:'diamond',id:'newC',x:2600,y:400,width:120,height:80},
         {type:'arrow',id:'newArrow',from:'newA',to:'newB'}]});
  await tool('canvas_edit',{sessionId,baseRevision:batch.revision,
    changes:[{id:'newA',dy:150},{id:'newArrow',to:'newC'}]});
  const updated=await call('canvas_read',{sessionId});
  assert.equal(updated.content[1].type,'image');
  const scene=updated.structuredContent.scene;
  assert.deepEqual(scene.elements.slice(0,latest.scene.elements.length),latest.scene.elements);
  assert.equal(get(scene,'newArrow').endBinding.elementId,'newC');
  assert.equal(get(scene,'newA').y,250);
  assert.ok(!get(scene,'newB').boundElements?.length);
  await tool('canvas_edit',{sessionId,baseRevision:updated.structuredContent.revision,remove:['newC']});
  assert.ok(!get((await tool('canvas_read',{sessionId})).scene,'newArrow'));
  console.log('Live stdio E2E passed: blank, native batches, manual shape/label edits, agent scoped update, stale conflict, reconnect, actual original download and no external requests.');
}finally{await browser.close();await client.close();}
