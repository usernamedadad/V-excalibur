import type { DiagramDetailLevel, DiagramDocument, DiagramProjectionKind, ProjectMigrationState } from "@/lib/diagram/ir/types";
import type { VisualDocument } from "@/lib/visual/types";

export type FlowDirection = "TD" | "LR" | "BT" | "RL";
export type EditorMode = "excalidraw" | "mermaid";
/** Read-only compatibility for existing local files, never a creation option. */
export type StoredEditorMode = EditorMode | "drawio";

export interface ChatMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
  pending?: boolean;
  nativeEdit?:import('../excalidraw/native/chatEditAction').NativeChatEdit;
  nativeEditProposal?:import('../excalidraw/native/chatEditProposal').NativeChatEditProposal;
  progress?: string;
  imageUrl?: string;
  attachment?: { id: string; batchId: string; name: string; status: 'processing' | 'done' | 'error' | 'cancelled'; error?: string };
  code?: string;
  codeLanguage?: string;
  durationMs?: number;
  diagnostics?: string;
  libraryActivity?:import('./libraryActivity').LibraryActivity;
}

export interface UploadedImage {
  url: string;
  name: string;
}

export interface ContextSource {
  id: string;
  type: "file" | "link";
  name: string;
  content: string;
  url?: string;
}

export interface AssetRecord extends ContextSource {
  createdAt: string;
  updatedAt: string;
}

export type VersionSource = "ai" | "user" | "autosave" | "restore";

export interface ProjectVersionRecord {
  id: string;
  projectId: string;
  versionNumber: number;
  snapshot: ProjectRecord;
  source: VersionSource;
  label?: string;
  createdAt: string;
}

export interface ProjectVersionSummary {
  id: string;
  projectId: string;
  projectName: string;
  versionNumber: number;
  source: VersionSource;
  label?: string;
  createdAt: string;
}

export interface ProjectRecord {
  nativeComposition?:import('../excalidraw/composition/document').NativeCompositionDocument|null;
  documentCanvas?: import('../documentCanvas/types').CanvasDocument[];
  id: string;
  draftId?: string;
  draftSessionId?: string;
  draftTitle?: string;
  draftCreatedAt?: string;
  name: string;
  nameSource?: "initial" | "generated" | "user";
  generationDetailLevel?: DiagramDetailLevel;
  createdAt: string;
  updatedAt: string;
  direction: FlowDirection;
  lastMode: StoredEditorMode;
  prompt?: string;
  contextSources?: ContextSource[];
  referenceImages?: UploadedImage[];
  excalidrawData?: { elements?: Record<string, unknown>[]; appState?: Record<string, unknown>; files?: Record<string, unknown> };
  excalidrawSource?: "native" | "diagram" | "visual";
  excalidrawStyle?: 'original' | 'comic' | 'pop' | 'clean' | 'modern' | 'sketch';
  excalidrawCorners?: 'original' | 'rounded' | 'square';
  excalidrawOriginalBackground?: string;
  mermaidCode?: string;
  mermaidAppearance?: "studio" | "soft" | "sketch";
  skeletonElements?: Record<string, unknown>[];
  messages?: ChatMessage[];
  diagramDocument?: DiagramDocument;
  visualDocument?: VisualDocument;
  activeProjection?: DiagramProjectionKind;
  migration?: ProjectMigrationState;
}

export interface LLMConfigPublic {
  modelId: string;
  baseUrl: string;
  hasApiKey: boolean;
  hasUserApiKey: boolean;
  source: "user" | "system";
  updatedAt: string | null;
}

export interface LLMConfigUpdate {
  apiKey?: string;
  modelId: string;
  baseUrl: string;
}

export interface SelectionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Viewport {
  zoom: number;
  scrollX: number;
  scrollY: number;
}
