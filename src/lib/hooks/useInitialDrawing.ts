"use client";

import { useEffect, useRef } from 'react';
import type { EditorMode, ProjectRecord } from '@/lib/shared/types';

export function useInitialDrawing({ project, mode, ready, generate, restorePrompt }: {
  project: ProjectRecord | null;
  mode: EditorMode;
  ready: boolean;
  generate: (prompt: string) => Promise<void>;
  restorePrompt: (prompt: string) => void;
}) {
  const handled = useRef(false);
  useEffect(() => {
    if (!ready || !project || handled.current || project.lastMode !== mode) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('project') !== project.id || url.searchParams.has('draft')) return;
    handled.current = true;

    // Earlier versions included the prompt in the URL. Its presence is only a
    // launch signal for an existing local project; content comes from storage.
    const requested = url.searchParams.get('generate') === '1' || url.searchParams.has('prompt');
    if (requested) {
      url.searchParams.delete('generate');
      url.searchParams.delete('prompt');
      window.history.replaceState(window.history.state, '', url);
    }

    const hasDrawing = mode === 'mermaid' ? Boolean(project.mermaidCode?.trim())
      : Boolean(project.excalidrawData?.elements?.length || project.visualDocument || project.diagramDocument || project.documentCanvas?.length);
    const prompt = project.prompt?.trim();
    if (!prompt || hasDrawing || project.messages?.length) return;
    if (requested) void generate(prompt);
    else restorePrompt(prompt);
  }, [project, mode, ready, generate, restorePrompt]);
}
