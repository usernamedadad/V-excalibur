// Opt-in, one Qwen tool call per public input. Never execute arbitrary model tools.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {join} from 'node:path';

const [file,server,tag,...names]=process.argv.slice(2);
if(!file||!server||!tag||!names.length||![tag,...names].every(x=>/^[a-z0-9-]+$/i.test(x)))
  throw Error('Expected cases.json server.mjs new-tag name ...');
const config=parseEnv(await readFile('.env.local','utf8').catch(()=>''));
const localKey=config.LLM_BASE_URL?.startsWith('https://dashscope.aliyuncs.com/')?config.LLM_API_KEY:undefined;
const key=config.DASHSCOPE_API_KEY||localKey||process.env.DASHSCOPE_API_KEY;
if(!key)throw Error('Missing DASHSCOPE_API_KEY');
const cases=JSON.parse(await readFile(file,'utf8'));
const dir=join('output/benchmark',tag);
await mkdir(dir,{recursive:true});
const client=new Client({name:'drawing-eval',version:'1'});
await client.connect(new StdioClientTransport({command:process.execPath,args:[server],stderr:'pipe',env:{MCP_BENCHMARK_MODE:'1',MCP_OPEN_BROWSER:'0',...(process.env.CHROME_CHANNEL?{CHROME_CHANNEL:process.env.CHROME_CHANNEL}:{})}}));
try{
  const tools=(await client.listTools()).tools;
  for(const name of names){
    const test=cases.find(x=>x.name===name);
    const free=process.env.DIAGRAM_TOOL==='scene_create';
    const tool=tools.find(t=>t.name===(free?'scene_create':'diagram_create'));
    const instruction=free?
      'Return only JSON arguments for scene_create. Draw actual views and illustrations, not a graph of screens or the project tasks. Use consistent anchors, short captions, generous spacing. Use only native shapes, no markdown. Give all shapes x,y,id,type. Use hex colors. Every line needs points starting at [0,0]. Keep under 140 elements.':
      'Return only JSON arguments for diagram_create. Use sketch for sections or drawings. Cards cannot use sections, drawings or side ports. Omit direction for automatic comparison. Keep the main idea easy to follow. Draw the subject, omit editorial tasks.';
    const prefix=join(dir,name);
    await writeFile(prefix+'.request.json',JSON.stringify(test),{flag:'wx'});
    const response=await fetch('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(240000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model:'qwen4-max',stream:true,enable_thinking:true,reasoning_effort:'low',
        max_tokens:24000,messages:[{role:'system',content:instruction+' Tool schema: '+JSON.stringify(tool.inputSchema)},{role:'user',content:test.prompt}]})
    });
    if(!response.ok){console.error(name,response.status,(await response.json()).error?.message?.slice(0,230));process.exitCode=1;continue;}
    const chunks=(await response.text()).split('\n').filter(line=>line.startsWith('data:')&&!line.includes('[DONE]'))
      .map(line=>JSON.parse(line.slice(5)));
    const call={name:tool.name,arguments:chunks.map(c=>c.choices?.[0]?.delta?.content??'').join('').trim().replace(/^```(?:json)?|```$/g,'')};
    const data=chunks[0];
    if(chunks.some(c=>c.choices?.[0]?.finish_reason==='length')){console.error(name,'truncated');process.exitCode=1;continue;}
    if(!call.arguments){console.error(name,'no tool call');process.exitCode=1;continue;}
    await writeFile(prefix+'.graph.json',call.arguments);
    let args;
    try{args=JSON.parse(call.arguments);}catch{console.error(name,'invalid JSON');process.exitCode=1;continue;}
    const result=await client.callTool({name:tool.name,arguments:args});
    await writeFile(prefix+'.result.json',result.content[0].text);
    const image=result.content.find(x=>x.type==='image');
    if(!image||result.isError){console.error(name,'no image');process.exitCode=1;continue;}
    await writeFile(prefix+'.png',Buffer.from(image.data,'base64'));
    console.log(name,data.model,tool.name);
  }
}finally{await client.close();}
