'use client';

import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {ArrowUpRight,Check,Copy,Download,Pencil} from 'lucide-react';
import AppShell from '@/components/AppShell';
import {useLanguage} from '@/components/LanguageProvider';
import {useTemplateProject} from '@/components/workbench/useTemplateProject';
import {mcpVersion} from '../../../scripts/mcp/version';
import './mcp.css';

const clients=['Codex','Claude Code','Cursor','Antigravity'];
const chapters=[0,10,18,25];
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
  const labels=en?['Read code','Draw by hand','Continue with AI','Move the node']:['读代码绘图','手动加节点','Agent 接着画','拖动看连线'];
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
      <video ref={player} src="/showcase/mcp-demo.mp4" poster="/showcase/mcp-demo.jpg" controls muted playsInline preload="metadata"
        aria-label={en?'OpenCode and the shared canvas':'OpenCode 与实时画布'}
        onTimeUpdate={e=>setChapter(Math.max(0,chapters.findLastIndex(t=>e.currentTarget.currentTime>=t)))}>
        <track kind="subtitles" src="/showcase/mcp.en.vtt" srcLang="en" label="English" default={en}/>
        <track kind="chapters" src="/showcase/mcp-demo.vtt" srcLang="zh" label="章节"/>
      </video>
      <figcaption>{labels.map((label,i)=><button key={label} aria-pressed={chapter===i} onClick={()=>{
        const video=player.current;if(!video)return;
        video.currentTime=chapters[i];void video.play().catch(()=>{});
      }}><time>0:{String(chapters[i]).padStart(2,'0')}</time>{label}</button>)}</figcaption>
    </figure>
    <aside className="mcp-files">
      <small>{en?'Live canvas · Local session':'实时画布 · 本地会话'}</small>
      <button disabled={!!opening} onClick={()=>void open('mcp-feedback')}><Pencil size={15}/>{en?'Edit the drawing':'打开视频里的原稿'}</button>
    </aside>
    <section className="mcp-story">
      <h2>{en?'From code to a design review':'从读代码到讲方案'}</h2>
      <dl>
        <div><dt>{en?'Map a request':'梳理调用关系'}</dt><dd>{en?'Ask your agent to follow one request through the project. V-Excalibur merges shared steps, places symbols and routes connectors.':'让 Agent 顺着项目代码追踪一次请求。V-Excalibur 把多条路径中共用的服务合并到一起，配上图标、排好位置、连好箭头。'}</dd></div>
        <div><dt>{en?'Sketch a change':'一起改流程'}</dt><dd>{en?'Draw a box named “Manual review” on the live canvas. Ask your agent to connect it to a new notification step. Save the drawing before closing the session.':'在实时画布上画个框，写上「人工复核」。告诉 Agent「从我刚加的框接着画，复核通过后发邮件」。它会把新步骤连到这个框上。关闭会话前记得下载原稿。'}</dd></div>
        <div><dt>{en?'Explain one path':'讲清一条链路'}</dt><dd>{en?'Highlight the callers of a service without moving the graph. Export an offline HTML walkthrough for your team.':'在关系图上高亮某个服务的上游，其他节点保持原位。把图导出为离线 HTML，同事用浏览器就能逐步查看。'} <a href="/downloads/architecture.html" download>{en?'Download walkthrough':'下载演示'} <Download size={14}/></a></dd></div>
      </dl>
    </section>
    <section className="mcp-examples" id="examples">
      <h2>{en?'Open a drawing in the workbench':'在工作台打开原稿'}</h2>
      <div>{[
        ['mcp-optim','optim',en?'Algorithm selection':'优化算法选择指南'],
        ['mcp-power','power',en?'Mobile wireframes':'移动端产品原型'],
        ['plugin-map','omni',en?'Local plugins':'桌面插件架构'],
      ].map(([id,file,title])=><button key={id} disabled={!!opening} onClick={()=>void open(id)}>
        <Image unoptimized src={'/readme/mcp-'+file+'.png'} width={560} height={270} alt=""/>
        <span>{title}<Pencil size={14}/></span></button>)}</div>
    </section>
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
      <p>{en?'Reconnect the client and ask your agent to open a live canvas.':'重新连接客户端，让 Agent 打开实时画布即可验证接入。'}</p>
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
          <details><summary>{en?'Save files directly':'如何让代理直接保存文件？'}</summary>
            <p>{en?'Set MCP_EXPORT_DIR to an existing folder’s absolute path in the server environment. Only new files can be written. Without this setting, results return to the client.':'在客户端给此服务添加环境变量 MCP_EXPORT_DIR，填入已有文件夹的绝对路径。服务只能新建文件。未设置时，图稿和预览会返回客户端。'}</p>
          </details>
        </li>
        <li><h3>{en?'Try a request':'发起第一次绘图'}</h3>
          <p>{en?'Reconnect the client, open a project and send this request.':'重新连接客户端，在一个项目里发送这段话。'}</p>
          <Snippet en={en} text={en?'Open a live V-Excalibur canvas. Read this project and draw one request from the UI to storage. Leave room for me to add a step.':'打开 V-Excalibur 实时画布，读当前项目，画出一次请求从界面到存储的过程。给我留点位置，我来补一个步骤。'}/>
          <p>{en?'The agent may send code to its model. Offline HTML includes the complete drawing.':'编程助手可能会把代码发送给它使用的模型。离线演示文件中包含完整原稿。'}</p>
        </li>
      </ol>
    </section>
    </details>
    <Link href="/docs#mcp">{en?'Read the guide':'查看使用指南'}<ArrowUpRight size={15}/></Link>
  </article></AppShell>;
}
