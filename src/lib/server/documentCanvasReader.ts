import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { assertBoundedDocx } from './documentText';
import { awaitWithSignal } from './boundedBody';
import { canvasDocumentSchema, codeLanguages, supportsDocumentLayout, type CanvasDocument, type DocumentBlock } from '../documentCanvas/types';
import { parseMarkdown } from '../documentCanvas/markdown';

async function docxBlocks(bytes: Buffer, signal: AbortSignal) {
  assertBoundedDocx(bytes);
  const mammoth = await import('mammoth');
  const result = await awaitWithSignal(mammoth.convertToHtml({ buffer: bytes }, {
    styleMap: ["p[style-name='Code'] => pre:fresh", "p[style-name='Source Code'] => pre:fresh"],
    includeDefaultStyleMap: true,
  }), signal);
  const { document } = parseHTML(`<html><body>${result.value}</body></html>`);
  document.body.querySelectorAll('br').forEach(br => br.replaceWith(document.createTextNode('\n')));
  const blocks: DocumentBlock[] = [];
  const add = (block: Record<string, unknown>) => blocks.push({ id: `block-${blocks.length}`, ...block } as DocumentBlock);
  function walk(element: Element, depth = 0) {
    signal.throwIfAborted();
    if (depth > 20) throw new Error('文档层级过深，请按章节拆分');
    const tag = element.tagName.toLowerCase(), text = element.textContent || '';
    if (/^h[1-6]$/.test(tag)) { add({ kind: 'heading', text, level: Number(tag[1]) }); return; }
    if (tag === 'pre') { add({ kind: 'code', text, language: '' }); return; }
    if (tag === 'table') {
      const cells = [...element.querySelectorAll('td,th')];
      if (cells.some(cell => Number(cell.getAttribute('colspan') || 1) > 1 || Number(cell.getAttribute('rowspan') || 1) > 1)) throw new Error('该文档含合并单元格，请先拆分单元格或导出为 Markdown 表格');
      add({ kind: 'table', rows: [...element.querySelectorAll('tr')].map(row => [...row.querySelectorAll('td,th')].map(cell =>
        cell.children.length ? [...cell.children].map(child => child.textContent || '').join('\n') : cell.textContent || '')) }); return;
    }
    if (tag === 'ul' || tag === 'ol') { [...element.children].forEach((child, index) => {
      const copy = child.cloneNode(true) as Element;
      copy.querySelectorAll('ul,ol').forEach(list => list.remove());
      add({ kind: 'list', text: `${tag === 'ol' ? `${index + 1}.` : '•'} ${copy.textContent || ''}`, depth });
      [...child.children].filter(node => ['UL', 'OL'].includes(node.tagName)).forEach(node => walk(node, depth + 1));
    }); return; }
    if (tag === 'img') { add({ kind: 'image', text: element.getAttribute('alt') || '', url: element.getAttribute('src') || '' }); return; }
    if (tag === 'p' && !element.querySelector('img')) { if (text) add({ kind: 'paragraph', text }); return; }
    if (tag === 'p') { [...element.childNodes].forEach(node => {
      if (node.nodeType === 1 && (node as Element).tagName === 'IMG') walk(node as Element, depth + 1);
      else if (node.textContent) add({ kind: 'paragraph', text: node.textContent });
    }); return; }
    [...element.children].forEach(child => walk(child, depth + 1));
  }
  [...document.body.children].forEach(child => walk(child));
  return { blocks, warnings: result.messages.map(message => message.message).slice(0, 20) };
}

export async function readCanvasDocument(file: File, signal: AbortSignal): Promise<CanvasDocument> {
  if (!file.size || file.size > 4 * 1024 * 1024) throw new Error('文档不能为空且不能超过 4MB');
  if (!supportsDocumentLayout(file.name)) throw new Error('保留内容排版支持 Markdown、TXT、源码和 DOCX；PDF 与链接暂用于根据资料画图');
  const bytes = Buffer.from(await awaitWithSignal(file.arrayBuffer(), signal));
  const extension = file.name.toLowerCase().split('.').pop()!;
  const hash = createHash('sha256').update(bytes).digest('hex');
  let source = '', blocks: DocumentBlock[], warnings: string[] = [];
  let format: CanvasDocument['format'];
  if (extension === 'docx') {
    const parsed = await docxBlocks(bytes, signal);
    blocks = parsed.blocks; warnings = parsed.warnings; format = 'docx';
    source = blocks.map(block => block.kind === 'table' ? block.rows.map(row => row.join('\t')).join('\n') : 'text' in block ? block.text : '').join('\n\n');
  } else {
    try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw new Error('文本编码无法读取，请另存为 UTF-8 后上传'); }
    if (source.length > 120_000) throw new Error('文档超过 12 万字符，请按章节拆分；尚未导入任何内容');
    format = ['md', 'markdown'].includes(extension) ? 'markdown' : extension === 'txt' ? 'text' : 'code';
    blocks = format === 'markdown' ? parseMarkdown(source) : format === 'code'
      ? [{ id: 'block-0', kind: 'code', text: source, language: codeLanguages[extension] || extension }]
      : source.split(/\r?\n\s*\r?\n/).map((text, index) => ({ id: `block-${index}`, kind: 'paragraph' as const, text }));
  }
  if (!blocks.length) throw new Error('文件中没有可排版的内容');
  if (blocks.some(block => block.kind === 'image' && !block.url.startsWith('data:image/'))) warnings.push('外部图片保留图注与地址，未自动下载；DOCX 内嵌图片可直接显示。');
  const parsed = canvasDocumentSchema.safeParse({ version: 1, name: file.name.slice(0, 160), format, hash, source, blocks, warnings });
  if (!parsed.success) throw new Error('文档结构或内容超出排版上限，请按章节拆分；未截断导入');
  return parsed.data;
}
