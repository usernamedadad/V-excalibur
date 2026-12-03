import type { ProjectRecord } from "@/lib/projectApi";
import type { ChatMessage } from '@/lib/shared/types';

export type Message = ChatMessage;

export interface ExcalidrawProjectState {
  project: ProjectRecord | null;
  projectSaving: boolean;
  projectLoaded: boolean;
  direction: "TD" | "LR";
  mermaidCode: string;
}

export type ExcalidrawApi = any;
