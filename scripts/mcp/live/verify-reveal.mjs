import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import {main} from './fixture.mjs';

const client=new Client({name:'live-motion-check',version:'1'});
await client.connect(new StdioClientTransport({command:process.execPath,args:['--import','tsx','scripts/mcp/server.ts'],stderr:'pipe',env:{...process.env}}));
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined});
const page=await browser.newPage({viewport:{width:1440,height:810}});
const errors=[],writes=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/live'))writes.push(r)});
const tool=async(name,args)=>{
  const result=await client.callTool({name,arguments:args},undefined,{timeout:60000});
  assert.ok(!result.isError,result.content[0]?.text);
  return result.structuredContent;
};
const mask=page.locator('.live-reveal');
const revision=r=>page.getByText(r.revision.slice(0,8),{exact:false}).waitFor({timeout:12000});
try{
  const {sessionId,url,revision:baseRevision}=await tool('canvas_start',{title:'订单配送'});
  await page.goto(url);
  await page.getByText('实时连接').waitFor();
  const graph={...main,nodes:[...main.nodes,{id:'delivery',label:'配送员',detail:'取货并配送',drawing:'person'}],
    edges:[...main.edges,{from:'inventory',to:'delivery',label:'确认出库'}]};
  const first=await tool('diagram_create',{sessionId,baseRevision,...graph});
  await revision(first);
  await mask.waitFor({timeout:1500});
  await mask.waitFor({state:'detached',timeout:6500});
  const next=await tool('canvas_edit',{sessionId,extend:{anchorLabel:'配送服务',newLabel:'人工复核',side:'below'}});
  await revision(next);
  await mask.waitFor({timeout:1200});
  await mask.waitFor({state:'detached',timeout:3000});
  const read=await tool('canvas_read',{sessionId});
  assert.equal(read.revision,next.revision);
  assert.equal(writes.length,0);
  await page.reload();
  await revision(next);
  assert.equal(await mask.count(),0);
  const third=await tool('canvas_edit',{sessionId,extend:{anchorLabel:'人工复核',newLabel:'客服回访',side:'right'}});
  await revision(third);
  await mask.waitFor({timeout:1200});
  await page.locator('label:has([data-testid=toolbar-rectangle])').click();
  assert.equal(await mask.count(),0);
  const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/live')&&r.ok(),{timeout:4500});
  await page.mouse.move(365,570);await page.mouse.down();await page.mouse.move(500,635,{steps:6});await page.mouse.up();
  const {snapshot}=await (await saved).json();
  assert.ok(snapshot.scene.elements.some(e=>e.type==='rectangle'&&!e.id.startsWith('mcp-')));
  assert.ok(snapshot.scene.elements.some(e=>e.text==='客服回访'));
  await page.emulateMedia({reducedMotion:'reduce'});
  const last=await tool('canvas_edit',{sessionId,extend:{anchorLabel:'客服回访',newLabel:'归档',side:'right'}});
  await revision(last);
  assert.equal(await mask.count(),0);
  assert.deepEqual(errors,[]);
  const art=await tool('canvas_start',{title:'Freeform'});
  const section={title:'Chart',elements:[
    {id:'tile',type:'rectangle',x:80,y:30,width:200,height:130,label:{text:'Baseline'}},
    {id:'plot',type:'line',x:90,y:150,points:[[0,0],[60,-12],[100,-35]]},
    {id:'note',type:'text',x:80,y:180,text:'Test',fontFamily:2}
  ]};
  const live={sessionId:art.sessionId,baseRevision:art.revision};
  const create=async args=>client.callTool({name:'scene_create',arguments:{...section,...args}});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('about:blank');
  await page.goto(art.url);
  await revision(art);
  const published=await create(live);
  assert.ok(!published.isError,published.content[0].text);
  const result=JSON.parse(published.content[0].text);
  assert.deepEqual(result.quality.fallbackFontIds,[2]);
  await revision(result);
  await mask.waitFor({timeout:1000});
  await page.keyboard.press('Escape');
  assert.equal(await mask.count(),0);
  const exported=await client.callTool({name:'diagram_export',arguments:{revision:result.revision}});
  const initial=JSON.parse(exported.content[0].text);
  const independent=JSON.parse((await create({})).content[0].text).scene;
  const geometry=scene=>scene.elements.map(({type,x,y,width,height,text,points})=>({type,x,y,width,height,text,points}));
  assert.deepEqual(geometry(initial),geometry(independent));
  const conflict=await create(live);
  assert.equal(JSON.parse(conflict.content[0].text).code,'revision-conflict');
  const more=JSON.parse((await create({...live,baseRevision:result.revision})).content[0].text);
  const current=await tool('canvas_read',{sessionId:art.sessionId});
  assert.equal(current.revision,more.revision);
  assert.deepEqual(current.scene.elements.slice(0,initial.elements.length),initial.elements);
  assert.equal(current.scene.elements.length,initial.elements.length*2);
  const ids=new Set(current.scene.elements.map(e=>e.id));
  assert.equal(ids.size,current.scene.elements.length);
  assert.ok(current.scene.elements.filter(e=>e.containerId).every(e=>ids.has(e.containerId)));
  const png=await client.callTool({name:'diagram_export',arguments:{revision:more.revision,format:'png'}});
  assert.ok(png.content[1].data.startsWith('iVBOR'));
  const withIcon=await tool('canvas_edit',{sessionId:live.sessionId,baseRevision:more.revision,
    add:[{id:'storage',type:'library',name:'Amazon S3',x:650,y:400,width:76,height:76}]});
  const withIconRead=await tool('canvas_read',{sessionId:live.sessionId,includeScene:true});
  assert.equal(withIconRead.revision,withIcon.revision);
  assert.ok(withIconRead.scene.elements.length>current.scene.elements.length+1);
  assert.deepEqual(withIconRead.scene.elements.slice(0,current.scene.elements.length),current.scene.elements);
  assert.deepEqual(errors,[]);
  console.log('Passed: graph and artwork, live edits, motion interruption, reduced motion, geometry parity, stale writes, repeated IDs, exports.');
}finally{await browser.close();await client.close()}
