"use client";
import {useCallback,useEffect,useRef} from "react";
import type {ExcalidrawImperativeAPI,LibraryItems} from "@excalidraw/excalidraw/types";
import {toast} from "sonner";
import {localLibrary} from "./load";
import {createLibraryPersistence} from "./personal";
export function useLocalLibrary(api:ExcalidrawImperativeAPI|null) {
  const writer=useRef<ReturnType<typeof createLibraryPersistence>|null>(null);
  useEffect(()=>{
    if(!api)return;let cancelled=false;writer.current=null;
    void localLibrary().then(async items=>{if(cancelled)return;await api.updateLibrary({libraryItems:items,merge:false});if(!cancelled)writer.current=createLibraryPersistence(items);})
      .catch(()=>toast.error("素材库加载失败，请重开画布重试"));
    return()=>{cancelled=true;writer.current=null;};
  },[api]);
  return useCallback((items:LibraryItems)=>{
    if(!writer.current)return;
    void writer.current(items).catch(()=>{toast.error("素材库保存失败，请导出素材备份");});
  },[]);
}
