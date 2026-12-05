import { createProject, updateProject, deleteProject } from "@/lib/projectApi";
import type { DiagramDetailLevel } from "@/lib/diagram/ir/types";
import type { FlowDirection } from "@/lib/shared/types";
import { resolveHomeAttachments } from "@/lib/resolveHomeAttachments";
import { createAttachmentRun } from "./run";
import type { AttachmentTask } from "./task";
import type { AttachmentDestination, PreparedImage } from "./destination";
import type { AttachmentContext } from "./context";
import { commitPreparedImage } from "../local/attachmentImage";
import { attachmentProjectRevision } from "./destination";
import { prepareNativeDiagram } from './prepareAutoImage';
import { prepareImageBatch } from './prepareImageBatch';
import { validateMermaidSource } from '../validateMermaidSource';
import type { ImageWorkflowOptions } from '../shared/imageWorkflow';
import { carryInstruction } from '../stores/instructionStore';

/** Prepare current-canvas image tasks without creating or mutating a project. */
export async function executeAttachmentTask(task: AttachmentTask, options: {
  signal: AbortSignal; direction: FlowDirection; detailLevel: DiagramDetailLevel;
  destination?: AttachmentDestination;
  commit?: (prepared: PreparedImage, file: File, destination: "replace" | "insert", signal: AbortSignal) => Promise<void>;
  contextCommit?: (context: AttachmentContext, signal: AbortSignal) => Promise<void>;
  homeDiagramCommit?: (code: string, prompt: string, signal: AbortSignal) => Promise<void>;
} & ImageWorkflowOptions): Promise<string> {
  const { signal } = options;
  signal.throwIfAborted();
  if (task.kind === 'document_layout') {
    const { executeDocumentLayout } = await import('./documentLayout');
    return executeDocumentLayout(task.items, signal);
  }
  let destination = options.destination || "new";
  if (task.kind === 'auto_image') {
    const {prepared,references} = await prepareImageBatch(task,signal,options);
    if (destination === 'context') {
      if (prepared.kind === 'diagram' && options.contextCommit) {
        await options.contextCommit({contextSources:[...references.contextSources,{id:task.item.id,type:'file',name:task.item.name,content:prepared.mermaid_code}],referenceImages:references.referenceImages},signal);
        return '';
      }
      destination = 'new'; // Raster/vector content opens in its supported editor; the Mermaid project is preserved.
    }
    if (prepared.kind === 'diagram' && task.mode === 'mermaid' && destination === 'new') {
      await validateMermaidSource(prepared.mermaid_code,'studio',signal);
      if (options.homeDiagramCommit) {
        await options.homeDiagramCommit(prepared.mermaid_code,task.prompt,signal);
        return '';
      }
      const project = await createProject({name:task.item.name,lastMode:'mermaid'},{signal});
      try { await updateProject(project.id,{mermaidCode:prepared.mermaid_code,prompt:task.prompt,startNewDraft:true},{signal}); }
      catch(error) { await deleteProject(project.id); throw error; }
      return `/canvas/mermaid?project=${encodeURIComponent(project.id)}`;
    }
    const scene = prepared.kind === 'diagram' ? await prepareNativeDiagram(prepared.mermaid_code,task.prompt,signal,options) : prepared;
    signal.throwIfAborted();
    options.onProgress?.({stage:'saving'});
    if (destination !== 'new') {
      if (!options.commit) throw new Error('当前画布尚未就绪');
      await options.commit(scene,task.item.file!,destination === 'replace' ? 'replace' : 'insert',signal);
      return '';
    }
    const project = await createProject({name:task.item.name.replace(/\.[^.]+$/,''),lastMode:'excalidraw'},{signal});
    try { await commitPreparedImage(project.id,await attachmentProjectRevision(project),scene,task.item.file!,'replace',signal); }
    catch(error) { await deleteProject(project.id); throw error; }
    return `/canvas/excalidraw?project=${encodeURIComponent(project.id)}`;
  }
  if (destination === "context") {
    if (task.kind !== "diagram" || !options.contextCommit) throw new Error("Current-project context is not available");
    const context = await resolveHomeAttachments(task.items, signal);
    signal.throwIfAborted();
    await options.contextCommit(context, signal);
    signal.throwIfAborted();
    return ""; // Keep the live editor; do not create a project or start generation implicitly.
  }
  if (destination !== "new" && (!options.commit || task.kind === "diagram")) {
    throw new Error("This attachment task only supports a new project");
  }
  const references = await resolveHomeAttachments(task.items, signal);
  signal.throwIfAborted();
  const project = await createProject({ lastMode: task.mode, direction: options.direction }, { signal });
  try {
    signal.throwIfAborted();
    await updateProject(project.id, { prompt: task.prompt, ...references }, { signal });
    signal.throwIfAborted();
    carryInstruction(project.id, options.drawingInstruction);
    return `/canvas/${task.mode}?${new URLSearchParams({ project: project.id, generate: '1' })}`;
  } catch (error) {
    // Only our own new project, never a user's existing canvas. Best-effort cleanup.
    const cleanup = createAttachmentRun(5_000);
    void deleteProject(project.id, { signal: cleanup.signal }).catch(() => {}).finally(cleanup.dispose);
    throw error;
  }
}
