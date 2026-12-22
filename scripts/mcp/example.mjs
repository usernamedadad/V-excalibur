// Architecture of the two generation entry points. The client supplies facts
// from the route, useNativeExcalidrawGeneration, graphRecords and replay.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const directory = resolve(process.argv[2] || 'output/mcp/example');
await mkdir(directory,{recursive:true});
const client = new Client({name:'architecture-example',version:'1'});
await client.connect(new StdioClientTransport({
  command:process.execPath, args:process.argv[3] ? [resolve(process.argv[3])] : ['--import','tsx','scripts/mcp/server.ts'],
  env:{...process.env,MCP_BENCHMARK_MODE:'1',MCP_OPEN_BROWSER:'0',MCP_EXPORT_DIR:directory},
}));
async function call(name,args) {
  const result=await client.callTool({name:'diagram_'+name,arguments:args});
  if(result.isError) throw Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}
try {
  const graph={
    title:'V-Excalibur  /  Two paths to an editable drawing',
    nodes:[
      {id:'web',label:'Web canvas',role:'Web application',detail:'Natural language'},
      {id:'stream',label:'Scene stream',role:'Language model',detail:'Model + library catalog'},
      {id:'agent',label:'Coding agent',role:'AI agent',detail:'Codebase context'},
      {id:'mcp',label:'Local MCP',role:'Workflow engine',detail:'Graph + ELK layout'},
      {id:'native',label:'Native renderer',role:'Image asset',detail:'Artwork, type & routing',emphasis:'focus'},
      {id:'editor',label:'Excalidraw',role:'Desktop client',detail:'Editable canvas'},
      {id:'export',label:'Local export',role:'File download',detail:'PNG, HTML, .excalidraw'},
    ],
    edges:[
      {from:'web',to:'stream',label:'prompt'},
      {from:'stream',to:'native',label:'SSE'},
      {from:'agent',to:'mcp',label:'paths',emphasis:'focus'},
      {from:'mcp',to:'native',label:'records',emphasis:'focus'},
      {from:'native',to:'editor'},
      {from:'native',to:'export',emphasis:'focus'},
    ],
  };
  const {revision,quality,layouts}=await call('create',graph);
  console.log(layouts,quality.restored);
  for (const format of ['png','excalidraw','json','html']) {
    const steps=format==='html' ? [
      {from:'agent',to:'export',title:'Agent → local files'},
      {from:'web',to:'editor',title:'Prompt → canvas'},
    ] : undefined;
    await call('export',{revision,format,basename:'architecture',steps});
  }
} finally {await client.close();}
