"use client";

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FilePlus2, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { createProject, type EditorMode, type ProjectRecord } from '@/lib/projectApi';

export default function QuickNewProject({ mode, disabled, en, beforeCreate }: {
  mode: EditorMode;
  disabled: boolean;
  en: boolean;
  beforeCreate?: () => Promise<ProjectRecord>;
}) {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const locked = useRef(false);
  const label = en ? 'New project' : '新建项目';
  const create = async () => {
    if (disabled || locked.current) return;
    locked.current = true;
    setWorking(true);
    try {
      const current = await beforeCreate?.();
      const project = await createProject({ lastMode: mode, direction: current?.direction || 'TD' });
      router.push(`/canvas/${mode}?mode=new&project=${project.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : (en ? 'Could not create project.' : '无法新建项目，请重试。'));
      locked.current = false;
      setWorking(false);
    }
  };
  return <button type="button" className="editor-control editor-icon-button editor-new-project"
    onClick={() => void create()} disabled={disabled || working} aria-busy={working} aria-label={label} title={label}>
    {working ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true"/> : <FilePlus2 className="size-4" aria-hidden="true"/>}
  </button>;
}
