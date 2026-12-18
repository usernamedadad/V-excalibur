"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckSquare,
  Grid2X2,
  List,
  LoaderCircle,
  Pencil,
  Square,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import SearchField from '@/components/ui/SearchField';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ProjectThumbnail from "@/components/ProjectThumbnail";
import WorkspaceBackup from "@/components/WorkspaceBackup";
import { NewProjectAction } from "@/components/workbench/NewProject";
import SegmentedControl from "@/components/workbench/SegmentedControl";
import { downloadFile, safeExportName } from "@/lib/export/download";
import { isLegacyProject, legacyProjectXml } from "@/lib/local/legacyProject";
import { useLanguage } from "@/components/LanguageProvider";
import {
  deleteProject,
  listProjects,
  type EditorMode,
  type ProjectRecord,
  updateProject,
} from "@/lib/projectApi";

type Filter = "all" | EditorMode;

export default function ProjectsPage() {
  const { t,locale } = useLanguage();
  const en=locale==="en";
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [modal, setModal] = useState<ProjectsPageModal | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [target, setTarget] = useState<ProjectRecord | null>(null);
  const [name, setName] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setProjects(await listProjects());
    } catch {
      toast.error(en?"Could not load local projects.":"项目加载失败，请检查浏览器存储权限。");
    } finally {
      setLoading(false);
    }
  },[en]);
  useEffect(()=>{void reload();},[reload]);

  const editable = projects.filter(project => !isLegacyProject(project));
  const legacy = projects.filter(isLegacyProject);
  const counts = { all: editable.length, excalidraw: editable.filter(item => item.lastMode === 'excalidraw').length,
    mermaid: editable.filter(item => item.lastMode === 'mermaid').length };
  const openProject = (project: ProjectRecord) => {
    if (!isLegacyProject(project)) router.push(`/canvas/${project.lastMode}?project=${project.id}`);
  };
  const filtered = useMemo(() => projects.filter((project) => {
    if (isLegacyProject(project)) return false;
    if (filter !== "all" && project.lastMode !== filter) return false;
    return !search.trim() || project.name.toLowerCase().includes(search.trim().toLowerCase());
  }), [filter, projects, search]);
  const allFilteredSelected = filtered.length > 0 && filtered.every(project => selectedIds.includes(project.id));
  const selectAllFiltered = () => setSelectedIds(ids => allFilteredSelected
    ? ids.filter(id => !filtered.some(project => project.id === id))
    : [...new Set([...ids, ...filtered.map(project => project.id)])]);

  const openRename = (project: ProjectRecord) => { setTarget(project); setName(project.name); setModal("rename"); };
  const closeModal = () => { if (!working) { setModal(null); setTarget(null); } };

  const submitModal = async () => {
    if (working) return;
    setWorking(true);
    try {
      if (modal === "rename" && target && name.trim()) {
        const updated = await updateProject(target.id, { name: name.trim() });
        setProjects((items) => items.map((item) => item.id === updated.id ? updated : item));
        toast.success((en?"Project renamed":"项目已重命名"));
      }
      if (modal === "delete" && target) {
        await deleteProject(target.id);
        setProjects((items) => items.filter((item) => item.id !== target.id));
        toast.success((en?"Project deleted":"项目已删除"));
      }
      if (modal === "deleteSelected" && selectedIds.length > 0) {
        const results = await Promise.allSettled(selectedIds.map(id => deleteProject(id)));
        const deletedCount = results.filter(result => result.status === "fulfilled").length;
        const failedCount = results.length - deletedCount;
        await reload();
        setSelectedIds([]);
        setBatchMode(false);
        if (failedCount > 0) toast.error(en?`Deleted ${deletedCount}, failed to delete ${failedCount}.`:`已删除 ${deletedCount} 个，${failedCount} 个删除失败`);
        else toast.success(en?`Deleted ${deletedCount} projects`:`已删除 ${deletedCount} 个项目`);
      }
      setModal(null);
      setTarget(null);
    } catch {
      toast.error(en?"Could not update this project.":"项目更新失败，请重试。");
    } finally {
      setWorking(false);
    }
  };

  return (

      <AppShell title={t('nav.projects')}>
        <div className="page-frame projects-page space-y-4">
          <section className="wb-toolbar project-actions" aria-label={en?"Search and filter":"搜索与筛选"}>
            <SegmentedControl<Filter> label={en?"Project type":"项目类型"} value={filter} onChange={setFilter}
              options={(["all", "excalidraw", "mermaid"] as const).map(value => ({
                value, label: <>{value === "all" ? t("templates.all") : modeLabel(value)} <small>{loading ? '—' : counts[value]}</small></>,
              }))}/>
            <SearchField label={t('projects.search')} value={search} onValueChange={setSearch}/>
            {projects.length > 0 && <button type="button" className="workbench-button is-outline" aria-pressed={batchMode}
              onClick={() => { setBatchMode(value => !value); setSelectedIds([]); }}>
              <CheckSquare size={15}/>{batchMode ? (en?"Done":"退出批量管理") : (en?"Select":"批量管理")}
            </button>}
            <SegmentedControl label={en?"View":"显示方式"} value={view} onChange={setView} options={[
              { value: 'grid', label: <><Grid2X2 size={16}/><span className="sr-only">{t('projects.grid')}</span></> },
              { value: 'list', label: <><List size={16}/><span className="sr-only">{t('projects.list')}</span></> },
            ]}/>
            <WorkspaceBackup onRestored={() => void reload()}/>
          </section>
          {batchMode && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-white/10 dark:bg-slate-900/60"><span className="text-slate-600 dark:text-slate-300">{en?`${selectedIds.length} selected`:`已选择 ${selectedIds.length} 个项目`}</span><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={selectAllFiltered} disabled={working || filtered.length === 0} aria-pressed={allFilteredSelected} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">{allFilteredSelected ? (en?"Clear selection":"取消全选") : (en?"Select all":"全选")}</button><button type="button" onClick={() => setModal("deleteSelected")} disabled={selectedIds.length === 0 || working} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="size-3.5" />{en?"Delete selected":"删除所选"}</button></div></div>}
          {loading ? <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-400"><LoaderCircle className="size-4 animate-spin" />{t("projects.loading")}</div> : filtered.length === 0 ? <EmptyState hasFilter={Boolean(search || filter !== "all")} /> : view === "grid" ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map((project) => <ProjectCard key={project.id} project={project} onOpen={() => openProject(project)} onRename={() => openRename(project)} onDelete={() => { setTarget(project); setModal("delete"); }} batchMode={batchMode} selected={selectedIds.includes(project.id)} onToggle={() => setSelectedIds(ids => ids.includes(project.id) ? ids.filter(id => id !== project.id) : [...ids, project.id])} />)}</div> : <ProjectList projects={filtered} onOpen={openProject} onRename={openRename} onDelete={(project) => { setTarget(project); setModal("delete"); }} batchMode={batchMode} selectedIds={selectedIds} onToggle={id => setSelectedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])} />}
          {legacy.length > 0 && <section className="legacy-projects"><h3>{en?"Legacy files":"历史文件"}</h3>{legacy.map(project => <div key={project.id}><span>{project.name}<small>{en?"Export only":"旧格式 · 仅导出"}</small></span><button type="button" onClick={() => {try { downloadFile(new Blob([legacyProjectXml(project)], {type:"application/xml"}), safeExportName(project.name)+".drawio"); } catch {toast.error(en?"Could not export this file.":"无法导出此文件。");} }}>{en?"Export original":"导出原文件"}</button></div>)}</section>}
        </div>
        {modal && <Modal title={modal === "rename" ? (en?"Rename project":"重命名项目") : modal === "delete" ? (en?"Delete project":"删除项目") : (en?"Delete selected projects":"删除所选项目")} onClose={closeModal}>
          <form onSubmit={event => { event.preventDefault(); void submitModal(); }}>
            <ModalBody modal={modal} name={name} setName={setName} target={target} count={selectedIds.length}/>
            <div className="workbench-dialog-actions">
              <button type="button" onClick={closeModal} className="workbench-button" disabled={working}>{en?"Cancel":"取消"}</button>
              <button type="submit" disabled={working || (modal === "rename" && !name.trim())}
                className={`workbench-button is-primary${modal !== "rename" ? " project-danger-button" : ""}`}>
                {working && <LoaderCircle className="size-4 animate-spin"/>}{modal === "rename" ? (en?"Save":"保存名称") : (en?"Delete":"确认删除")}
              </button>
            </div>
          </form>
        </Modal>}
      </AppShell>

  );
}


