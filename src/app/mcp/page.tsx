'use client';

import DemoVideo from '@/components/DemoVideo';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight,Check,Copy,Download,Pencil} from 'lucide-react';
import AppShell from '@/components/AppShell';
import {useLanguage} from '@/components/LanguageProvider';
import {useTemplateProject} from '@/components/workbench/useTemplateProject';
import {mcpVersion} from '../../../scripts/mcp/version';
import './mcp.css';

const clients=['Codex','Claude Code','Cursor','Antigravity'];
const chapters=[0,7,18,24];
const archive='/downloads/v-excalibur-mcp-'+mcpVersion+'.tgz';
function Snippet({text,en,prompt=false}:{text:string;en:boolean;prompt?:boolean}){
  const [status,setStatus]=useState<'ready'|'done'|'manual'>('ready');
  useEffect(()=>{
    if(status==='ready')return;
    const timer=setTimeout(()=>setStatus('ready'),2400);
    return ()=>clearTimeout(timer);
  },[status]);
  return <div className={prompt?"mcp-snippet mcp-prompt":"mcp-snippet"}><pre><code>{text}</code></pre>
    <button type="button" aria-live="polite" onClick={async()=>{
      try{await navigator.clipboard.writeText(text);setStatus('done');}catch{setStatus('manual');}
    }}>{status==='done'?<Check size={15}/>:<Copy size={15}/>}
      {status==='ready'?(prompt?(en?'Copy prompt':'复制提示词'):(en?'Copy':'复制')):status==='done'?(en?'Copied':'已复制'):(en?'Select text to copy':'请手动复制')}</button>
  </div>;
}

