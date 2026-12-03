"use client";
import { useRef,useState } from "react";
import { Archive, ChevronDown, Download, Upload, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { exportWorkspace,importWorkspace } from "@/lib/local/backup";
import { downloadFile } from "@/lib/export/download";
import { useLanguage } from "@/components/LanguageProvider";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
export default function WorkspaceBackup({onRestored}:{onRestored?:()=>void}) {
  const {locale}=useLanguage(),en=locale==="en";
  const input=useRef<HTMLInputElement>(null),[busy,setBusy]=useState(false);
  const backup=async()=>{setBusy(true);try{const data=await exportWorkspace();downloadFile(new Blob([JSON.stringify(data)],{type:"application/json"}),`AutoFlow-${new Date().toISOString().slice(0,10)}.autoflow.json`);}
    catch{toast.error("备份失败，当前数据没有修改");}finally{setBusy(false);}};
  const restore=async(file:File)=>{setBusy(true);try{const count=await importWorkspace(await file.text());toast.success(`已恢复 ${count} 个项目；同 ID 项目另存副本`);onRestored?.();}
    catch{toast.error("备份格式无效或存储不足，未覆盖现有数据");}finally{setBusy(false);}};
  return <>
    <Menu>
      <MenuTrigger disabled={busy} className="workbench-button is-outline">
        {busy ? <LoaderCircle size={15} className="animate-spin"/> : <Archive size={15}/>}
        {en ? 'Backup' : '备份'}<ChevronDown size={13}/>
      </MenuTrigger>
      <MenuContent>
        <MenuItem onClick={() => void backup()}><Download size={15}/>{en ? 'Export backup' : '导出备份'}</MenuItem>
        <MenuItem onClick={() => input.current?.click()}><Upload size={15}/>{en ? 'Import backup' : '导入备份'}</MenuItem>
      </MenuContent>
    </Menu>
    <input ref={input} type="file" accept=".json,.autoflow.json" className="hidden" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void restore(file);}}/>
  </>;
}
