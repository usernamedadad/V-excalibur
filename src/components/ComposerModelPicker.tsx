"use client";

import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import {ChevronDown,Cpu,KeyRound,Settings2} from 'lucide-react';
import {toast} from 'sonner';
import {useComposerModels} from '@/lib/hooks/useComposerModels';
import {Menu,MenuContent,MenuItem,MenuRadioGroup,MenuRadioItem,MenuSeparator,MenuTrigger} from './ui/menu';
import './ComposerModelPicker.css';

const ModelSettingsDialog=dynamic(()=>import('@/app/settings/ModelSettingsDialog'),{ssr:false});

export default function ComposerModelPicker({disabled,en}:{disabled:boolean;en:boolean}){
  const state=useComposerModels();
  const [open,setOpen]=useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
  const label=state.selection.source==='custom'
    ?state.customReady?state.customModelId:en?'Configure model':'配置模型'
    :state.active?.label||state.selectedId||(en?'Built-in model':'内置模型');
  const choose=(value:unknown)=>{
    if(disabled||typeof value!=='string')return;
    try{
      if(value==='custom')state.select({source:'custom'});
      else if(value.startsWith('shared:'))state.select({source:'shared',modelId:value.slice(7)});
      setOpen(false);
    }catch{toast.error(en?'Could not save the model selection.':'无法保存模型选择。');}
  };
  return <>
    <Menu open={open&&!disabled} onOpenChange={value=>{setOpen(value);if(value)void state.refresh();}} modal={false}>
      <MenuTrigger ref={trigger} type="button" disabled={disabled} className="composer-model-trigger"
        aria-label={`${en?'Choose drawing model':'选择绘图模型'} · ${label}`} title={`${en?'Drawing model':'绘图模型'} · ${label}`}>
        <Cpu size={14} aria-hidden="true"/><span>{label}</span><ChevronDown size={12} aria-hidden="true"/>
      </MenuTrigger>
      <MenuContent side="top" align="end" className="composer-model-menu" aria-label={en?'Drawing models':'绘图模型'}>
        <p className="composer-model-menu-label">{en?'Drawing model':'绘图模型'}</p>
        <MenuRadioGroup value={state.value} onValueChange={choose}>
          {state.customReady&&<MenuRadioItem value="custom"><KeyRound size={15} aria-hidden="true"/>
            <span className="composer-model-option"><span>{state.customModelId}</span><small>{en?'Custom API':'自定义 API'}</small></span>
          </MenuRadioItem>}
          {state.models.map(model=><MenuRadioItem key={model.id} value={`shared:${model.id}`} disabled={state.failed||!model.available}>
            <Cpu size={15} aria-hidden="true"/><span className="composer-model-option"><span>{model.label}</span>
              <small>{state.failed||!model.available?(en?'Built-in · Unavailable':'内置 · 暂不可用'):model.supportsImage?(en?'Built-in · Text and images':'内置 · 文字和图片'):(en?'Built-in · Text only':'内置 · 仅文字')}</small>
            </span>
          </MenuRadioItem>)}
        </MenuRadioGroup>
        {!state.models.length&&<p className="composer-model-menu-label" role="status">{state.loading?(en?'Loading…':'正在读取…'):(en?'Built-in models unavailable':'内置模型暂不可用')}</p>}
        <MenuSeparator className="composer-model-separator"/>
        <MenuItem onClick={()=>{setOpen(false);setSettingsOpen(true);}}><Settings2 size={15} aria-hidden="true"/>{en?'Manage models…':'管理模型…'}</MenuItem>
      </MenuContent>
    </Menu>
    {settingsOpen&&<ModelSettingsDialog open onOpenChange={value=>{
      setSettingsOpen(value);
      if(!value)requestAnimationFrame(()=>trigger.current?.focus());
    }}>{null}</ModelSettingsDialog>}
  </>;
}
