import { createProject } from '@/lib/projectApi';
import { drawingTemplates } from './templates';

// Only bundled files from the catalog may seed a project. A link is never a fetch URL.
export async function createTemplateProject(id: string, en: boolean, signal: AbortSignal) {
  const item = drawingTemplates.find(template => template.id === id && !template.archived);
  if (!item?.nativeFile || item.mode !== 'excalidraw') throw new Error('Unknown drawing');
  const response = await fetch(item.nativeFile, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
  if (!response.ok) throw new Error('Missing drawing');
  const scene = await response.json();
  if (scene?.type !== 'excalidraw' || !Array.isArray(scene.elements) || !scene.elements.length ||
    !scene.elements.every((element: { id?: string; type?: string }) => element?.id && element.type)) {
    throw new Error('Invalid drawing');
  }
  const { elements, appState, files } = scene;
  return createProject({ name: item.title[en ? 1 : 0], initialScene: { elements, appState, files } }, { signal });
}
