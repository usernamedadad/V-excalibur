import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, Play } from 'lucide-react';
import { useTemplateProject } from '@/components/workbench/useTemplateProject';
import { workbenchTemplates } from '@/components/workbench/templates';

const tasks = [
  ['#start', '/readme/penguin-bug-hunt.png', '画第一张图', 'First drawing'],
  ['#materials', '/showcase/receipt-architecture.png', '复用素材', 'Reuse assets'],
  ['#documents', '/docs/document-canvas.png', '排版文档', 'Lay out notes'],
  ['/mcp', '/readme/agent-architecture.png', '接入 MCP', 'Set up MCP'],
];

export function TaskLinks({en}:{en:boolean}) {
  return <nav className="docs-tasks" aria-label={en?'Tasks':'按任务浏览'}>
    {tasks.map(([href,src,zh,title])=><Link href={href} key={href}>
      <Image src={src} alt="" width={360} height={200} unoptimized/>
      <span>{en?title:zh}{href.startsWith('/') && <ArrowUpRight size={14}/>}</span>
    </Link>)}
  </nav>;
}

const samples = workbenchTemplates.filter(t=>['debugging-penguin','receipt-ocr','release-mindmap'].includes(t.id));

export function FirstDrawing({en}:{en:boolean}) {
  const { opening, open } = useTemplateProject(en);
  const [id,select]=useState('debugging-penguin');
  const sample=samples.find(t=>t.id===id)!;
  const lang=en?1:0;
  return <div className="docs-demo">
    <div className="docs-choices">
      {samples.map(t=><button type="button" key={t.id} aria-pressed={t.id===id}
        onClick={()=>select(t.id)}>{t.title[lang]}</button>)}
    </div>
    <figure>
      <figcaption>{sample.prompt[lang]}</figcaption>
      <Link href={'/templates?preview='+sample.id}>
        <Image src={sample.preview} width={760} height={390} unoptimized alt={sample.title[lang]}/>
      </Link>
    </figure>
    <div className="docs-related">
      <button className="workbench-button is-outline" disabled={!!opening} onClick={()=>void open(id)}>{en?'Edit a copy':'编辑副本'}</button>
      <Link className="workbench-button is-outline" href={'/?template='+id}>{en?'Try this prompt':'用这段提示词起稿'} <ArrowUpRight size={15}/></Link>
    </div>
  </div>;
}

export function AssetSteps({en}:{en:boolean}) {
  return <div className="docs-demo">
    <figure><figcaption>{en?'Name the assets and their roles. For example, “SQS triggers Lambda, which reads the receipt from S3.”':'点名素材，再说明关系。例如「SQS 触发 Lambda，Lambda 从 S3 读取收据图片」。'}</figcaption>
      <Link href="/templates?preview=receipt-ocr"><Image src="/showcase/receipt-architecture.png" width={760} height={620} unoptimized alt="Qwen4-Max · Receipt OCR"/></Link>
    </figure>
    <Link href="/library">{en?'Explore assets':'浏览素材库'} <ArrowUpRight size={15}/></Link>
  </div>;
}

export function ChapterLink({en,edit}:{en:boolean;edit:boolean}) {
  return <div className="docs-chapter">
    {edit && <ol>{(en?['Select shapes','Describe the change','Compare and apply']:['选中图形','说明要改什么','预览后决定是否应用']).map(label=><li key={label}>{label}</li>)}</ol>}
    <button className="workbench-button is-outline" onClick={()=>{
      const chapter=document.getElementById(edit?'tour-edit':'tour-style');
      document.querySelector('.product-tour')?.scrollIntoView({block:'center'});
      chapter?.focus({preventScroll:true});
      chapter?.click();
    }}><Play size={14}/>{edit?(en?'Watch a local edit':'看局部修改演示'):(en?'Watch styles and animation':'看风格切换与流向演示')}</button>
  </div>;
}
