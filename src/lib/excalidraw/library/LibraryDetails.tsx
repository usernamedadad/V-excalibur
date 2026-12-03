"use client";
import { useEffect, useId, useState } from "react";
import type { LibraryMetadata } from "./metadata";
interface Props {name:string;metadata?:LibraryMetadata;busy:boolean;onSave:(input:Omit<LibraryMetadata,"updatedAt">)=>void}
export default function LibraryDetails({name,metadata,busy,onSave}:Props) {
  const id=useId();
  const [value,setValue]=useState(name),[aliases,setAliases]=useState(""),[preferred,setPreferred]=useState(false);
  useEffect(()=>{setValue(metadata?.name||name);setAliases(metadata?.aliases.join(", ")||"");setPreferred(!!metadata?.preferred);},[name,metadata]);
  return <form className="mt-5 flex flex-col gap-4" onSubmit={event=>{event.preventDefault();onSave({name:value.trim(),aliases:[...new Set(aliases.split(/[,，;；\n]/).map(text=>text.trim()).filter(Boolean))],preferred});}}>
    <label htmlFor={`${id}-name`} className="text-xs font-medium">素材名称<input id={`${id}-name`} maxLength={80} value={value} onChange={e=>setValue(e.target.value)} disabled={busy} className="setting-input mt-2" required/></label>
    <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={preferred} disabled={busy} onChange={e=>setPreferred(e.target.checked)} className="mt-1"/>AI 优先使用此素材</label>
    <p className="text-xs leading-5 text-slate-500">优先版本会替代同名素材，仅影响后续生成。</p>
    <details className="text-xs text-slate-500"><summary className="cursor-pointer">高级设置</summary><label htmlFor={`${id}-aliases`} className="mt-3 block">别名<input id={`${id}-aliases`} value={aliases} disabled={busy} onChange={e=>setAliases(e.target.value)} placeholder="例如 VSCode, Visual Studio Code" className="setting-input mt-2"/></label><p className="mt-2 leading-5">同一图案的其他叫法，帮助 AI 匹配。可留空，最多 10 个，用逗号分隔。</p></details>
    <button disabled={busy||!value.trim()} className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900">{busy?"保存中…":"保存设置"}</button>
  </form>;
}
