// Public drawing requests, interpreted as Excalidraw diagrams. No model key.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

const node=(id,label,drawing,detail)=>({id,label,drawing,detail});
const edge=(from,to,label,kind,emphasis)=>({from,to,label,kind,emphasis});
const section=(title,...rows)=>({title,rows});
const examples={
  // https://github.com/Fall1ar/Omni/issues/6
  omni:{
    title:'Omni  /  Inside a local plugin call',
    nodes:[
      node('ui','Desktop UI','browser','HTML · CSS · JS'),
      node('theme','Themes','folder','Classic / Studio'),
      node('core','Tauri core','gear','Rust'),
      node('dir','Plugin directory','folder','plugins/'),
      node('worker','Python worker','terminal','Child · stdin / stdout'),
      node('sdk','Python SDK','document','omni_sdk/bridge.py'),
      node('hub','Omni Hub','cloud','Separate service'),
    ],
    sections:[section('Desktop',['theme'],['ui']),section('Local runtime',['dir'],['core']),
      section('Plugin process',['sdk'],['worker']),section('Outside the call',['hub'])],
    edges:[edge('theme','ui','layout'),edge('core','dir','discover'),edge('ui','core','invoke','both','focus'),
      edge('core','worker','JSON lines','both','focus'),edge('worker','sdk','uses')],
  },
  // https://github.com/pavanvamsi3/triage4s/issues/70
  triage:{
    title:'triage4s  /  From issues to validated results',
    nodes:[
      node('browser','Browser','browser'),node('main','Main','server','Local HTTP'),
      node('run','RunService','gear'),node('github','GitHubSource','cloud','Live issues'),
      node('snap','SnapshotStore','database','Saved issues'),
      node('task','Triage','folder'),node('client','LLMClient','terminal','LLM4S'),
      node('model','OpenAI','model'),node('valid','Validation','check'),
    ],
    sections:[section('Demo',['browser','main','run'],['github','snap']),
      section('Core',['task','client'],['valid']),section('Provider',['model'])],
    edges:[edge('browser','main'),edge('main','run'),{...edge('run','github',undefined,'both'),fromSide:'bottom',toSide:'top'},
      edge('run','snap',undefined,'both'),edge('run','task','issues',undefined,'focus'),
      edge('task','client'),edge('client','model',undefined,'both'),edge('client','valid','response'),
      {...edge('valid','run','checked','event'),fromSide:'left',toSide:'right'}],
  },
  // https://github.com/TheVicky1/Safai_OS/issues/150
  safai:{
    title:'SafaiOS  /  从街头上报到清理验收',
    nodes:[
      node('draft','市民拍照','phone','创建草稿'), node('model','E002 识别','search','检测垃圾'),
      node('submit','提交工单','document','FastAPI'),node('duplicate','重复提示','decision','仅提示，不自动删除'),
      node('dispatch','调度中心','server','分配任务'),
      node('driver','司机清运',[
        {type:'rectangle',x:2,y:13,width:58,height:43,backgroundColor:'#9de0c8'},
        {type:'line',x:60,y:25,points:[[0,0],[20,0],[34,17],[34,31],[0,31],[0,0]],backgroundColor:'#ffd16c'},
        {type:'rectangle',x:65,y:30,width:12,height:10,backgroundColor:'#ffffff'},
        ...[14,66].flatMap(x=>[{type:'ellipse',x,y:47,width:20,height:20,backgroundColor:'#283b50'},
          {type:'ellipse',x:x+6,y:53,width:8,height:8,backgroundColor:'#ffffff'}]),
        {type:'line',x:20,y:33,points:[[0,0],[7,8],[23,-10]],strokeWidth:4},
      ],'上传现场凭证'),node('review','市民验收','person','对比前后照片'),
      node('admin','管理员复核','clock','超时升级'),node('ledger','奖励账本','database','PostgreSQL'),
      node('wallet','市民钱包','coins','积分仅发一次'),
    ],
    sections:[section('01   上报',['draft','model'],['duplicate','submit']),
      section('02   清运与核验',['dispatch','driver'],['review','admin']),
      section('03   结算',['wallet'],['ledger'])],
    edges:[edge('draft','model'),edge('model','submit'),edge('submit','duplicate'),
      edge('submit','dispatch'),edge('dispatch','driver'),edge('driver','review'),
      edge('review','admin','7 天','event'),{...edge('review','ledger','市民通过'),fromSide:'bottom',toSide:'bottom'},edge('admin','ledger','复核通过'),
      edge('ledger','wallet',undefined,undefined,'focus')],
  },
};
const directory=resolve(process.argv[2]||'output/mcp/gallery');
await mkdir(directory,{recursive:true});
const client=new Client({name:'gallery',version:'1'});
await client.connect(new StdioClientTransport({command:process.execPath,
  args:process.argv[3]?[resolve(process.argv[3])]:['--import','tsx','scripts/mcp/server.ts'],
  env:{...process.env,MCP_BENCHMARK_MODE:'1',MCP_OPEN_BROWSER:'0',MCP_EXPORT_DIR:directory}}));
async function call(name,args){
  const result=await client.callTool({name:'diagram_'+name,arguments:args});
  if(result.isError)throw Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}
try{
  for(const [basename,graph] of Object.entries(examples)){
    const {revision,layouts,quality}=await call('create',graph);
    console.log(basename,layouts,quality.restored.bound);
    for(const format of ['png','excalidraw','json'])await call('export',{revision,basename,format});
  }
}finally{await client.close();}
