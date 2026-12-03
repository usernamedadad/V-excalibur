import { awaitWithSignal } from './boundedBody';

export const MAX_REFERENCE_CHARS = 50_000;
export function boundedReference(text: string, notice = ''): string {
  const value = text.trim();
  const warnings = [notice, value.length > MAX_REFERENCE_CHARS ? '内容超过读取上限，仅保留前 5 万字' : ''].filter(Boolean);
  const prefix = warnings.length ? `【读取说明：${warnings.join('；')}】\n` : '';
  return prefix + value.slice(0, MAX_REFERENCE_CHARS - prefix.length);
}

/** Check central-directory sizes before a ZIP parser expands a DOCX archive. */
export function assertBoundedDocx(bytes: Buffer) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < Math.max(0, bytes.length - 65_557) || end + 22 > bytes.length) throw new Error('DOCX 文件损坏');
  const count = bytes.readUInt16LE(end + 10), offset = bytes.readUInt32LE(end + 16);
  if (!count || count > 2000 || offset >= end) throw new Error('DOCX 文件内容过大或不受支持');
  let cursor = offset, expanded = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error('DOCX 目录损坏');
    const size = bytes.readUInt32LE(cursor + 24);
    expanded += size;
    if (size > 10_000_000 || expanded > 50_000_000) throw new Error('DOCX 解压内容过大');
    cursor += 46 + bytes.readUInt16LE(cursor + 28) + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
  }
  if (cursor > end) throw new Error('DOCX 目录损坏');
}

export async function extractDocumentText(bytes: Buffer, extension: 'pdf' | 'docx', signal: AbortSignal): Promise<string> {
  if (extension === 'docx') {
    assertBoundedDocx(bytes);
    const mammoth = await import('mammoth');
    const result = await awaitWithSignal(mammoth.extractRawText({buffer: bytes}), signal);
    return boundedReference(result.value);
  }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({data: new Uint8Array(bytes), disableFontFace: true,
    useWorkerFetch: false, useSystemFonts: true});
  const abort = () => { void task.destroy().catch(() => {}); };
  signal.addEventListener('abort', abort, {once: true});
  try {
    const document = await awaitWithSignal(task.promise, signal);
    const pages: string[] = [];
    let length = 0, emptyPages = 0;
    for (let index = 1; index <= Math.min(50, document.numPages) && length < MAX_REFERENCE_CHARS; index++) {
      signal.throwIfAborted();
      const page = await awaitWithSignal(document.getPage(index), signal);
      const text = await awaitWithSignal(page.getTextContent(), signal);
      const value = text.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
      if (!value) emptyPages++;
      pages.push(value);length += value.length;page.cleanup();
    }
    if (!pages.join('').trim()) throw new Error('PDF 没有可读取的文字，暂不支持扫描件 OCR');
    const notices = [document.numPages > pages.length ? `共 ${document.numPages} 页，仅读取前 ${pages.length} 页` : '',
      emptyPages ? `${emptyPages} 页未读取到文字，图像与扫描内容未识别` : ''].filter(Boolean).join('；');
    return boundedReference(pages.join('\n\n'), notices);
  } finally {
    signal.removeEventListener('abort', abort);
    await task.destroy().catch(() => {});
  }
}
