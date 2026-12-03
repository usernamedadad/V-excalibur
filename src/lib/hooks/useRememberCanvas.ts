"use client";
import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { rememberCanvas } from '../local/lastCanvas';

export function useRememberCanvas(projectId?: string) {
  const pathname = usePathname();
  const routeProject = useSearchParams().get('project');
  useEffect(() => {
    if (!projectId || routeProject !== projectId) return;
    if (!['/canvas/excalidraw', '/canvas/mermaid'].includes(pathname)) return;
    void rememberCanvas(projectId, pathname.endsWith('/mermaid') ? 'mermaid' : 'excalidraw').catch(() => {});
  }, [projectId, pathname, routeProject]);
}

