import type { EditorMode } from '../shared/types';
import { workspace } from './database';

const key = 'last-opened-canvas';
export interface LastCanvas { projectId: string; mode: EditorMode }
const valid = (value: unknown): value is LastCanvas => Boolean(value && typeof value === 'object'
  && typeof (value as LastCanvas).projectId === 'string'
  && ['excalidraw', 'mermaid'].includes((value as LastCanvas).mode));

/** Record visits separately from edits; reopening an old project still makes it the last canvas. */
export async function rememberCanvas(projectId: string, mode: EditorMode) {
  await workspace.settings.put({ id: key, value: { projectId, mode } });
}
export async function readLastCanvas(): Promise<LastCanvas | undefined> {
  const saved = (await workspace.settings.get(key))?.value;
  if (valid(saved) && await workspace.projects.get(saved.projectId)) return saved;
  return undefined;
}
export const lastCanvasUrl = (canvas: LastCanvas) => `/canvas/${canvas.mode}?project=${encodeURIComponent(canvas.projectId)}`;
