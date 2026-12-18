"use client";

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { createTemplateProject } from './templateProject';

export function useTemplateProject(en: boolean) {
  const router = useRouter();
  const pending = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState<string>();

  useEffect(() => () => pending.current?.abort(), []);

  async function open(id: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setOpening(id);
    try {
      const project = await createTemplateProject(id, en, controller.signal);
      if (!controller.signal.aborted) router.push(`/canvas/excalidraw?project=${project.id}`);
    } catch {
      if (controller.signal.aborted) return;
      pending.current = null;
      setOpening(undefined);
      toast.error(en ? 'Could not open the drawing. Check your connection and browser storage.'
        : '无法打开图稿，请检查网络和浏览器存储后重试。');
    }
  }

  return { opening, open };
}
