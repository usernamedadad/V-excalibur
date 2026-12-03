"use client";
import { useState,type RefObject } from "react";
import { ArrowUp, FilePlus2, LoaderCircle, PencilRuler, Workflow } from "lucide-react";
import HomeAttachments from "./HomeAttachments";
import type { HomeAttachment } from "@/lib/homeDraft";
import type { EditorMode } from "@/lib/shared/types";
import type { Locale } from "./LanguageProvider";
import { appendAttachmentFiles, clipboardImages } from '@/lib/attachments/inputFiles';
import ImageProcessingStatus from './attachments/ImageProcessingStatus';
import SegmentedControl from './workbench/SegmentedControl';
import type { ImageProgress } from '@/lib/shared/imageWorkflow';
import InstructionPicker, { InstructionChip } from './instructions/InstructionPicker';
import ComposerModelPicker from './ComposerModelPicker';
interface Props {
  mode:EditorMode;onMode:(mode:EditorMode)=>void;prompt:string;onPrompt:(prompt:string)=>void;
  promptRef:RefObject<HTMLTextAreaElement|null>;attachments:HomeAttachment[];onAttachments:(items:HomeAttachment[])=>void;
  locale:Locale;t:(key:string)=>string;placeholder:string;creating:boolean;ready:boolean;
  onSend:()=>void;onCancel:()=>void;error:string;
  onBlank:()=>void;
  progress?:ImageProgress;
}
export default function HomeHero(p:Props) {
  const [dragging,setDragging]=useState(false),[attachmentError,setAttachmentError]=useState('');
  const receiveFiles=(files:File[])=>{
    if(p.creating||!p.ready)return;
    try{p.onAttachments(appendAttachmentFiles(p.attachments,files,p.locale==='en'));setAttachmentError('');}
    catch(error){setAttachmentError(error instanceof Error?error.message:'无法添加附件');}
  };
  const en = p.locale === 'en';
  const canSend = p.ready && !p.creating && Boolean(p.prompt.trim() || p.attachments.length);
  return <section className="workbench-creation">
    <h1>{p.t('home.heroTitle')}</h1>
    <SegmentedControl<EditorMode> label={p.t('home.mode')} value={p.mode} onChange={p.onMode}
      disabled={p.creating || !p.ready} className="workbench-engine"
      options={[
        {value:'excalidraw',label:<><PencilRuler size={15}/>Excalidraw</>},
        {value:'mermaid',label:<><Workflow size={15}/>Mermaid</>},
      ]}/>
    <form className={`workbench-composer${dragging ? ' is-dragging' : ''}`} aria-busy={p.creating} noValidate
      onSubmit={event => { event.preventDefault(); if (canSend) p.onSend(); }}
      data-drop-label={en ? 'Drop to attach' : '松开添加附件'}
      onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDragging(true);}}}
      onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDragging(false);}}
      onDropCapture={()=>setDragging(false)}
      onDrop={event=>{event.preventDefault();event.stopPropagation();receiveFiles(Array.from(event.dataTransfer.files));}}
      onPaste={event=>{const files=clipboardImages(event.clipboardData);if(files.length){event.preventDefault();receiveFiles(files);}}}>
      <fieldset disabled={p.creating||!p.ready}>
        <InstructionChip scope="home" mode={p.mode} disabled={p.creating || !p.ready}/>
        <label htmlFor="home-prompt" className="sr-only">{p.t("home.promptLabel")}</label>
        <textarea ref={p.promptRef} id="home-prompt" value={p.prompt} placeholder={p.placeholder} onChange={e=>p.onPrompt(e.target.value)}
          rows={3} onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            if (canSend) event.currentTarget.form?.requestSubmit();
          }}/>
        <div className="workbench-composer-tools">
          <HomeAttachments items={p.attachments} onChange={p.onAttachments} disabled={p.creating || !p.ready} prompt={p.prompt} compact
            tools={<InstructionPicker scope="home" mode={p.mode} disabled={p.creating || !p.ready}/>}
            actions={<div className="workbench-submit">
            <ComposerModelPicker disabled={p.creating || !p.ready} en={en}/>
            <button type="button" onClick={p.onBlank} className="home-blank-button"
              aria-label={en ? 'Open blank canvas' : '从空白画布开始'} title={en ? 'Open blank canvas' : '空白画布'}>
              <FilePlus2 size={16}/><span>{en ? 'Blank canvas' : '空白画布'}</span>
            </button>
            <button type="submit" disabled={!canSend} className="home-send" aria-label={en ? 'Generate diagram' : '生成图表'}>
              {p.creating ? <LoaderCircle className="animate-spin" size={16}/> : <ArrowUp size={17}/>}
            </button>
            </div>}/>
        </div>
      </fieldset>
    </form>
    {p.creating&&p.progress&&<div className="mt-3"><ImageProcessingStatus value={p.progress} en={p.locale==='en'}/></div>}
    {(p.error||attachmentError)&&<p role="alert" className="workbench-error">{p.error||attachmentError}</p>}
    {p.creating&&<button type="button" onClick={p.onCancel} className="workbench-button mt-3">{p.t("common.cancel")}</button>}
  </section>;
}
