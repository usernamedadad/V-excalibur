import type { CanvasDocument, DocumentBlock } from './types';
import { codeSpans, type CodeSpan } from './highlight';
import { EXCALIFONT_FAMILY } from '../constants';

export type MeasureText = (text: string, size: number) => number;
export type LayoutElement = Record<string, unknown> & { id: string; type: string; x: number; y: number };
const ink = '#243145', muted = '#64748b', accent = '#5e76d0';
const PAD = 36, NOTE_START = 55, BODY_BOTTOM = 1050, GAP = 28;
const papers = ['#f0f5ff', '#fff7df', '#edf7f1', '#f5f0fc'];
const noLineStart = /[，。！？、；：…）》〉」』】〕）％]/u;
const noLineEnd = /[（《〈「『【〔［]/u;

export function wrapDocumentText(text: string, width: number, size: number, measure: MeasureText): string[] {
  return text.split(/\r?\n/).flatMap(line => {
    if (!line) return [''];
    const parts: string[] = []; let buffer = '';
    for (const char of Array.from(line)) {
      if (buffer && measure(buffer + char, size) > width) {
        const available = Array.from(buffer);
        const carry: string[] = [];
        if (noLineStart.test(char)) {
          while (available.length > 1) {
            const last = available.pop()!;
            carry.unshift(last);
            if (last.trim() && !noLineStart.test(last)) break;
          }
        }
        while (available.length > 1 && noLineEnd.test(available.at(-1)!)) carry.unshift(available.pop()!);
        const next = carry.join('');
        const canCarry = measure(next + char, size) <= width;
        parts.push(canCarry ? available.join('') : buffer);
        buffer = canCarry ? next : '';
      }
      buffer += char;
    }
    parts.push(buffer); return parts;
  });
}
/** Fit hand-drawn chapter notes into columns without synchronizing row heights. */
export function layoutCanvasDocument(doc: CanvasDocument, measure: MeasureText, prefix: string,
  images: Record<string, { width: number; height: number; fileId: string }> = {}) {
  let widest = 740;
  doc.blocks.filter(block => block.kind === 'code').forEach(block => {
    if (block.kind !== 'code') return;
    codeSpans(expandCodeTabs(block.text), block.language).forEach(spans => {
      widest = Math.max(widest, spans.reduce((width, span) => width + measure(span.text, 17), 0) + 64);
    });
  });
  doc.blocks.filter(block => block.kind === 'table').forEach(block => {
    if (block.kind === 'table') widest = Math.max(widest, ...block.rows.map(row => row.length * 150));
  });
  if (widest > 2300) throw new Error('代码行或表格过宽，请拆分长行或列后再排版；未截断内容');
  const pageWidth = widest + PAD * 2, elements: LayoutElement[] = [];
  const columnCount = pageWidth <= 1050 ? 2 : 1;
  const notes: { start: number; end: number; height: number }[] = [];
  let page = -1, cursor = 0, serial = 0, start = 0;
  let paper: LayoutElement | undefined;
  const metadata = (block?: DocumentBlock) => ({ documentCanvas: { version: 1, documentHash: doc.hash, blockId: block?.id,
    ...(block ? { kind: block.kind } : {}) } });
  const add = (type: string, x: number, y: number, properties: Record<string, unknown>, group?: string): LayoutElement => {
    const value: LayoutElement = { id: `${prefix}-${serial++}`, type, x, y, roughness: type === 'text' || type === 'image' ? 0 : 1, strokeWidth: 1,
      groupIds: [...(group ? [group] : []), ...(page >= 0 ? [`${prefix}-note-${page}`] : [])], customData: metadata(), ...properties };
    elements.push(value); return value;
  };
  const rect = (x: number, y: number, width: number, height: number, fill: string, group?: string) =>
    add('rectangle', x, y, { width, height, backgroundColor: fill, strokeColor: 'transparent', fillStyle: 'solid', roundness: { type: 3 } }, group);
  const text = (value: string, x: number, y: number, size = 19, color = ink, group?: string) =>
    add('text', x, y, { text: value || ' ', fontSize: size, fontFamily: EXCALIFONT_FAMILY, strokeColor: color, lineHeight: 1.4, textAlign: 'left', verticalAlign: 'top' }, group);
  const rule = (x: number, y: number, dx: number, dy: number, color: string, group?: string) =>
    add('line', x, y, { width: dx, height: dy, points: [[0, 0], [dx, dy]], strokeColor: color, roughness: 0.6 }, group);
  const finishPage = () => {
    if (!paper) return;
    const height = Math.max(160, cursor + PAD - 13);
    paper.height = height;
    notes.push({ start, end: elements.length, height });
  };
  const newPage = () => {
    finishPage();
    if (++page >= 40) throw new Error('文档超过 40 个笔记分区，请按章节拆分；未部分保存');
    start = elements.length;
    paper = rect(0, 0, pageWidth, 160, papers[page % papers.length]);
    paper.strokeColor = '#c3cddd'; paper.strokeWidth = 1.2;
    paper.customData = { ...metadata(), documentNote: { index: page, layout: 'notes' }, ...(page === 0 ? { documentSource: doc } : {}) };
    text(String(page + 1).padStart(2, '0'), PAD, 18, 22, accent);
    cursor = NOTE_START;
  };
  const space = (height: number) => { if (cursor + height > BODY_BOTTOM && cursor > NOTE_START) newPage(); };
  const prose = (block: DocumentBlock & { text: string }, size: number, color: string, indent = 0) => {
    const heading = block.kind === 'heading';
    const inset = block.kind === 'quote' ? 12 : 0;
    const lines = wrapDocumentText(block.text, widest - indent - inset - 6, size, measure), lineHeight = size * 1.5;
    let index = 0;
    while (index < lines.length) {
      space(lineHeight + 24);
      const count = Math.max(1, Math.min(lines.length - index, Math.floor((BODY_BOTTOM - cursor - 24) / lineHeight)));
      const group = `${prefix}-${block.id}-${page}-${index}`, height = count * lineHeight;
      const painted = lines.slice(index, index + count);
      if (block.kind === 'quote') {
        const box = rect(PAD + indent, cursor - 4, widest - indent, height + 8, '#eef2fc', group);
        box.strokeColor = '#b8c6db';
      }
      if (heading) {
        const width = Math.min(widest, Math.max(...painted.map(line => measure(line, size))) + 12);
        rect(PAD - 4, cursor + 5, width, height - 9, '#e9ecfc', group).roundness = null;
      }
      const entry = text(painted.join('\n'), PAD + indent + inset, cursor, size, color, group);
      entry.customData = metadata(block); entry.lineHeight = 1.5;
      cursor += height + (heading ? 12 : block.kind === 'list' ? 8 : 15); index += count;
    }
  };
  const code = (block: Extract<DocumentBlock, { kind: 'code' }>) => {
    const expanded = expandCodeTabs(block.text);
    const lines = codeSpans(expanded, block.language), lineHeight = 25;
    let index = 0;
    while (index < lines.length) {
      space(110);
      const count = Math.max(1, Math.min(lines.length - index, Math.floor((BODY_BOTTOM - cursor - 58) / lineHeight)));
      const group = `${prefix}-${block.id}-${page}-${index}`, height = count * lineHeight + 58;
      const card = rect(PAD, cursor, widest, height, '#182333', group);
      card.strokeColor = '#344785'; card.strokeWidth = 1.2; card.roughness = 0;
      card.customData = { ...metadata(block), documentCode: { text: block.text, language: block.language } };
      text(block.language || 'CODE', PAD + 22, cursor + 12, 12, '#a5b4fc', group);
      lines.slice(index, index + count).forEach((spans, row) => paintCodeLine(spans, cursor + 40 + row * lineHeight, group));
      cursor += height + 22; index += count;
    }
  };
  const paintCodeLine = (spans: CodeSpan[], y: number, group: string) => {
    let offset = 0;
    spans.forEach(span => {
      text(span.text, PAD + 22 + offset, y, 17, span.color, group);
      offset += measure(span.text, 17);
    });
  };
  const table = (block: Extract<DocumentBlock, { kind: 'table' }>) => {
    const width = measureColumns(block.rows, widest, measure);
    const fontSize = 18, rowLineHeight = 26;
    const rows = block.rows.map(cells => {
      const wrapped = width.map((columnWidth, column) => wrapDocumentText(cells[column] ?? '', columnWidth - 24, fontSize, measure));
      return { wrapped, height: Math.max(1, ...wrapped.map(lines => lines.length)) * rowLineHeight + 17 };
    });
    const [header, ...body] = rows;
    if (header.height > BODY_BOTTOM - NOTE_START || body.some(row => row.height + header.height > BODY_BOTTOM - NOTE_START)) {
      throw new Error('表格单行过长，请拆分单元格内容后再排版');
    }
    const drawRow = ({ wrapped, height }: typeof header, isHeader: boolean, index: number) => {
      const group = `${prefix}-${block.id}-${index}-${page}`;
      let x = PAD;
      wrapped.forEach((lines, column) => {
        const cell = rect(x, cursor, width[column], height, isHeader ? '#e9ecfc' : index % 2 ? '#f5f7fb' : '#ffffff', group);
        cell.strokeColor = '#b8c6db'; cell.roughness = 0.6; cell.roundness = null; cell.customData = metadata(block);
        const item = text(lines.join('\n'), x + 12, cursor + 8, fontSize, isHeader ? '#344785' : ink, group);
        item.lineHeight = rowLineHeight / fontSize;
        item.customData = metadata(block);
        x += width[column];
      });
      cursor += height;
    };
    space(header.height + (body[0]?.height ?? 0));
    drawRow(header, true, 0);
    body.forEach((row, index) => {
      if (cursor + row.height > BODY_BOTTOM) {
        newPage();
        drawRow(header, true, 0);
      }
      drawRow(row, false, index + 1);
    });
    cursor += 14;
  };
  const first = doc.blocks[0];
  const title = first?.kind === 'heading' ? first.text : doc.name.replace(/\.[^.]+$/, '');
  const headerWidth = columnCount * pageWidth + (columnCount - 1) * GAP - 8;
  const titleLines = wrapDocumentText(title, headerWidth, 40, measure);
  const titleHeight = titleLines.length * 56;
  const markerWidth = Math.min(headerWidth, measure(titleLines.at(-1) || title, 40) + 24);
  rect(0, titleHeight - 14, markerWidth, 18, '#e2e9ff').roundness = null;
  const titleText = text(titleLines.join('\n'), 8, 0, 40, ink);
  if (first?.kind === 'heading') titleText.customData = metadata(first);
  const filename = wrapDocumentText(doc.name, pageWidth - 16, 15, measure);
  text(filename.join('\n'), 8, titleHeight + 10, 15, muted);
  let headerY = titleHeight + 26 + filename.length * 21;
  const content = doc.blocks.slice(first?.kind === 'heading' ? 1 : 0);
  let intro = 0;
  const hasChapters = content.some(block => block.kind === 'heading' && block.level <= 2);
  while (hasChapters) {
    const block = content[intro];
    if (block?.kind !== 'paragraph') break;
    const lines = wrapDocumentText(block.text, headerWidth, 21, measure);
    if (headerY + lines.length * 31.5 > titleHeight + 205) break;
    const item = text(lines.join('\n'), 8, headerY, 21, ink);
    item.customData = metadata(block); item.lineHeight = 1.5;
    headerY += lines.length * 31.5 + 11;
    intro++;
  }
  newPage();
  content.slice(intro).forEach(block => {
    if (block.kind === 'heading') {
      const size = Math.max(24, 36 - (block.level - 1) * 3);
      if (block.level <= 2 && cursor > NOTE_START) newPage();
      const headingHeight = wrapDocumentText(block.text, widest - 6, size, measure).length * size * 1.5;
      space(Math.min(headingHeight + 100, BODY_BOTTOM - NOTE_START));
      if (cursor > NOTE_START) cursor += 6;
      prose(block, size, accent);
    }
    else if (block.kind === 'code') code(block);
    else if (block.kind === 'table') table(block);
    else if (block.kind === 'image' && images[block.id]) {
      const image = images[block.id], width = Math.min(widest, image.width, 700);
      const height = Math.min(600, width * image.height / image.width), fittedWidth = height * image.width / image.height;
      space(height + 64);
      add('image', PAD, cursor, { width: fittedWidth, height, fileId: image.fileId, status: 'saved', scale: [1, 1], customData: metadata(block) });
      cursor += height + 10;
      if (block.text) prose({ ...block, text: block.text }, 17, muted);
      cursor += 16;
    }
    else if (block.kind === 'image') prose({ ...block, text: `${block.text}\n${block.url}` }, 17, muted);
    else if (block.kind === 'divider') {
      space(24); rule(PAD, cursor + 5, widest, 0, '#cbd7de'); cursor += 24;
    }
    else prose(block, 21, block.kind === 'quote' ? muted : ink,
      block.kind === 'list' ? Math.min(widest * .25, (block.depth || 0) * 22) : 0);
    if (elements.length > 12_000) throw new Error('排版元素超过上限，请拆分文档；未部分保存');
  });
  finishPage();
  const nextY = Array<number>(columnCount).fill(headerY + 23);
  for (const note of notes) {
    // The next section can begin under the shorter card while the other column remains occupied.
    const column = columnCount === 2 && nextY[1] < nextY[0] ? 1 : 0;
    for (const element of elements.slice(note.start, note.end)) {
      element.x += column * (pageWidth + GAP);
      element.y += nextY[column];
    }
    nextY[column] += note.height + GAP;
  }
  return { elements, pages: notes.length, pageWidth, height: Math.max(...nextY) - GAP };
}

function measureColumns(rows: string[][], contentWidth: number, measure: MeasureText) {
  const count = Math.max(1, ...rows.map(row => row.length));
  const minimum = Math.min(112, contentWidth / count * .72);
  const demand = Array.from({ length: count }, (_, index) => {
    const longest = Math.max(0, ...rows.map(row => {
      const cell = row[index]?.slice(0, 180) ?? '';
      return Math.max(0, ...cell.split('\n').map(line => measure(line, 18)));
    }));
    return Math.sqrt(Math.min(480, Math.max(24, longest)));
  });
  const total = demand.reduce((sum, width) => sum + width, 0);
  return demand.map(width => minimum + width / total * (contentWidth - minimum * count));
}

/** Display tabs as four-column stops; the untouched source stays in metadata. */
function expandCodeTabs(source: string) {
  return source.replace(/\r\n/g, '\n').split('\n').map(line => {
    let column = 0;
    return Array.from(line).map(char => {
      const value = char === '\t' ? ' '.repeat(4 - column % 4) : char;
      column += value.length;
      return value;
    }).join('');
  }).join('\n');
}
