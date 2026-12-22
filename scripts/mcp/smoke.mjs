import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { strict as assert } from 'node:assert';
import { mkdtemp,unlink,rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
const directory=await mkdtemp(join(tmpdir(),'v-excalibur-'));
const file=join(directory,'demo.html');
const client = new Client({name:'local-check',version:'1'});
await client.connect(new StdioClientTransport({command: process.execPath,env:{...process.env,MCP_BENCHMARK_MODE:'1',MCP_OPEN_BROWSER:'0',MCP_EXPORT_DIR:directory},args:process.argv[2] ? [process.argv[2]] : ['--import','tsx','scripts/mcp/server.ts']}));
try {
const {tools}=await client.listTools();
console.log(tools.map(t=>t.name));
assert.equal(tools.length,process.env.MCP_LEGACY_TOOLS==='1'?17:12);
for(const alias of ['diagram_view','diagram_from_paths','canvas_add','canvas_extend','scene_apply']){
  assert.equal(tools.some(t=>t.name===alias),process.env.MCP_LEGACY_TOOLS==='1');
}
// Some function-calling providers reject tuple schemas with an array of items.
for (const tool of tools) {
  JSON.stringify(tool.inputSchema, (key, value) => {
    if (key === 'items') assert.ok(!Array.isArray(value), tool.name);
    return value;
  });
}
const free=await client.callTool({name:'scene_create',arguments:{title:'Sketch',elements:[
  {id:'disk',type:'ellipse',x:22,y:24,width:80,height:80,backgroundColor:'#ffe095'},
  {id:'caption',type:'text',x:26,y:118,text:'Sun',fontSize:20}
]}});
assert.ok(!free.isError);
assert.equal(JSON.parse(free.content[0].text).scene.elements.length,2);
assert.equal(free.content[1].type,'image');
const unresolved=await client.callTool({name:'diagram_create',arguments:{style:'cards',
  nodes:[{id:'x',label:'Volunteers',role:'Local coordinators'}],edges:[]}});
assert.deepEqual(JSON.parse(unresolved.content[0].text).layouts[0].unresolvedRoles,['x']);
for(const name of ['scene_inspect','scene_review','scene_search','diagram_create','diagram_revise','diagram_trace','diagram_export']) assert.ok(tools.some(tool=>tool.name===name),name);
const test=async(name,args)=>{
 const res=await client.callTool({name:name.startsWith('diagram_') ? name : 'scene_'+name,arguments:args});
 if(res.isError)throw Error(res.content[0].text.slice(0,140));
 if (args.preview || ['diagram_create','diagram_revise','diagram_trace'].includes(name)) assert.ok(res.content[1]?.data.startsWith('iVBOR'));
 return JSON.parse(res.content[0].text)
};
await assert.rejects(test('diagram_create',{paths:[['a','b']],nodes:[],edges:[]}));
const original={type:'excalidraw',elements:[{id:'a',type:'rectangle',x:100},{id:'b',type:'text',locked:true,text:'old'}]};
const candidate=structuredClone(original);candidate.elements[0].x=200;candidate.elements[1].text='new';
let x=await test('review',{original,candidate});assert.deepEqual(x.suggested,['a']);
let applied=await test('review',{original,candidate,accept:x.suggested});
assert.deepEqual((await test('review',{original,candidate,accept:[]})).elements,original.elements);
if(process.env.MCP_LEGACY_TOOLS==='1')
  assert.deepEqual(await test('apply',{original,candidate,accept:x.suggested}),applied);
assert.equal(applied.elements[0].x,200);assert.equal(applied.elements[1].text,'old');
assert.equal((await test('inspect',{scene:applied})).metrics.dangling,0);
assert.equal((await test('search',{query:'入口 K8s',preview:true}))[0].name,'Kubernetes Ingress');
const paths = await test('diagram_create',{paths:[['Mobile app','Catalog','PostgreSQL'],['Mobile app','Catalog','Object storage']],
 symbols:[{node:'Catalog',role:'Search engine'}]});
assert.equal(paths.graph.nodes.length,4);
if(process.env.MCP_LEGACY_TOOLS==='1'){
  const old=await test('diagram_from_paths',{paths:[['A','B']]});
  assert.deepEqual((await test('diagram_view',{revision:old.revision})).graph,old.graph);
}
assert.equal(paths.layouts.length,2);
assert.equal(paths.graph.direction,paths.layouts[0].direction);
const patch=await test('diagram_revise',{revision:paths.revision,upsert:[{id:'n2',detail:'Find products',emphasis:'focus'}]});
assert.equal(patch.graph.nodes[1].role,'Search engine');
assert.equal(patch.graph.nodes[1].label,'Catalog');
const saved=await test('diagram_export',{revision:patch.revision,format:'json'});
assert.deepEqual((await test('diagram_create',saved)).graph,patch.graph);
assert.equal(paths.quality.metrics.bound,3);
assert.equal(paths.assets[1].drawing,'search');
await assert.rejects(test('diagram_create',{paths:[['A','B']],symbols:[{node:'C',role:'Monitoring'}]}));
const hand=await test('diagram_create',{nodes:[
  {id:'A',label:'Input',drawing:[{type:'line',x:10,y:10,points:[[0,0],[75,0]]}]},
  {id:'B',label:'Storage',drawing:'database'}],edges:[{from:'A',to:'B',label:'save'}],
  sections:[{title:'Source',rows:[['A']]},{title:'State',rows:[['B']]}]});
assert.deepEqual(hand.layouts[0].missingLabels,[]);
const drawing=await test('diagram_export',{revision:hand.revision});
assert.ok(drawing.elements.some(e=>e.type==='line'&&e.groupIds.includes('nc-subject-n0')));
assert.ok(drawing.elements.some(e=>e.type==='ellipse'&&e.groupIds.includes('nc-subject-n1')));
assert.ok(drawing.elements.some(e=>e.type==='arrow'&&e.endBinding.elementId==='nc-n1'));
await assert.rejects(test('diagram_create',{...hand.graph,sections:[{title:'Bad',rows:[['A','A']]}]}));
await assert.rejects(test('diagram_create',{nodes:[{id:'A',label:'Invalid',drawing:[
  {type:'line',x:0,y:0,points:[[0,0],[110,0]]}]}],edges:[]}));
const trimmed=await test('diagram_revise',{revision:hand.revision,remove:['A']});
assert.equal(trimmed.graph.sections.length,1);
const classic=await test('diagram_create',{paths:[['A','B']],style:'cards'});
assert.equal(classic.quality.restored.bound,1);
const draft = await test('diagram_create',{title:'Build',nodes:[
  {id:'code',label:'GitHub'},{id:'job',label:'Build',asset:'none'},{id:'store',label:'Redis'}],
  edges:[{from:'code',to:'job',label:'push'},{from:'job',to:'store'}]});
assert.equal(draft.quality.metrics.bound,2);
assert.ok(draft.quality.metrics.libraryInstances>0);
const rev = await test('diagram_revise',{revision:draft.revision,remove:['store']});
assert.equal(rev.quality.metrics.bound,1);
assert.equal((await test('diagram_trace',{revision:draft.revision})).graph.nodes.length,3);
const data=await test('diagram_export',{revision:draft.revision});
assert.equal(data.type,'excalidraw');
assert.ok(data.elements.length>5);
const revision=draft.revision;
assert.deepEqual((await test('diagram_trace',{revision,from:'store',upstream:true})).nodes,['store','job','code']);
await assert.rejects(test('diagram_trace',{revision,from:'store',to:'code'}));
const options={revision,basename:'demo',format:'html',steps:[{from:'job',to:'store',title:'Cache <script>bad()</script>'}]};
await test('diagram_export',options);
await assert.rejects(test('diagram_export',options));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL || (process.platform==='win32'?'msedge':undefined)});
try {
 const page=await browser.newPage();
 await page.context().setOffline(true);
 await page.goto(pathToFileURL(file).href);
 assert.equal(await page.locator('script').count(),1);
 const current=()=>page.locator('img:visible').getAttribute('src');
 const initial=await current();
 await page.keyboard.press('ArrowRight');
 assert.notEqual(await current(),initial);
 assert.equal(await page.locator('#png').getAttribute('href'),await current());
 const native=await page.locator('a').first().getAttribute('href');
 assert.deepEqual(JSON.parse(Buffer.from(native.split(',')[1],'base64').toString()),data);
 await page.keyboard.press('ArrowLeft');
 assert.equal(await current(),initial);
} finally {await browser.close();}
const res=await client.callTool({name:'diagram_create',arguments:{nodes:[{id:'x',label:'a'}],edges:[{from:'x',to:'z'}]}});
assert.ok(res.isError);
console.log('Native MCP round trip passed.');
} finally {await client.close();await unlink(file).catch(()=>{});await rmdir(directory);}
