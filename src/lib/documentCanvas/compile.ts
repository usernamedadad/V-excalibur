'use client';
import { canvasDocumentSchema, type CanvasDocument } from './types';
import { layoutCanvasDocument } from './layout';
import { loadSkeletonFonts } from '../converter/loadSkeletonFonts';
import { loadMermaidFonts } from '../mermaidFonts';
import { EXCALIFONT_FAMILY } from '../constants';
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform';

export async function compileCanvasDocuments(input: CanvasDocument[], signal: AbortSignal) {
  signal.throwIfAborted();
  const fontSample = input.flatMap(doc => [doc.name, ...doc.blocks.flatMap(block => block.kind === 'table' ? block.rows.flat() : 'text' in block ? [block.text] : [])]).join('\n') + '\n0123456789 CODE';
  // Load every used subset before measuring, including Chinese in code and tables.
  await loadMermaidFonts(fontSample, true); signal.throwIfAborted();
  const sdk = await import('@excalidraw/excalidraw');
  await loadSkeletonFonts([{ type: 'text', text: fontSample, fontFamily: EXCALIFONT_FAMILY }], sdk.FONT_FAMILY);
  const widths = new Map<string, number>();
  const measure = (text: string, size: number) => {
    if (!text) return 0;
    const key = `${size}:${text}`;
    if (widths.has(key)) return widths.get(key)!;
    const measured = sdk.convertToExcalidrawElements([{ type: 'text', x: 0, y: 0, text, fontFamily: EXCALIFONT_FAMILY, fontSize: size }])[0];
    widths.set(key, measured.width);
    return measured.width;
  };
  let offsetY = 0, pages = 0;
  const files: Record<string, unknown> = {};
  const skeletons: Record<string, unknown>[] = [];
  for (const [index, value] of input.entries()) {
    signal.throwIfAborted();
    const doc = canvasDocumentSchema.parse(value);
    const images: Record<string, { width: number; height: number; fileId: string }> = {};
    for (const block of doc.blocks) {
      if (block.kind !== 'image' || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(block.url)) continue;
      const image = new Image(); image.src = block.url;
      await image.decode(); signal.throwIfAborted();
      const fileId = `doc-${doc.hash.slice(0, 10)}-${index}-${block.id}`;
      images[block.id] = { width: image.naturalWidth, height: image.naturalHeight, fileId };
      files[fileId] = { id: fileId, dataURL: block.url, mimeType: block.url.slice(5, block.url.indexOf(';')), created: Date.now(), lastRetrieved: Date.now() };
    }
    const layout = layoutCanvasDocument(doc, measure, `doc-${doc.hash.slice(0, 10)}-${index}`, images);
    skeletons.push(...layout.elements.map(element => ({ ...element, y: element.y + offsetY })));
    offsetY += layout.height + 120; pages += layout.pages;
  }
  if (skeletons.length > 12_000 || pages > 40) throw new Error('总内容超过 40 个笔记分区或 12000 个元素，请分批排版');
  signal.throwIfAborted();
  const primitives = sdk.convertToExcalidrawElements(skeletons.filter(element => element.type !== 'image') as ExcalidrawElementSkeleton[], { regenerateIds: false });
  const elements = sdk.restoreElements([...primitives, ...skeletons.filter(element => element.type === 'image')] as never, null);
  return { scene: { elements: elements as unknown as Record<string, unknown>[], files, appState: { viewBackgroundColor: '#ffffff' } }, pages };
}
