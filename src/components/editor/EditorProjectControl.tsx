"use client";

import { Check, ChevronLeft, CircleAlert, LoaderCircle } from "lucide-react";
import type { ProjectRecord } from "@/lib/shared/types";
import ProjectNameDialog from "@/components/ProjectNameDialog";
import EditorModeBadge from '@/components/EditorModeBadge';

export default function EditorProjectControl({ project, name, mode, saving, saveError, en, onRename, onGoHome }: {
  project: ProjectRecord | null;
  name: string;
  mode: "excalidraw" | "mermaid";
  saving: boolean;
  saveError: boolean;
  en: boolean;
  onRename: (name: string) => Promise<void>;
  onGoHome: () => void;
}) {
  const status = en ? saving ? "Saving" : saveError ? "Save failed" : "Saved" : saving ? "保存中" : saveError ? "保存失败" : "已保存";
  const back = en ? "Back to workspace" : "返回工作台";
  return <>
    <div className="editor-project-control">
      <button type="button" className="editor-control editor-back-button" title={back} aria-label={back} onClick={onGoHome}><ChevronLeft size={21} strokeWidth={1.8}/></button>
      <EditorModeBadge mode={mode}/>
    </div>
    <div className="editor-project-title" role="group" aria-label={en ? "Current project" : "当前项目"}>
      <ProjectNameDialog key={project?.id} name={project?.name ?? ""} disabled={!project?.id || saving} onSave={onRename}>
        <span className="truncate" title={name}>{name}</span>
      </ProjectNameDialog>
    {project?.id && <span className={saveError ? "editor-project-error" : "editor-project-status"} role={saveError ? "alert" : "status"} title={status}>
      {saving ? <LoaderCircle size={14} className="animate-spin"/> : saveError ? <CircleAlert size={15}/> : <Check size={14}/>}
      <span className="sr-only">{status}</span>
    </span>}
    </div>
  </>;
}
