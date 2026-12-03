"use client";

import {useCallback,useEffect,useRef,useState} from 'react';
import {getLocalModelConfig,getModelSelection,hasLocalModel,MODEL_CHANGE_EVENT,saveModelSelection,type ModelSelection} from '@/lib/modelConfig';
import type {SharedModelStatus} from '@/lib/shared/experienceModels';

function snapshot(){
  const config=getLocalModelConfig();
  return {selection:getModelSelection(config),customReady:hasLocalModel(config),customModelId:config.modelId};
}

export function useComposerModels(){
  const [local,setLocal]=useState<{selection:ModelSelection;customReady:boolean;customModelId:string}>({
    selection:{source:'shared'},customReady:false,customModelId:'',
  });
  const [status,setStatus]=useState<SharedModelStatus|null>(null);
  const [loading,setLoading]=useState(true);
  const [failed,setFailed]=useState(false);
  const request=useRef<AbortController|null>(null);
  const refresh=useCallback(async()=>{
    request.current?.abort();
    const controller=new AbortController();request.current=controller;
    setLoading(true);
    try{
      const response=await fetch('/api/experience',{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error('unavailable');
      const next=await response.json() as SharedModelStatus;
      if(!controller.signal.aborted){setStatus(next);setFailed(false);}
    }catch{if(!controller.signal.aborted)setFailed(true);}
    finally{if(!controller.signal.aborted)setLoading(false);}
  },[]);
  useEffect(()=>{
    const sync=()=>setLocal(snapshot());
    const storage=(event:StorageEvent)=>{if(!event.key||['autoflow:model','autoflow:modelSelection'].includes(event.key))sync();};
    sync();void refresh();
    window.addEventListener(MODEL_CHANGE_EVENT,sync);
    window.addEventListener('storage',storage);
    window.addEventListener('autoflow:experience-refresh',refresh);
    return ()=>{
      request.current?.abort();
      window.removeEventListener(MODEL_CHANGE_EVENT,sync);
      window.removeEventListener('storage',storage);
      window.removeEventListener('autoflow:experience-refresh',refresh);
    };
  },[refresh]);
  const models=status?.models??[];
  const selectedId=local.selection.source==='shared'?local.selection.modelId:undefined;
  const active=local.selection.source==='shared'
    ?models.find(model=>selectedId?model.id===selectedId:model.isDefault):undefined;
  const value=local.selection.source==='custom'?'custom':active||selectedId?`shared:${active?.id??selectedId}`:'';
  const select=(next:ModelSelection)=>{
    if(next.source==='custom'&&!local.customReady)return;
    if(next.source==='shared'&&(failed||!models.some(model=>model.id===next.modelId&&model.available)))return;
    saveModelSelection(next);
  };
  return {...local,models,loading,failed,value,active,selectedId,select,refresh};
}
