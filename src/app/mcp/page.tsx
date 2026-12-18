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
  const [url,setUrl]=useState('');
  const {open,opening}=useTemplateProject(en);
  useEffect(()=>{setUrl(new URL(archive,window.location.origin).href);},[]);
  const player=useRef<HTMLVideoElement>(null);
  const [chapter,setChapter]=useState(0);
  const labels=en?['Read code','Draw by hand','Continue with AI','Move the node']:['读代码绘图','手动加节点','Agent 接着画','拖动看连线'];
  useEffect(()=>{
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)void player.current?.play().catch(()=>{});
  },[]);
  const prompt=en
    ? `Install V-Excalibur MCP for ${client} in this project. Use the package at ${url} and preserve existing settings. Connect and draw App → API → DB on a live canvas to verify it works. If I need to approve a change or restart, tell me what to do next.`
    : `帮我在 ${client} 里安装 V-Excalibur MCP，只给当前项目用。安装包是 ${url} 。保留已有配置。接入后打开实时画布，试画 App → API → DB，给我看结果。如果需要我授权或重启，告诉我下一步怎么做。`;
  const codexLink='codex://threads/new?prompt='+encodeURIComponent(prompt);
  const json=client==='Cursor'||client==='Antigravity';
  const server={command:'npx',args:['-y',url]};
  const command=json?JSON.stringify({mcpServers:{'v-excalibur':server}},null,2)
    :client==='Codex'?'codex mcp add v-excalibur -- npx -y '+url
    :'claude mcp add --scope user v-excalibur -- npx -y '+url;
  const config=format===0?JSON.stringify({mcpServers:{'v-excalibur':{command:'v-excalibur-mcp',args:[]}}},null,2):
    '[mcp_servers.v-excalibur]\ncommand = "v-excalibur-mcp"';
  return <AppShell title="V-Excalibur MCP"><article className="mcp-page">
    <header className="mcp-heading">
      <div><h1>V-Excalibur MCP</h1>
      <p>{en?'Your agent draws the flow from code. Add a step by hand and ask it to continue from there.':'让 Agent 读代码画流程。你在画布上添一笔，它就从这里接着画。'}</p></div>
      <a href="#install">{en?'Install':'安装'} <Download size={16}/></a>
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
      <small>{en?'OpenCode · Live canvas':'OpenCode · 实时画布'}</small>
      <button disabled={!!opening} onClick={()=>void open('mcp-feedback')}><Pencil size={15}/>{en?'Edit this drawing':'打开视频里的原稿'}</button>
      <a href="/downloads/architecture.html" download><Download size={15}/>{en?'Architecture walkthrough':'下载架构演示'}</a>
    </aside>
    <section className="mcp-setup" id="install">
      <h2>{en?'Connect your editor':'接入你的编程工具'}</h2>
      <div className="mcp-formats">{clients.map(name=><button key={name} aria-pressed={client===name} onClick={()=>setClient(name)}>{name}</button>)}</div>
      {url&&<Snippet key={'prompt-'+client} text={prompt} en={en} prompt/>}
      {client==='Codex'&&url&&<div className="mcp-launch">
        <a href={codexLink}>{en?'Open in Codex':'在 Codex 中打开'}<ArrowUpRight size={15}/></a>
        <span>{en?'Choose the project, then send the prompt.':'选好项目后，确认发送。'}</span>
      </div>}
      <details key={client} className="mcp-direct" open={client==='Cursor'||undefined}>
      <summary>{en?'Install manually in '+client:'手动接入 '+client}</summary>
      <p>{json?(en?'Merge this server entry into the existing MCP configuration.':'将下面的服务条目合并到已有的 MCP 配置中。')
        :(en?'Run this in a terminal, then reopen '+client+'.':'在终端执行一次，重新打开 '+client+'。')}</p>
      {url&&<Snippet key={client} en={en} text={command}/>}
      {client==='Cursor'&&url&&<a href={'cursor://anysphere.cursor-deeplink/mcp/install?name=v-excalibur&config='+encodeURIComponent(btoa(JSON.stringify(server)))}>{en?'Open in Cursor':'在 Cursor 中安装'} ↗</a>}
      </details>
      <p>{en?'Node.js 22 or 24 and npm required. The first launch downloads the server. On Windows the renderer uses Edge. For Chromium setup and file export, see below.':'需要 Node.js 22 或 24 和 npm。首次启动会下载服务端。Windows 默认使用 Edge，其他系统的浏览器配置和文件导出见下方说明。'}</p>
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
    <section className="mcp-compare">
      <h2>{en?'Shared dependencies':'两条路径，一个 API'}</h2>
      <p>{en?'Which clients depend on the same API?':'网页端和手机端都请求同一个接口。改动它，会影响哪些入口？'}</p>
      <div><div><h3><a href="https://github.com/excalidraw/excalidraw-mcp">Excalidraw MCP ↗</a></h3>
        <p>{en?'The agent describes shapes, coordinates and arrows. A compatible chat displays drawing progress and lets you edit full screen.':'编程助手提供图形、坐标和箭头。支持 MCP Apps 的客户端可以在对话里逐步显示图稿，并支持全屏编辑。'}</p>
        <code>{en?'Shapes + coordinates + arrows':'图元 + 坐标 + 箭头'} → create_view</code></div>
      <div><h3>V-Excalibur MCP</h3>
        <p>{en?'The agent provides paths. We merge the shared API, route the edges and match symbols. Trace upstream callers on the same layout, then export the walkthrough.':'编程助手只需列出两条路径。MCP 合并共用的 API 和数据库，完成排版和连线。从 API 反查上游，图上会同时高亮两个入口。'}</p>
        <code>Web → API → DB<br/>App → API → DB</code></div></div>
    </section>
    <section className="mcp-examples">
      <h2>{en?'Explore editable examples':'可编辑案例'}</h2>
      <div>{[
        ['mcp-optim','optim',en?'Algorithm selection':'优化算法选择指南'],
        ['mcp-power','power',en?'Mobile wireframes':'移动端产品原型'],
        ['plugin-map','omni',en?'Local plugins':'桌面插件架构'],
        ['civic-flow','safai',en?'City cleanup':'城市清运流程'],
      ].map(([id,file,title])=><button key={id} disabled={!!opening} onClick={()=>void open(id)}>
        <Image unoptimized src={'/readme/mcp-'+file+'.png'} width={560} height={270} alt={title}/>
        <span>{title}<Pencil size={14}/></span></button>)}</div>
      <Link href="/docs#mcp">{en?'Read the guide':'查看使用指南'}<ArrowUpRight size={15}/></Link>
    </section>
  </article></AppShell>;
}
