"use client";
import {useEffect,type RefObject} from 'react';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import {toast} from 'sonner';

/** SDK 0.18 exposes only a whole-library callback, without import provenance.
 * Own the file-import boundary, while retaining its menu and native selection
 * save action. Never infer ownership from timestamps or matching geometry. */
export function useLibraryImportBoundary(host:RefObject<HTMLDivElement|null>,api:ExcalidrawImperativeAPI|null){
  useEffect(()=>{
    const node=host.current;if(!node||!api)return;
    let active=true;const forwarded=new WeakSet<Event>();
    const inputs=new Set<HTMLInputElement>();
    const importFile=async(file:File)=>{
      try{
        const {loadLibraryFromBlob}=await import('@excalidraw/excalidraw');
        const items=(await loadLibraryFromBlob(file)).map(item=>({...item,status:'published' as const}));
        if(!active)return;
        await api.updateLibrary({libraryItems:items,merge:true,openLibraryMenu:true});
      }catch(error){if(active)toast.error(error instanceof Error?error.message:'素材导入失败');}
    };
    const choose=()=>{
      const input=document.createElement('input');input.type='file';input.accept='.excalidrawlib,.json';input.hidden=true;
      input.dataset.testid='project-library-import';inputs.add(input);document.body.append(input);
      const remove=()=>{inputs.delete(input);input.remove();};
      input.oncancel=remove;
      input.onchange=()=>{const file=input.files?.[0];remove();if(file)void importFile(file);};
      input.click();
    };
    const select=(event:MouseEvent|KeyboardEvent)=>{
      if(!(event.target instanceof Element)||!event.target.closest('[data-testid="lib-dropdown--load"]'))return;
      if(event instanceof KeyboardEvent&&!['Enter',' '].includes(event.key))return;
      event.preventDefault();event.stopImmediatePropagation();choose();
    };
    const drop=(event:DragEvent)=>{
      if(forwarded.has(event))return;
      const file=event.dataTransfer?.files[0];if(!file)return;
      const libraryFile=/\.excalidrawlib$/i.test(file.name)||file.type==='application/vnd.excalidrawlib+json';
      if(!libraryFile&&!/\.(json|excalidraw)$/i.test(file.name))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(libraryFile){void importFile(file);return;}
      // Generic JSON can contain either a library or a drawing. Preserve the
      // original SDK scene-drop path after inspecting only the format marker.
      const data=new DataTransfer();Array.from(event.dataTransfer!.files).forEach(value=>data.items.add(value));
      const target=event.target,point={clientX:event.clientX,clientY:event.clientY};
      void file.text().then(text=>{try{return JSON.parse(text)?.type==='excalidrawlib';}catch{return false;}}).then(isLibrary=>{
        if(!active)return;
        if(isLibrary){void importFile(file);return;}
        const delegated=new DragEvent('drop',{...point,bubbles:true,cancelable:true,dataTransfer:data});
        forwarded.add(delegated);target?.dispatchEvent(delegated);
      }).catch(()=>{if(active)toast.error('文件读取失败，请重新导入');});
    };
    node.addEventListener('click',select,true);node.addEventListener('keydown',select,true);node.addEventListener('drop',drop,true);
    return()=>{active=false;node.removeEventListener('click',select,true);node.removeEventListener('keydown',select,true);node.removeEventListener('drop',drop,true);inputs.forEach(input=>input.remove());};
  },[host,api]);
}
