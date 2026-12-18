'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, History, LoaderCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { listProjectDrafts, readDraftPreview, switchProjectDraft } from '@/lib/projectApi';
import type { ProjectRecord } from '@/lib/shared/types';
import type { DraftSummary } from '@/lib/projectDrafts';
import { renderDraftPreview } from '@/lib/performance/projectThumbnail';
import { Button } from './ui/button';

export default function ProjectDraftHistory({project,disabled=false,beforeSwitch,en=false}: {
  project:ProjectRecord;disabled?:boolean;beforeSwitch:()=>Promise<ProjectRecord>;en?:boolean;
}) {
  const router=useRouter();
  const [open,setOpen]=useState(false),[phase,setPhase]=useState<'idle'|'loading'|'switching'>('idle'),[error,setError]=useState('');
  const [drafts,setDrafts]=useState<DraftSummary[]>([]),[selected,setSelected]=useState('');
  const busy=phase!=='idle', switching=phase==='switching';
  const loading=useRef<AbortController | null>(null);
  useEffect(()=>()=>loading.current?.abort(),[]);
  const chosen=drafts.find(draft=>draft.id===selected);
  const load=async()=>{
    loading.current?.abort();
    const controller=new AbortController();
    loading.current=controller;
    setDrafts([]);setSelected('');setOpen(true);setPhase('loading');setError('');
    try {
      const current=await beforeSwitch();
      controller.signal.throwIfAborted();
      const values=await listProjectDrafts(current,controller.signal);
      controller.signal.throwIfAborted();
      setDrafts(values);
      setSelected(values.find(row=>row.current)?.id || values[0]?.id || '');
    } catch(failure) {if(controller.signal.aborted)return;setDrafts([]);setError(failure instanceof Error ? failure.message : '无法读取图稿');}
    finally {if(loading.current===controller){loading.current=null;setPhase('idle');}}
  };
  const select=async()=>{
    if(!chosen?.versionId || chosen.current || busy)return;
    setPhase('switching');setError('');
    try {
      const current=await beforeSwitch();
      const restored=await switchProjectDraft(project.id,chosen.versionId,current.updatedAt);
      // Remount only the editor: native history, chat drafts and render state belong to that draft.
      const query=new URLSearchParams({project:project.id,draft:restored.draftId || `legacy:${restored.lastMode}`});
      router.replace(`/canvas/${restored.lastMode}?${query}`);
      setOpen(false);
    } catch(failure) {setError(failure instanceof Error ? failure.message : '图稿切换失败，当前图已保留');}
    finally {setPhase('idle');}
  };
  return <>
    <Button variant="ghost" size="xs" disabled={disabled} onClick={()=>void load()} aria-label={en?'Draft history':'图稿历史'} title={en?'Draft history':'图稿历史'}
      className="editor-control editor-history-trigger">
      <History className="size-3.5"/><span data-toolbar-label className="hidden sm:inline">{en?'Draft history':'图稿历史'}</span>
    </Button>
    <Dialog open={open} onOpenChange={value=>{
      if(switching)return;
      if(!value)loading.current?.abort();
      setOpen(value);
    }}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-4xl data-open:zoom-in-100 data-closed:zoom-out-100" showCloseButton={!switching}>
        <DialogHeader className="border-b border-slate-200 px-6 py-5">
          <DialogTitle>{en?'Draft history':'图稿历史'}</DialogTitle>
          <DialogDescription>{en?'Each draft keeps its own edits. Switching does not generate a new diagram.':'每张图保留各自的修改，切换无需重新生成。'}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-80 sm:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label={en?'Saved drafts':'已保存图稿'} className="max-h-44 overflow-y-auto border-b border-slate-200 bg-slate-50/70 p-2 sm:max-h-[440px] sm:border-b-0 sm:border-r">
            {busy && !drafts.length && <p role="status" className="flex items-center gap-2 p-4 text-xs text-slate-500"><LoaderCircle className="size-3 animate-spin"/>{en?'Loading':'读取中'}</p>}
            {!busy && !drafts.length && <p className="p-4 text-xs leading-6 text-slate-500">{en?'Completed diagrams will appear here.':'成功生成的图会保存在这里。'}</p>}
            {drafts.map((draft,index)=><button key={draft.id} type="button" disabled={switching} aria-pressed={selected===draft.id} onClick={()=>setSelected(draft.id)}
              className={`mb-1 flex w-full items-start gap-2 rounded-lg border px-3 py-3 text-left transition ${selected===draft.id?'border-slate-300 bg-white shadow-sm':'border-transparent hover:bg-white/80'}`}>
              <span className="pt-0.5 text-[10px] tabular-nums text-slate-400">{String(drafts.length-index).padStart(2,'0')}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-slate-800">{draft.title}</span>
                <span className="mt-1 block text-[10px] text-slate-500">{draft.mode==='mermaid'?'Mermaid':'Excalidraw'} · {new Date(draft.updatedAt).toLocaleString(en?'en-US':'zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</span>
              </span>{draft.current && <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-label={en?'Current draft':'当前图稿'}/>}
            </button>)}
          </nav>
          <div className="flex min-w-0 flex-col bg-white">
            {chosen ? <DraftPreview key={`${project.id}:${chosen.id}:${chosen.updatedAt}:${chosen.current ? "active" : chosen.versionId}`} projectId={project.id} draft={chosen} en={en}/> : <div className="min-h-60 flex-1"/>}
            <div className="flex min-h-16 items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
              <span className="text-[11px] text-slate-400">{en?'Saved in this browser':'保存在当前浏览器'}</span>
              <button type="button" disabled={busy || !chosen || chosen.current || !chosen.versionId} onClick={()=>void select()}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-slate-800 px-4 text-xs font-medium text-white disabled:opacity-40">
                {busy && <LoaderCircle className="size-3 animate-spin"/>}{chosen?.current ? (en?'Current draft':'当前图稿') : (en?'Switch to this draft':'切换到此图稿')}
              </button>
            </div>
          </div>
        </div>
        {error && <p role="alert" className="border-t border-red-100 bg-red-50 px-6 py-3 text-xs text-red-700">{error}</p>}
      </DialogContent>
    </Dialog>
  </>;
}

function DraftPreview({projectId,draft,en}:{projectId:string;draft:DraftSummary;en:boolean}) {
  const [preview,setPreview]=useState(''),[failed,setFailed]=useState(false);
  const {id,current,versionId,updatedAt}=draft;
  useEffect(()=>{
    let active=true,objectUrl='';
    void Promise.resolve().then(async()=>{
      if(!active)return;
      const snapshot=await readDraftPreview(projectId,{id,current,versionId,updatedAt});
      if(!active)return;
      const blob=await renderDraftPreview(snapshot);
      if(!active)return;
      if(!blob){setFailed(true);return;}
      objectUrl=URL.createObjectURL(blob);setPreview(objectUrl);
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[projectId,id,current,versionId,updatedAt]);
  return <div className="grid min-h-60 flex-1 place-items-center overflow-hidden bg-slate-50/40 p-5 sm:h-[374px]">
    {/* Mermaid SVG export is displayed as an image, never injected as arbitrary markup. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {preview ? <img src={preview} alt={draft.title} className="max-h-[330px] w-full object-contain"/> : <p className="flex items-center gap-2 text-xs text-slate-400">{!failed && <LoaderCircle className="size-3 animate-spin"/>}{failed ? (en?'Preview unavailable; the saved draft can still be opened.':'预览暂不可用，仍可切换查看已保存的图稿。') : (en?'Preparing preview':'正在生成预览')}</p>}
  </div>;
}
