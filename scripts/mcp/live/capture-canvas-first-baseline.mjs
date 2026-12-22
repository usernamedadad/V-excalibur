
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';

const path=process.env.QA_BASELINE_ENTRY || 'output/qa-baseline145/package/scripts/mcp/server.mjs';
const fixtures = [
  ['graph','diagram_create','historical-picker.json'],
  ['artwork','scene_create','historical-optimizer.json'],
];
const client=new Client({name:'canvas-first-baseline',version:'1'});
await client.connect(new StdioClientTransport({command:process.execPath,args:[resolve(path)],stderr:'pipe',env:{...process.env,MCP_OPEN_BROWSER:'0'}}));
function parse(r){assert.ok(!r.isError,r.content?.[0]?.text);return r.structuredContent??JSON.parse(r.content[0].text);}
async function call(name,args){return parse(await client.callTool({name,arguments:args},undefined,{timeout:120000}));}
try{
 const out={version:client.getServerVersion(),scenes:{}};
 assert.equal(out.version.version,'1.4.5');
 for(const [name,tool,file] of fixtures){
  const spec=JSON.parse(await readFile(new URL('./fixtures/'+file,import.meta.url),'utf8'));
  const start=await call('canvas_start',{title:spec.title.slice(0,100)});
  const created=await call(tool,{...spec,sessionId:start.sessionId,baseRevision:start.revision});
  const read=await call('canvas_read',{sessionId:start.sessionId,includeScene:true});
  assert.equal(read.revision,created.revision);
  assert.ok(read.scene.elements.length>2);
  out.scenes[name]=read.scene;
  console.log(name,read.scene.elements.length,'native elements');
 }
 await mkdir('output/qa-baseline145',{recursive:true});
 await writeFile('output/qa-baseline145/reference.json',JSON.stringify(out));
 console.log('Baseline 1.4.5 captured using real stdio; historical inputs; no model calls.');
}finally{await client.close();}
