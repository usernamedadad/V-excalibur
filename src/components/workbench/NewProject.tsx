"use client";

import { createContext, useContext, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Dialog as Primitive } from '@base-ui/react/dialog';
import { useRouter } from 'next/navigation';
import { LoaderCircle, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/components/LanguageProvider';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { createProject, type EditorMode } from '@/lib/projectApi';
import SegmentedControl from './SegmentedControl';

const ProjectDialogContext = createContext<ReturnType<typeof Primitive.createHandle> | null>(null);

export function NewProjectAction({ className = '', onClick }: Pick<ComponentProps<'button'>, 'className' | 'onClick'>) {
  const handle = useContext(ProjectDialogContext);
  const { t } = useLanguage();
  if (!handle) return null;
  return <DialogTrigger handle={handle} className={`workbench-button workbench-new-project ${className}`}
    aria-label={t('projects.new')} title={t('projects.new')} onClick={onClick}>
    <Plus aria-hidden="true" size={18}/><span>{t('projects.new')}</span>
  </DialogTrigger>;
}

export default function NewProject({ children }: { children: ReactNode }) {
  const [handle] = useState(() => Primitive.createHandle());
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const { t } = useLanguage();
  return <ProjectDialogContext.Provider value={handle}>
    {children}
    <Dialog handle={handle} open={open} onOpenChange={(next, details) => {
      if (working) { details.cancel(); return; }
      setOpen(next);
    }}>
      <DialogContent className="workbench-dialog">
        <DialogTitle>{t('projects.new')}</DialogTitle>
        <NewProjectForm working={working} onWorkingChange={setWorking} onClose={() => setOpen(false)}/>
      </DialogContent>
    </Dialog>
  </ProjectDialogContext.Provider>;
}

function NewProjectForm({ working, onWorkingChange, onClose }: {
  working: boolean; onWorkingChange: (working: boolean) => void; onClose: () => void;
}) {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const en = locale === 'en';
  const [name, setName] = useState('');
  const [mode, setMode] = useState<EditorMode>('excalidraw');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working || !name.trim()) return;
    onWorkingChange(true);
    try {
      const project = await createProject({ name: name.trim(), lastMode: mode, direction: 'TD' });
      router.push(`/canvas/${mode}?mode=new&project=${project.id}`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : (en ? 'Could not create project' : '创建项目失败'));
    } finally { onWorkingChange(false); }
  };

  return <form className="workbench-new-project-form" onSubmit={event => void submit(event)}>
    <label>{en ? 'Project name' : '项目名称'}
      <input autoFocus required value={name} onChange={event => setName(event.target.value)}
        disabled={working} placeholder={en ? 'e.g. Sign-in flow' : '例如：用户登录流程'}/>
    </label>
    <SegmentedControl<EditorMode> label={en ? 'Drawing mode' : '选择引擎'} value={mode} onChange={setMode} disabled={working}
      options={[{ value: 'excalidraw', label: 'Excalidraw' }, { value: 'mermaid', label: 'Mermaid' }]}/>
    <div className="workbench-dialog-actions">
      <button type="button" className="workbench-button" disabled={working} onClick={onClose}>{t('common.cancel')}</button>
      <button type="submit" className="workbench-button is-primary" disabled={working || !name.trim()}>
        {working && <LoaderCircle size={15} className="animate-spin"/>}{en ? 'Create and open' : '创建并打开'}
      </button>
    </div>
  </form>;
}
