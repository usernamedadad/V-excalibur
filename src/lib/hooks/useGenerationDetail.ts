"use client";

import { useState } from "react";
import type { DiagramDetailLevel } from "../diagram/ir/types";
import { generationDetail } from "../diagram/planning/generationPreferences";
import type { ProjectRecord } from "../shared/types";

export function useGenerationDetail(project: ProjectRecord | null,
  persist: (updates: Record<string, unknown>) => Promise<void>, fallback: DiagramDetailLevel = "standard") {
  const [selection, setSelection] = useState<{ id: string; value: DiagramDetailLevel }>();
  const detailLevel = selection && selection.id === project?.id ? selection.value : generationDetail(project, fallback);
  const changeDetailLevel = (value: DiagramDetailLevel) => {
    if (!project) return;
    setSelection({ id: project.id, value });
    void persist({ generationDetailLevel: value });
  };
  return { detailLevel, changeDetailLevel };
}
