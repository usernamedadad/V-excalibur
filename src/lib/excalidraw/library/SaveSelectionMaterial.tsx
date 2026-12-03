"use client";
import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { localLibrary } from "./load";
import { savePersonalLibraryItem, selectedLibraryElements } from "./personal";
import LibraryPreview from "./LibraryPreview";

export default function SaveSelectionMaterial({api,disabled,selectionCount}:{api:ExcalidrawImperativeAPI|null;disabled:boolean;selectionCount:number}) {
  const [open,setOpen]=useState(false),[name,setName]=useState(""),[busy,setBusy]=useState(false),[preferred,setPreferred]=useState(true);
  const [elements,setElements]=useState<readonly ExcalidrawElement[]>([]);
  if(!selectionCount)return null;
  const save=async()=>{
    if(!api||!name.trim()||busy)return;setBusy(true);
    try{await savePersonalLibraryItem(elements,{name:name.trim(),aliases:[],preferred});await api.updateLibrary({libraryItems:await localLibrary(),merge:false});setOpen(false);toast.success("素材已保存，可在导航栏素材库中查看");}
    catch(error){toast.error(error instanceof Error?error.message:"保存失败");}finally{setBusy(false);}
  };
  return <Dialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}>
    <button disabled={disabled||!api} type="button" onClick={()=>{if(!api)return;setElements(selectedLibraryElements(api.getSceneElements(),api.getAppState().selectedElementIds));setName("");setPreferred(true);setOpen(true);}}
      className="editor-control flex h-8 items-center gap-1.5 px-2 text-xs"><BookmarkPlus className="size-4"/>保存为素材</button>
    <DialogContent className="sm:max-w-sm"><DialogTitle>保存为素材</DialogTitle><DialogDescription>为选中的图形起个名字，下次 AI 就能找到它。</DialogDescription>
      <LibraryPreview elements={elements} name={name}/>
      <form onSubmit={event=>{event.preventDefault();void save();}} className="flex flex-col gap-4">
        <label className="text-xs font-medium">素材名称<input autoFocus required maxLength={80} value={name} disabled={busy} onChange={e=>setName(e.target.value)} placeholder="例如 Docker、我的团队" className="setting-input mt-2"/></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={preferred} disabled={busy} onChange={e=>setPreferred(e.target.checked)}/>优先于同名基础素材</label>
        <button disabled={busy||!name.trim()} className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-40">{busy?"保存中…":"保存素材"}</button>
      </form>
    </DialogContent>
  </Dialog>;
}
