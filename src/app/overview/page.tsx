'use client';
import Link from 'next/link';
import {Suspense,useEffect,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {ArrowLeft,ArrowRight,ArrowUpRight,Play,Pencil} from 'lucide-react';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import {useLanguage} from '@/components/LanguageProvider';
import {repositoryUrl,GithubAction,WorkbenchLanguageToggle} from '@/components/workbench/WorkbenchTopActions';
import {useTemplateProject} from '@/components/workbench/useTemplateProject';
import {workbenchTemplates} from '@/components/workbench/templates';
import ExampleMedia from '@/components/ExampleMedia';
import '../workbench.css';
import './overview.css';

const examples=['receipt-ocr','debugging-penguin','course-journey','release-mindmap','kubernetes-shop'].map(id=>workbenchTemplates.find(item=>item.id===id)!);

const workbenchDestinations = [
  { href: '/', zh: '返回工作台', en: 'Back to workspace' },
  { href: '/projects', zh: '返回我的项目', en: 'Back to projects' },
  { href: '/templates', zh: '返回模板库', en: 'Back to templates' },
  { href: '/library', zh: '返回素材库', en: 'Back to assets' },
];

function OverviewReturn({ en }: { en: boolean }) {
  const origin = useSearchParams().get('from');
  const destination = workbenchDestinations.find(route => route.href === origin);
  useEffect(() => {
    if (destination) document.getElementById('product-overview-title')?.focus({ preventScroll: true });
  }, [destination]);
  if (!destination) return <WorkspaceEntry en={en}/>;
  return <Link href={destination.href + '#workspace-return'} className="site-go">
    <ArrowLeft size={15} aria-hidden="true"/>{en ? destination.en : destination.zh}
  </Link>;
}

function WorkspaceEntry({ en }: { en: boolean }) {
  return <Link href="/" className="site-go">{en ? 'Workspace' : '工作台'}<ArrowRight size={15} aria-hidden="true"/></Link>;
}

export default function Overview(){
  const en=useLanguage().locale==='en',lang=en?1:0;
  const [selected,setSelected]=useState(0);
  const sample=examples[selected];
  const {opening,open}=useTemplateProject(en);
  return <div className="product-site">
    <header>
      <Link href="/overview" className="site-wordmark"><Logo size={31}/>V-Excalibur</Link>
      <nav>
        <Link href="#examples">{en?'Examples':'案例'}</Link>
        <Link href="/mcp">MCP</Link>
        <Link href="/docs">{en?'Guide':'使用文档'}</Link>
      </nav>
      <div><GithubAction/><WorkbenchLanguageToggle/><ThemeToggle/>
        <Suspense fallback={<WorkspaceEntry en={en}/>}><OverviewReturn en={en}/></Suspense>
      </div>
    </header>
    <main>
      <section className="site-hero">
        <div>
          <span className="site-byline">Excalidraw &nbsp; + &nbsp; Mermaid</span>
          <h1 id="product-overview-title" tabIndex={-1}>{en?'Sketch with AI.':'用 AI 起稿，'}<br/><em>{en?'Make it yours.':'亲手画完。'}</em></h1>
          <p>{en?'Turn words, pictures and documents into editable diagrams. Move a shape, reconnect an arrow, or ask AI to revise a selection.':'写下想法，或放入一张截图、一份文档。生成的图可以拆开编辑，移动一个节点、重接一条箭头，或选中一部分让 AI 接着画。'}</p>
          <div><Link className="site-go" href="/">{en?'Start drawing':'开始画图'}<ArrowRight size={18}/></Link>
            <a href="#demo"><Play size={16}/>{en?'Watch demo':'观看演示'}</a></div>
        </div>
        <div className="site-stage">
          <figure>
            <Link className="site-enlarge" href={'/templates?preview='+sample.id}>
            <ExampleMedia preview={sample.preview} animation={sample.animation} alt={sample.title[lang]}/>
            </Link>
            <figcaption><span>{sample.title[lang]}</span>
              {sample.nativeFile?<button disabled={!!opening} onClick={()=>void open(sample.id)}><Pencil size={15}/>{en?'Edit a copy':'编辑副本'}</button>:
              <Link href={'/templates?preview='+sample.id}>{en?'Open example':'查看案例'}</Link>}</figcaption>
          </figure>
          <div role="group" aria-label={en?'Examples':'切换案例'}>{(en?['Architecture','Illustration','Workflow','Mind map','Animation']:['系统架构','手绘插画','业务流程','思维导图','流向动画']).map((title,i)=>
            <button key={title} aria-pressed={selected===i} onClick={()=>setSelected(i)}>{title}</button>)}</div>
        </div>
      </section>
      <section className="site-examples" id="examples">
        <div><h2>{en?'Start with a drawing you can take apart.':'打开一张图，试着改一笔。'}</h2>
          <Link href="/templates">{en?'All examples':'全部案例'}<ArrowUpRight size={17}/></Link>
        </div>
        <div className="site-gallery">
          {examples.slice(1,4).map(item=><button key={item.id} disabled={!!opening} onClick={()=>void open(item.id)}>
            <ExampleMedia preview={item.preview} alt={item.title[lang]}/>
            <span>{item.title[lang]}<Pencil size={16}/></span>
          </button>)}
        </div>
      </section>
      <section id="demo" className="site-feature">
        <div><h2>{en?'Keep working on the same canvas.':'把整张图交给 AI，也可以只交给它一角。'}</h2>
          <p>{en?'See a drawing take shape, compare edits, try a new style and follow a flow.':'选中要改的图形，说清想加的分支。对照原稿和修改稿，决定哪些变化留在画布上。'}</p>
          <Link href="/docs#editing">{en?'How to edit':'学习局部修改'}<ArrowRight size={16}/></Link></div>
        <video src="/showcase/overview.mp4" poster="/showcase/overview.png" controls playsInline preload="none">
          <track kind="subtitles" src="/showcase/overview.en.vtt" srcLang="en" label="English" default={en}/>
        </video>
      </section>
      <section id="assets" className="site-feature site-library">
        <ExampleMedia preview="/gallery/kubernetes-shop.png" animation="/gallery/kubernetes-shop.svg" alt="Kubernetes"/>
        <div><h2>{en?'Name the services. See the route.':'让请求沿着箭头走一遍。'}</h2>
          <p>{en?'Tell AI how Ingress, a service and pods connect. Insert editable symbols from the library and play the request path.':'告诉 AI 请求怎样经过 Ingress、Service 和 Pod。在素材库补上需要的组件，再沿箭头演示请求的去向。'}</p>
          <Link href="/library">{en?'Browse the asset library':'浏览素材库'}<ArrowRight size={16}/></Link>
        </div>
      </section>
      <section id="agents" className="site-feature">
        <div><h2>{en?'Share a canvas with your agent.':'和 Agent 在同一张图上接着画。'}</h2>
          <p>{en?'Ask your agent to map the feedback handler. Draw a review step, then ask it to connect an email notification.':'让编程助手读代码，画出反馈处理流程。你手动加上「人工复核」，它就能从这里接出「邮件通知」。'}</p>
          <Link href="/mcp">{en?'Explore MCP':'体验并接入 MCP'}<ArrowRight size={16}/></Link></div>
        <video src="/showcase/mcp-demo.mp4" poster="/showcase/mcp-demo.jpg" controls playsInline preload="none"><track kind="subtitles" src="/showcase/mcp.en.vtt" srcLang="en" label="English" default={en}/></video>
      </section>
    </main>
    <footer className="site-footer">
      <div><Link href="/overview" className="site-wordmark"><Logo size={36}/>V-Excalibur</Link>
        <p>{en?'An open-source workspace for freehand drawing with AI.':'面向自由绘图的 AI 工作台'}</p><GithubAction/></div>
      <nav><strong>{en?'Draw':'创作'}</strong><Link href="/">{en?'Workspace':'工作台'}</Link><Link href="/templates">{en?'Templates':'模板库'}</Link><Link href="/library">{en?'Assets':'素材库'}</Link></nav>
      <nav><strong>{en?'Learn':'学习'}</strong><Link href="/docs">{en?'User guide':'使用文档'}</Link><Link href="/docs#documents">{en?'Documents':'文档排版'}</Link><Link href="/docs#storage">{en?'Export':'保存与导出'}</Link></nav>
      <nav><strong>{en?'Developers':'开发者'}</strong><Link href="/mcp">MCP</Link><a href={repositoryUrl}>GitHub ↗</a><a href={repositoryUrl+'/issues'}>{en?'Feedback':'问题反馈'} ↗</a></nav>
    </footer>
  </div>;
}
