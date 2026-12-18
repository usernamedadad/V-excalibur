"use client";
import { useEffect, useId, useState } from "react";
import {useLanguage} from '@/components/LanguageProvider';
import type { LibraryMetadata } from "./metadata";
interface Props {name:string;metadata?:LibraryMetadata;busy:boolean;onSave:(input:Omit<LibraryMetadata,"updatedAt">)=>void}
export default function LibraryDetails({name,metadata,busy,onSave}:Props) {
  const en=useLanguage().locale==='en';
  const id=useId();
  const [value,setValue]=useState(name),[aliases,setAliases]=useState(""),[preferred,setPreferred]=useState(false);
  useEffect(()=>{setValue(metadata?.name||name);setAliases(metadata?.aliases.join(", ")||"");setPreferred(!!metadata?.preferred);},[name,metadata]);
  return <form className="mt-5 flex flex-col gap-4" onSubmit={event=>{event.preventDefault();onSave({name:value.trim(),aliases:[...new Set(aliases.split(/[,，;；\n]/).map(text=>text.trim()).filter(Boolean))],preferred});}}>
    <label htmlFor={id+'-name'} className="text-sm">{en?'Name':'素材名称'}
      <input id={id+'-name'} maxLength={80} value={value} onChange={e=>setValue(e.target.value)} disabled={busy} className="setting-input mt-2" required/>
    </label>
    <label htmlFor={id+'-aliases'} className="text-sm">{en?'Aliases (optional)':'别名（选填）'}
      <input id={id+'-aliases'} value={aliases} disabled={busy} onChange={e=>setAliases(e.target.value)} placeholder={en?'Up to 10, separated by commas':'最多 10 个，用逗号分隔'} className="setting-input mt-2"/>
    </label>
    <label className="flex items-start gap-2 text-sm leading-5"><input type="checkbox" checked={preferred} disabled={busy} onChange={e=>setPreferred(e.target.checked)} className="mt-1"/>
      {en?'Prefer this artwork when names match':'遇到同名素材时，AI 优先使用这一项'}
    </label>
    <button disabled={busy||!value.trim()} className="workbench-button is-primary">{busy?(en?'Saving…':'保存中…'):(en?'Save':'保存')}</button>
  </form>;
}
