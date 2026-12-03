"use client";

import { useState, useEffect, useCallback } from "react";
import type { FlowDirection, ProjectRecord, EditorMode } from "@/lib/shared/types";
import { getProject, createProject, deleteProject } from "@/lib/projectApi";
import { useProjectPersistence } from './useProjectPersistence';

interface UseProjectManagerOptions {
  projectId: string;
  mode: EditorMode;
}

interface UseProjectManagerReturn {
  project: ProjectRecord | null;
  direction: FlowDirection;
  projectSaving: boolean;
  projectSaveError: boolean;
  projectLoaded: boolean;
  setDirection: (dir: FlowDirection) => void;
  persistProject: (updates: Record<string, unknown>, options?: { keepalive?: boolean; strict?: boolean }) => Promise<void>;
  renameProject: (name: string) => Promise<void>;
}

export function useProjectManager(options: UseProjectManagerOptions): UseProjectManagerReturn {
  const { projectId, mode } = options;

  const { project, direction, setDirection, projectSaving, projectSaveError, acceptProject, saveProject } = useProjectPersistence();
  const [projectLoaded, setProjectLoaded] = useState(!projectId);


  // 加载或创建项目
  useEffect(() => {
    let cancelled = false;

    const ensureProject = async () => {
      try {
        if (projectId) {
          const data = await getProject(projectId);
          if (cancelled) return;
          acceptProject(data);
          setProjectLoaded(true);
        } else {
          const newProject = await createProject({ lastMode: mode, direction: "TD" });
          if (cancelled) { await deleteProject(newProject.id); return; }
          acceptProject(newProject);
          setProjectLoaded(true);
        }
      } catch (error) {
        console.error("Failed to load/create project", error);
        if (!cancelled) setProjectLoaded(true);
      }
    };

    void ensureProject();
    return () => { cancelled = true; };
  }, [projectId, mode, acceptProject]);

  const persistProject = useCallback(async (updates: Record<string, unknown>, options?: { keepalive?: boolean; strict?: boolean }) => {
    if (!projectId) return;
    await saveProject(updates, options);
  }, [projectId, saveProject]);

  const renameProject = useCallback(async (name: string) => {
    await persistProject({ name }, { strict: true });
  }, [persistProject]);

  return {
    project,
    direction,
    projectSaving,
    projectSaveError,
    projectLoaded,
    setDirection,
    persistProject,
    renameProject,
  };
}