function ProjectCard({ project, onOpen, onRename, onDelete, batchMode, selected, onToggle }: {
  project: ProjectRecord; onOpen: () => void; onRename: () => void; onDelete: () => void;
  batchMode: boolean; selected: boolean; onToggle: () => void;
}) {
  const en=useLanguage().locale==="en";
  return <article className={`project-card group relative rounded-2xl border bg-white p-3 shadow-sm transition dark:bg-slate-900/75 ${selected ? "border-rose-400 ring-2 ring-rose-100 dark:border-rose-400 dark:ring-rose-500/20" : "border-slate-200 dark:border-white/10"}`}>
    <button type="button" onClick={batchMode ? onToggle : onOpen} className="project-card-open block w-full text-left" aria-label={`${batchMode ? (en?'Select ':'选择') : (en?'Open ':'打开')}${project.name}`}>
      <ProjectThumbnail project={project} className="project-card-thumbnail h-52 bg-white" />
    </button>
    <div className="project-card-footer">
      <button type="button" className="project-card-meta min-w-0 flex-1 text-left" onClick={batchMode ? onToggle : onOpen}>
        <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">{project.name}</h3>
        <p className="mt-1 text-xs text-slate-400">{modeLabel(project.lastMode)} · {formatDate(project.updatedAt,en)}</p>
      </button>
      {!batchMode && <div className="project-card-actions flex shrink-0 items-center gap-1">
        <button type="button" onClick={onRename} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white" title={en?"Rename":"重命名"}><Pencil className="size-3.5" /></button>
        <button type="button" onClick={onDelete} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-white/10" title={en?"Delete":"删除"}><Trash2 className="size-3.5" /></button>
      </div>}
    </div>
    {batchMode && <button type="button" onClick={onToggle} aria-label={`${selected ? (en?"Deselect ":"取消选择") : (en?"Select ":"选择")}${project.name}`} aria-pressed={selected} className="absolute right-5 top-5 grid size-8 place-items-center rounded-lg border border-slate-200 bg-white/95 text-slate-500 shadow-sm transition hover:text-rose-600 dark:border-white/15 dark:bg-slate-900/95">
      {selected ? <CheckSquare className="size-4 text-rose-600" /> : <Square className="size-4" />}
    </button>}
  </article>;
}

