"use client";

import {NativeChatEditError} from '@/lib/excalidraw/native/chatEditAction';
import { useCallback, useRef, useState } from 'react';
import { storedSceneRevision } from '@/lib/diagram/planning/draftScene';
import { updateProject } from '@/lib/projectApi';
import { projectDraftSession } from '@/lib/projectDrafts';
import type { FlowDirection, ProjectRecord } from '@/lib/shared/types';

type ProjectUpdate = Parameters<typeof updateProject>[1];
type SaveOptions = Parameters<typeof updateProject>[2] & { strict?: boolean };

/** Each editor instance is scoped to one project and draft by its route boundary. */
export function useProjectPersistence(onError?: (error: unknown) => void) {
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [direction, setDirection] = useState<FlowDirection>('TD');
  const [projectSaving, setProjectSaving] = useState(false);
  const [projectSaveError, setProjectSaveError] = useState(false);
  const snapshot = useRef<ProjectRecord | null>(null);
  const acceptedScene = useRef<string | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const failedFields = useRef(new Set<string>());

  const acceptProject = useCallback((next: ProjectRecord) => {
    const previous = snapshot.current;
    if (previous && (previous.id !== next.id || projectDraftSession(previous) !== projectDraftSession(next))) {
      failedFields.current.clear();
      setProjectSaveError(false);
    }
    // Capture before the editor can mutate its initial elements in place.
    acceptedScene.current = next.lastMode === 'excalidraw' && next.excalidrawSource === 'native'
      ? storedSceneRevision(next) : undefined;
    snapshot.current = next;
    setProject(next);
    setDirection(next.direction || 'TD');
  }, []);

  const saveProject = useCallback(async (updates: ProjectUpdate, { strict = true, ...options }: SaveOptions = {}): Promise<ProjectRecord | undefined> => {
    const current = snapshot.current;
    if (!current) return;
    const id = current.id;
    const expectedDraftSessionId = updates.expectedDraftSessionId === undefined ? projectDraftSession(current) : updates.expectedDraftSessionId;
    const isCurrent = () => snapshot.current?.id === id && projectDraftSession(snapshot.current) === expectedDraftSessionId;
    const fields = Object.keys(updates).filter(key => key !== 'expectedDraftSessionId' && key !== 'expectedSceneRevision');

    pending.current += 1;
    setProjectSaving(true);
    const write = queue.current.then(async () => {
      try {
        options.signal?.throwIfAborted();
        // Read at dequeue so sequential writes build on the last successful transaction.
        // Guard metadata too: accepting a foreign snapshot would allow a stale autosave next.
        const expectedSceneRevision = updates.expectedSceneRevision ?? acceptedScene.current;
        const updated = await updateProject(id, { ...updates, expectedDraftSessionId, expectedSceneRevision }, options);
        if (!isCurrent()) return;
        fields.forEach(key => failedFields.current.delete(key));
        setProjectSaveError(failedFields.current.size > 0);
        // A committed transaction remains authoritative if cancellation arrives late.
        acceptProject(updated);
        return updated;
      } catch (error) {
        if (!options.signal?.aborted && isCurrent() && !(error instanceof NativeChatEditError)) {
          console.error('Failed to persist project', error);
          fields.forEach(key => failedFields.current.add(key));
          setProjectSaveError(true);
          onError?.(error);
        }
        if (strict) throw error;
      } finally {
        pending.current -= 1;
        if (!pending.current) setProjectSaving(false);
      }
    });
    queue.current = write.then(() => {}, () => {});
    return write;
  }, [acceptProject, onError]);

  return { project, acceptProject, direction, setDirection, projectSaving, projectSaveError, saveProject };
}
