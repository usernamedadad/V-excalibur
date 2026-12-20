import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {strict as assert} from 'node:assert';
const c=new Client({name:'native-follow-up-e2e',version:'1'});
await c.connect(new StdioClientTransport({command:process.execPath,args:process.env.VX_E2E_SERVER?[process.env.VX_E2E_SERVER]:['--import','tsx','scripts/mcp/server.ts'],env:{...process.env},stderr:'pipe'}));
const call=(name,arguments_)=>c.callTool({name,arguments:arguments_},undefined,{timeout:70000});
const tool=async(n,d)=>{const r=await call(n,d);assert.ok(!r.isError,r.content[0]?.text);return r.structuredContent};
try {
 assert.ok((await c.listTools()).tools.some(t=>t.name==='canvas_edit'));
 const st=await tool('canvas_start',{title:'Native follow-up'});
 const isolated=await tool('canvas_start',{title:'Separate test'});
 const s={sessionId:st.sessionId};
 const paths=[['Shop','API'],['Admin','API']];
 for(const invalid of [{...s,paths},{baseRevision:st.revision,paths},{paths,attach:[]}]){
   assert.ok((await call('diagram_create',invalid)).isError);
 }
 const first=await call('diagram_create',{...s,baseRevision:st.revision,style:'cards',nodes:[{id:'store',label:'Store',detail:'Inventory ledger'}],edges:[]});
 assert.ok(!first.isError,first.content[0].text);
 assert.match(first.content[0].text,/If this covers the latest request/);
 const add=first.structuredContent;
 assert.deepEqual(add.layout.missingLabels,[]);
 const query=await tool('canvas_read',{...s,query:'Store'});
 assert.equal(query.nodes[0].label,'Store');
 assert.deepEqual(add.batch,{labels:['Store'],edgeCount:0});
 for(const side of ['right','below']){
   const r=await call('canvas_edit',{...s,extend:{anchorLabel:'Store',newLabel:'Store',side}});
   assert.ok(r.isError);
   const e=JSON.parse(r.content[0].text);
   assert.equal(e.code,'new-label-exists');assert.equal(e.retryable,false);assert.equal(e.revision,add.revision);
   assert.match(e.message,/Do not retry with another direction or anchor/);
 }
 assert.equal((await tool('canvas_read',s)).revision,add.revision);
 for(const invalid of [{remove:['store']},{extend:{anchorLabel:'Store',newLabel:'Invalid'},add:[{}]}]){
   assert.ok((await call('canvas_edit',{...s,...invalid})).isError);
 }
 assert.equal((await tool('canvas_read',s)).revision,add.revision);
 const next=await tool('canvas_edit',{...s,extend:{anchorLabel:'Store',newLabel:'Checkout',side:'right'}});
 assert.notEqual(next.revision,add.revision);
 assert.equal((await tool('canvas_read',{sessionId:isolated.sessionId})).scene.elements.length,0);
 const separate={sessionId:isolated.sessionId};
 const primary=await tool('diagram_create',{...separate,baseRevision:isolated.revision,nodes:[{id:'main',label:'Main'}],edges:[]});
 const branch=await tool('diagram_create',{...separate,baseRevision:primary.revision,nodes:[{id:'branch',label:'Branch'}],edges:[],attach:[{from:primary.anchors[0].elementId,to:'branch'}]});
 assert.deepEqual(branch.batch,{labels:['Branch'],edgeCount:1});

 const livePaths=await tool('diagram_create',{...separate,baseRevision:branch.revision,paths});
 assert.deepEqual(livePaths.batch,{labels:['Shop','API','Admin'],edgeCount:2});
 if(process.env.MCP_LEGACY_TOOLS==='1'){
   const old=await tool('canvas_add',{...s,baseRevision:next.revision,graph:{style:'cards',nodes:[{id:'old',label:'Legacy'}],edges:[]}});
   const extended=await tool('canvas_extend',{...s,anchorLabel:'Legacy',newLabel:'Compatible'});
   assert.equal(extended.baseRevision,old.revision);
 }
 console.log('PASS tool results, no mutation on duplicate, legitimate extension and separate branch');
}finally{await c.close();}
