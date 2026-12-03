import { createProject, updateProject, deleteProject } from '../projectApi';
import type { PendingAttachment } from './task';
import { attachmentJson, createAttachmentRun } from './run';
import { canvasDocumentSchema, type CanvasDocument } from '../documentCanvas/types';

/** All parsing and measurement completes before a project is created. No model call. */
export async function executeDocumentLayout(items: PendingAttachment[], signal: AbortSignal) {
  const observe = (phase: string) => {
    const callback = (globalThis as unknown as Record<symbol, ((phase: string) => void) | undefined>)[Symbol.for('autoflow.documentLayoutObserver')];
    callback?.(phase);
  };
  observe('parsing');
  const documents: CanvasDocument[] = [];
  for (const item of items) {
    if (!item.file) throw new Error('文档文件已失效，请重新上传');
    const form = new FormData(); form.append('file', item.file);
    documents.push(canvasDocumentSchema.parse(await attachmentJson('/api/document-canvas', { method: 'POST', body: form }, signal)));
  }
  const { compileCanvasDocuments } = await import('../documentCanvas/compile');
  observe('measuring');
  const { scene, pages } = await compileCanvasDocuments(documents, signal);
  signal.throwIfAborted();
  const name = documents[0].name.replace(/\.[^.]+$/, '');
  const project = await createProject({ name, lastMode: 'excalidraw' }, { signal });
  observe('saving');
  try {
    const warnings = [...new Set(documents.flatMap(doc => doc.warnings))];
    await updateProject(project.id, { excalidrawSource: 'native', excalidrawStyle: 'original', excalidrawCorners: 'original',
      activeProjection: 'excalidraw', excalidrawData: scene, documentCanvas: documents, startNewDraft: true,
      messages: [{ role: 'user', content: `原文手绘排版：${documents.map(doc => doc.name).join('、')}` },
        { role: 'assistant', content: `文档已排成 ${pages} 个手绘分区。标题、正文、代码和表格可在画布上编辑。${warnings.length ? '\n' + warnings.join('\n') : ''}` }],
    }, { signal });
    observe('saved');
    return `/canvas/excalidraw?project=${encodeURIComponent(project.id)}`;
  } catch (error) {
    const cleanup = createAttachmentRun(5000);
    try { await deleteProject(project.id, { signal: cleanup.signal }); } finally { cleanup.dispose(); }
    throw error;
  }
}
