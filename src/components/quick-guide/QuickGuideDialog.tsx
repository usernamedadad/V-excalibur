"use client";

import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {ArrowLeft,BookOpen,CircleHelp,Heart,Github,MessageSquare,X} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle} from '@/components/ui/dialog';
import QuickGuideCards from './QuickGuideCards';
import {repositoryUrl} from '@/components/workbench/WorkbenchTopActions';
import './quick-guide.css';

const qr='/support/appreciation.jpg';
export default function QuickGuideDialog({open,onOpenChange,en,onFeedback,onModels,initialView='guide'}:{
  open:boolean;onOpenChange:(open:boolean)=>void;en:boolean;onFeedback?:()=>void;onModels?:()=>void;initialView?:'guide'|'support';
}){
  const [view,setView]=useState(initialView);
  const handingOffFocus=useRef(false);
  const previousView=useRef(view),back=useRef<HTMLButtonElement>(null),support=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(previousView.current===view)return;
    (view==='support'?back:support).current?.focus();
    previousView.current=view;
  },[view]);
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent overlayClassName="guide-backdrop" className={`quick-guide-dialog is-${view}`} showCloseButton={false} aria-describedby={undefined} finalFocus={()=>!handingOffFocus.current}>
      <button type="button" className="quick-guide-close" onClick={()=>onOpenChange(false)} aria-label={en?'Close':'关闭'}><X size={19}/></button>
      {view==='support' ? <>
        <header className="quick-guide-heading">
          <button ref={back} type="button" className="quick-guide-back" onClick={()=>setView('guide')}
            aria-label={initialView==='support'?(en?'Open quick guide':'查看快速了解'):(en?'Back to quick guide':'返回快速了解')}><ArrowLeft size={18}/></button>
          <DialogTitle>{en?'Support the project':'赞赏'}</DialogTitle>
        </header>
        <div className="quick-guide-support">
          <p>{en?'If this tool helped you, you’re welcome to buy me a coffee.':'如果这个工具帮到了你，欢迎请我喝杯咖啡。'}</p>
          <div className="quick-guide-qr"><Image src={qr} width={999} height={1021} unoptimized alt={en?'Optional appreciation payment QR code':'自愿赞赏收款二维码'}/></div>
        </div>
      </> : <>
        <header className="guide-board-heading">
          <div><CircleHelp size={23} aria-hidden="true"/><DialogTitle>{en?'Quick guide':'快速了解'}</DialogTitle></div>
          <nav className="guide-resources" aria-label={en?'Project links':'项目入口'}>
            <a className="guide-resource-github" href={repositoryUrl} target="_blank" rel="noopener noreferrer" aria-label="GitHub"
              title={en?'Enjoying the project? Give it a star on GitHub.':'喜欢这个项目？去 GitHub 点个 Star 支持我们'}><Github size={18}/></a>
            <a href="/docs" target="_blank" rel="noopener noreferrer" aria-label={en?'Documentation':'使用文档'} title={en?'Documentation':'使用文档'}><BookOpen size={18}/></a>
            {onFeedback?<button type="button" aria-label={en?'Feedback':'反馈'} title={en?'Feedback':'反馈'} onClick={()=>{handingOffFocus.current=true;onOpenChange(false);onFeedback();}}><MessageSquare size={18}/></button>
              :<a href={`${repositoryUrl}/issues`} target="_blank" rel="noopener noreferrer" aria-label={en?'Feedback':'反馈'} title={en?'Feedback':'反馈'}><MessageSquare size={18}/></a>}
            <button ref={support} type="button" aria-label={en?'Support':'赞赏'} title={en?'Support':'赞赏'} onClick={()=>setView('support')}><Heart size={18}/></button>
          </nav>
        </header>
        <div className="guide-board-body"><QuickGuideCards onClose={()=>onOpenChange(false)} en={en} onModels={onModels?()=>{handingOffFocus.current=true;onModels();}:undefined}/></div>
      </>}
    </DialogContent>
  </Dialog>;
}
