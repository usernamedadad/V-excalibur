'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, History, LoaderCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { getProjectHistory, switchProjectDraft } from '@/lib/projectApi';
import type { ProjectRecord } from '@/lib/shared/types';
import { collectProjectDrafts, type ProjectDraft } from '@/lib/projectDrafts';
import { renderProjectThumbnail } from '@/lib/performance/projectThumbnail';
import { Button } from './ui/button';

export default function ProjectDraftHistory({project,disabled=false,beforeSwitch,en=false}: {
  project:ProjectRecord;disabled?:boolean;beforeSwitch:()=>Promise<ProjectRecord>;en?:boolean;
}) {
  const router=useRouter();
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [drafts,setDrafts]=useState<ProjectDraft[]>([]),[selected,setSelected]=useState('');
  const chosen=drafts.find(draft=>draft.id===selected);
  const load=async()=>{
    setOpen(true);setBusy(true);setError('');
    try {
      const current=await beforeSwitch();
      const values=collectProjectDrafts(current,await getProjectHistory(project.id));
      setDrafts(values);setSelected(values.find(draft=>draft.current)?.id || values[0]?.id || '');
    } catch(failure) {setDrafts([]);setError(failure instanceof Error ? failure.message : '无法读取图稿');}
    finally {setBusy(false);}
  };
  const select=async()=>{
    if(!chosen?.versionId || chosen.current || busy)return;
    setBusy(true);setError('');
    try {
      const current=await beforeSwitch();
      const restored=await switchProjectDraft(project.id,chosen.versionId,current.updatedAt);
      // Remount only the editor: native history, chat drafts and render state belong to that draft.
      const query=new URLSearchParams({project:project.id,draft:restored.draftId || `legacy:${restored.lastMode}`});
      router.replace(`/canvas/${restored.lastMode}?${query}`);
      setOpen(false);
    } catch(failure) {setError(failure instanceof Error ? failure.message : '图稿切换失败，当前图已保留');}
    finally {setBusy(false);}
  };
  return <>
    <Button variant="ghost" size="xs" disabled={disabled} onClick={()=>void load()} aria-label={en?'Draft history':'图稿历史'} title={en?'Draft history':'图稿历史'}
      className="editor-control editor-history-trigger">
      <History className="size-3.5"/><span data-toolbar-label className="hidden sm:inline">{en?'Draft history':'图稿历史'}</span>
    </Button>
    <Dialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-4xl" showCloseButton={!busy}>
        <DialogHeader className="border-b border-slate-200 px-6 py-5">
          <DialogTitle>{en?'Draft history':'图稿历史'}</DialogTitle>
          <DialogDescription>{en?'Each draft keeps its own edits. Switching does not generate a new diagram.':'每张图保留各自的修改，切换无需重新生成。'}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-80 sm:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label={en?'Saved drafts':'已保存图稿'} className="max-h-44 overflow-y-auto border-b border-slate-200 bg-slate-50/70 p-2 sm:max-h-[440px] sm:border-b-0 sm:border-r">
            {busy && !drafts.length && <p role="status" className="flex items-center gap-2 p-4 text-xs text-slate-500"><LoaderCircle className="size-3 animate-spin"/>{en?'Loading':'读取中'}</p>}
            {!busy && !drafts.length && <p className="p-4 text-xs leading-6 text-slate-500">{en?'Completed diagrams will appear here.':'成功生成的图会保存在这里。'}</p>}
            {drafts.map((draft,index)=><button key={draft.id} type="button" disabled={busy} aria-pressed={selected===draft.id} onClick={()=>setSelected(draft.id)}
              className={`mb-1 flex w-full items-start gap-2 rounded-lg border px-3 py-3 text-left transition ${selected===draft.id?'border-slate-300 bg-white shadow-sm':'border-transparent hover:bg-white/80'}`}>
              <span className="pt-0.5 text-[10px] tabular-nums text-slate-400">{String(drafts.length-index).padStart(2,'0')}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-slate-800">{draft.title}</span>
                <span className="mt-1 block text-[10px] text-slate-500">{draft.snapshot.lastMode==='mermaid'?'Mermaid':'Excalidraw'} · {new Date(draft.updatedAt).toLocaleString(en?'en-US':'zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</span>
              </span>{draft.current && <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-label={en?'Current draft':'当前图稿'}/>}
            </button>)}
          </nav>
          <div className="flex min-w-0 flex-col bg-white">
            {chosen ? <DraftPreview key={`${chosen.id}:${chosen.updatedAt}`} draft={chosen} en={en}/> : <div className="min-h-60 flex-1"/>}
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

function DraftPreview({draft,en}:{draft:ProjectDraft;en:boolean}) {
  const [preview,setPreview]=useState(''),[failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true,objectUrl='';setPreview('');setFailed(false);
    void renderProjectThumbnail(draft.snapshot).then(svg=>{
      if(!active)return;
      if(!svg){setFailed(true);return;}
      objectUrl=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));setPreview(objectUrl);
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[draft]);
  return <div className="grid min-h-60 flex-1 place-items-center overflow-hidden bg-slate-50/40 p-5 sm:h-[374px]">
    {/* Existing SVG export is displayed as an image, never injected as arbitrary markup. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {preview ? <img src={preview} alt={draft.title} className="max-h-[330px] w-full object-contain"/> : <p className="flex items-center gap-2 text-xs text-slate-400">{!failed && <LoaderCircle className="size-3 animate-spin"/>}{failed ? (en?'Preview unavailable; the saved draft can still be opened.':'预览暂不可用，仍可切换查看已保存的图稿。') : (en?'Preparing preview':'正在生成预览')}</p>}
  </div>;
}
