'use client';
import { useEffect, useRef } from 'react';
import { claimHomeImageLaunch } from '../attachments/homeImageLaunch';
import type { PendingAttachment } from '../attachments/task';

export function useHomeImageLaunch(options: {
  projectId: string; ready: boolean;
  restore: (items: PendingAttachment[]) => void;
  restorePrompt: (prompt: string) => void;
  send: (items: PendingAttachment[], prompt: string) => Promise<boolean | undefined>;
}) {
  const latest = useRef(options); latest.current = options;
  const handled = useRef('');
  useEffect(() => {
    if (!options.ready || !options.projectId || handled.current === options.projectId) return;
    let cancelled = false;
    const controller = new AbortController();
    const projectId = options.projectId;
    void (async () => {
      const draft = await claimHomeImageLaunch(projectId,controller.signal);
      if (cancelled || latest.current.projectId !== projectId) return;
      handled.current = projectId;
      if (!draft) return;
      latest.current.restorePrompt(draft.prompt);
      if (draft.imageLaunchState !== 'queued') { latest.current.restore(draft.attachments); return; }
      await latest.current.send(draft.attachments, draft.prompt);
    })().catch(() => { /* The durable draft is retained for reopening/retrying. */ });
    return () => { cancelled = true;controller.abort(); };
  }, [options.projectId, options.ready]);
}