function ProjectList({ projects, onOpen, onRename, onDelete, batchMode, selectedIds, onToggle }: { projects: ProjectRecord[]; onOpen: (project: ProjectRecord) => void; onRename: (project: ProjectRecord) => void; onDelete: (project: ProjectRecord) => void; batchMode: boolean; selectedIds: string[]; onToggle: (id: string) => void }) { const en=useLanguage().locale==="en";return <div className="project-list"><div className={`hidden gap-4 border-b border-slate-200 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 sm:grid ${batchMode ? "sm:grid-cols-[minmax(0,1fr)_140px_140px]" : "sm:grid-cols-[minmax(0,1fr)_140px_140px_90px]"}`}><span>{en?"Project":"项目"}</span><span>{en?"Canvas":"引擎"}</span><span>{en?"Updated":"更新时间"}</span>{!batchMode && <span />}</div>{projects.map((project) => { const selected = selectedIds.includes(project.id); return <div key={project.id} className={`grid gap-2 border-b border-slate-100 px-4 py-4 last:border-b-0 sm:items-center sm:gap-4 sm:px-5 dark:border-white/10 ${batchMode ? "sm:grid-cols-[minmax(0,1fr)_140px_140px]" : "sm:grid-cols-[minmax(0,1fr)_140px_140px_90px]"}`}><button type="button" onClick={() => batchMode ? onToggle(project.id) : onOpen(project)} className="flex min-w-0 items-center gap-3 text-left">{batchMode && (selected ? <CheckSquare className="size-4 shrink-0 text-rose-600" /> : <Square className="size-4 shrink-0 text-slate-400" />)}<ProjectThumbnail project={project} className="size-9 shrink-0 rounded-xl bg-slate-100 dark:bg-white/10" /><span className="truncate text-sm font-semibold text-slate-800 dark:text-white">{project.name}</span></button><span className="text-xs text-slate-500">{modeLabel(project.lastMode)}</span><span className="text-xs text-slate-400">{formatDate(project.updatedAt,en)}</span>{!batchMode && <span className="flex justify-end gap-1"><button type="button" onClick={() => onRename(project)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10" aria-label={en?"Rename":"重命名"}><Pencil className="size-3.5" /></button><button type="button" onClick={() => onDelete(project)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={en?"Delete":"删除"}><Trash2 className="size-3.5" /></button></span>}</div>; })}</div>; }

function EmptyState({ hasFilter }: { hasFilter: boolean }) {
  const { t } = useLanguage();
  return <div className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 text-center dark:border-white/15 dark:bg-white/5">
    <Archive className="size-7 text-slate-300"/>
    <h3 className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">{hasFilter ? t("projects.noMatch") : t("projects.empty")}</h3>
    <p className="mt-1 text-xs text-slate-400">{hasFilter ? t("projects.noMatchBody") : t("projects.emptyBody")}</p>
    {!hasFilter && <NewProjectAction className="mt-5"/>}
  </div>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="workbench-dialog">
    <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>{children}
  </DialogContent></Dialog>;
}

function ModalBody({ modal, name, setName, target, count }: {
  modal: ProjectsPageModal; name: string; setName: (value: string) => void; target: ProjectRecord | null; count: number;
}) {
  const en=useLanguage().locale==="en";
  if (modal !== "rename") {
    if(en)return <p>Delete {modal==="deleteSelected"?count+" selected projects":target?.name}? This cannot be undone.</p>;
    const subject = modal === "deleteSelected" ? `选中的 ${count} 个项目` : `项目“${target?.name || "未命名"}”`;
    return <p className="mb-4 text-sm leading-6 text-slate-500 dark:text-slate-400">确定要删除{subject}吗？此操作无法撤销。</p>;
  }
  return <label className="workbench-new-project-form mb-4">
    <span>{en?"Project name":"项目名称"}</span>
    <input autoFocus required value={name} onChange={event => setName(event.target.value)}/>
  </label>;
}

function modeLabel(mode: ProjectRecord["lastMode"]) { return mode === "mermaid" ? "Mermaid"  : "Excalidraw"; }
function formatDate(value:string,en:boolean) { const date = new Date(value);if(en)return date.toLocaleDateString('en',{month:'short',day:'numeric'}); const diff = Date.now() - date.getTime(); if (diff < 60_000) return "刚刚"; if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`; if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`; return date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }); }
type ProjectsPageModal = "rename" | "delete" | "deleteSelected";