export default function McpPage(){
  const en=useLanguage().locale==='en';
  const [client,setClient]=useState(clients[0]);
  const [format,setFormat]=useState(0);
  const url='https://v-excalibur.top'+archive;
  const {open,opening}=useTemplateProject(en);
  const player=useRef<HTMLVideoElement>(null);
  const [chapter,setChapter]=useState(0);
  const labels=en?['Open the canvas','Explore the guide','Draw by hand','Continue with the agent']:['打开画布','查看算法指南','手动添加节点','Agent 接着画'];
  useEffect(()=>{
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)void player.current?.play().catch(()=>{});
  },[]);
  const prompt=en
    ? `Set up V-Excalibur MCP in this project using stdio. Run npx -y ${url} as the server. Preserve existing settings and ask before making global changes. Verify the connection by opening a live canvas and send me its local link. Tell me if I need to reconnect.`
    : `请在当前项目中接入 V-Excalibur MCP，使用 stdio，启动命令为 npx -y ${url} 。保留已有配置，如果只能全局安装请先询问我。连接后打开实时画布，把本地链接发给我。需要我重启客户端时请告诉我。`;
  const json=client==='Cursor'||client==='Antigravity';
  const server={command:'npx',args:['-y',url]};
  const command=json?JSON.stringify({mcpServers:{'v-excalibur':server}},null,2)
    :client==='Codex'?'codex mcp add v-excalibur -- npx -y '+url
    :'claude mcp add --scope project v-excalibur -- npx -y '+url;
  const config=format===0?JSON.stringify({mcpServers:{'v-excalibur':{command:'v-excalibur-mcp',args:[]}}},null,2):
    '[mcp_servers.v-excalibur]\ncommand = "v-excalibur-mcp"';
  return <AppShell title="V-Excalibur MCP"><article className="mcp-page">
    <header className="mcp-heading">
      <div><h1>V-Excalibur MCP</h1>
      <p>{en?'Draw with your coding agent on a shared Excalidraw canvas.':'和编程 Agent 共用一张 Excalidraw 画布。'}</p></div>
      <a href="#install">{en?'Set up MCP':'接入 MCP'} <Download size={16}/></a>
    </header>
    <figure className="mcp-film">
      <DemoVideo film="mcp" en={en} ref={player} muted preload="metadata"
        onTimeUpdate={e=>setChapter(e.currentTarget.currentTime>=34?-1:chapters.findLastIndex(t=>e.currentTarget.currentTime>=t))}/>
      <figcaption>{labels.map((label,i)=><button key={label} aria-pressed={chapter===i} onClick={()=>{
        const video=player.current;if(!video)return;
        video.currentTime=chapters[i];void video.play().catch(()=>{});
      }}><time>0:{String(Math.floor(chapters[i])).padStart(2,'0')}</time>{label}</button>)}</figcaption>
    </figure>
    <aside className="mcp-files">
      <small>{en?'Live canvas · Local session':'实时画布 · 本地会话'}</small>
      <button disabled={!!opening} onClick={()=>void open('mcp-optim')}><Pencil size={15}/>{en?'Open the original guide':'打开演示所用的指南原稿'}</button>
    </aside>
    <section className="mcp-setup" id="install">
      <h2>{en?'Connect your agent':'接入你的编程工具'}</h2>
      <p>{en?'Requires Node.js 22 or 24, npm and a client with local stdio support. Drawing runs locally with no extra model key.':'需要 Node.js 22 或 24、npm 和支持本地 stdio 的客户端。绘图在本机完成，无需另配模型密钥。'}</p>
      <h3>{en?'Send this to your agent':'把这段话发给 Agent'}</h3>
      <Snippet text={prompt} en={en} prompt/>
      <h3>{en?'Or configure your client manually':'或手动配置客户端'}</h3>
      <div className="mcp-formats">{clients.map(name=><button key={name} aria-pressed={client===name} onClick={()=>setClient(name)}>{name}</button>)}</div>
      <p>{json ? (client==='Cursor'?'.cursor/mcp.json':'MCP · mcp_config.json')+(en?' · Merge this entry into your existing configuration.':' · 将服务条目合并到已有配置中。')
        :client==='Codex'?(en?'Terminal · User configuration':'终端执行 · 用户级配置'):(en?'Run in the project root · Project configuration':'在项目根目录执行 · 项目级配置')}</p>
      <Snippet key={client} en={en} text={command}/>
      <p>{en?'Reconnect and ask for a diagram. Open the canvas link and keep the editor visible. Drawing begins when it is ready. If the client stops after sharing the link, say you have opened it.':'重新连接客户端，直接说想画什么。打开画布链接并保持编辑器可见，就绪后开始绘图。如果客户端发出链接后停住，告诉它你已打开。'}</p>
    </section>
    <details id="manual" className="mcp-manual">
    <summary>{en?'Manual setup and test prompt':'手动安装、浏览器配置与文件导出'}</summary>
    <section className="mcp-install">
      <aside>
        <h2>{en?'Connect your agent':'本地安装'}</h2>
        <p>{en?'Use a local MCP client with stdio support. Rendering runs on this device and needs no additional model key.':'使用支持本地 stdio 的 MCP 客户端。绘图在本机完成，无需为 MCP 另配模型密钥。'}</p>
        <a href={archive} download><Download size={15}/>{en?'Server package':'下载安装包'}</a>
      </aside>
      <ol>
        <li><h3>{en?'Install on the agent’s machine':'在代理所在的电脑上安装'}</h3>
          <p>{en?'Use Node.js 22 or 24 with npm. Run this in a terminal. On Windows the renderer uses Edge by default.':'准备 Node.js 22 或 24 和 npm，在终端运行以下命令。Windows 默认使用 Edge 渲染。'}</p>
          {url&&<Snippet text={'npm install -g "'+url+'"'} en={en}/>}
          <details><summary>{en?'Manual install and other browsers':'手动安装与其他浏览器'}</summary>
            <p>{en?'If you downloaded the package, run this from your downloads folder. Installation also fetches the browser driver.':'如果已下载压缩包，在下载目录运行以下命令。安装过程中还需联网获取浏览器驱动。'}</p>
            <Snippet text={'npm install -g .'+archive.slice(archive.lastIndexOf('/'))} en={en}/>
            <p>{en?'On macOS or Linux, install Chromium with the command below. To use an installed Chrome instead, set CHROME_CHANNEL to chrome in the server environment.':'macOS 或 Linux 可运行下方命令安装 Chromium。若使用已有的 Chrome，在客户端为此服务设置环境变量 CHROME_CHANNEL 为 chrome。'}</p>
            <Snippet text="npx --yes playwright-core@1.66.0 install chromium" en={en}/>
          </details>
        </li>
        <li><h3>{en?'Register the local server':'添加本地 MCP 服务'}</h3>
          <p>{en?'Select stdio and enter v-excalibur-mcp as the command. For file-based setup, merge the matching entry into your configuration.':'选择 stdio，启动命令填 v-excalibur-mcp。使用配置文件时，将下面对应格式的条目合并到现有配置中。'}</p>
          <div className="mcp-formats">{['JSON','TOML'].map((label,i)=><button key={label} onClick={()=>setFormat(i)} aria-pressed={format===i}>{label}</button>)}</div>
          <Snippet key={format} text={config} en={en}/>
          <details><summary>{en?'Saving a finished drawing':'如何保存完成的图？'}</summary>
            <p>{en?'Download the editable file from the canvas. For an explicit export of a completed version, MCP_EXPORT_DIR can point to an existing dedicated directory. Only new files are created.':'在画布中下载可编辑原稿。如需明确导出已完成的版本，可把 MCP_EXPORT_DIR 指向已有的专用文件夹；服务只会新建文件。'}</p>
          </details>
        </li>
        <li><h3>{en?'Try a request':'发起第一次绘图'}</h3>
          <p>{en?'Reconnect the client, open a project and send this request.':'重新连接客户端，在一个项目里发送这段话。'}</p>
          <Snippet en={en} text={en?'Draw how one request travels from the UI to storage in this project.':'画出这个项目里一次请求从页面到数据库的过程。'}/>
          <p>{en?'The agent may share code with its model. Save the editable file before closing your local session.':'编程助手可能会把代码发送给它使用的模型。关闭本地会话前，请先下载可编辑原稿。'}</p>
        </li>
      </ol>
    </section>
    </details>
    <Link className="mcp-guide" href="/docs#mcp">{en?'Read the guide':'查看使用指南'}<ArrowUpRight size={15}/></Link>
    <section className="mcp-story">
      <h2>{en?'From code to a design review':'从读代码到讲方案'}</h2>
      <dl>
        <div><dt>{en?'Map a request':'梳理调用关系'}</dt><dd>{en?'Ask your agent to follow one request through the project. V-Excalibur merges shared steps, places symbols and routes connectors.':'让 Agent 顺着项目代码追踪一次请求。V-Excalibur 把多条路径中共用的服务合并到一起，配上图标、排好位置、连好箭头。'}</dd></div>
        <div><dt>{en?'Edit together':'在原图上接着画'}</dt><dd>{en?'Change a button from “Pay now” to “Reserve”. Once the canvas saves, ask your agent to update the heading to match and add a note that no payment is due today.':'在原型上把「付款」改为「预约」。等画布保存后，告诉 Agent「按我刚改的按钮更新页头，再补一句今天不扣款」。它会读取你的修改，在原图上接着画。'}</dd></div>
        <div><dt>{en?'Explain one path':'讲清一条链路'}</dt><dd>{en?'Trace the callers of a service without moving the graph. This downloadable walkthrough shows a worked example.':'追踪某个服务的上游，不移动原图。下面的离线示例可以在浏览器里逐步查看。'} <a href="/downloads/architecture.html" download>{en?'Download walkthrough':'下载演示'} <Download size={14}/></a></dd></div>
      </dl>
    </section>

  </article></AppShell>;
}
