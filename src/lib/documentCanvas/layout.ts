import type { CanvasDocument, DocumentBlock } from './types';
import { codeSpans, type CodeSpan } from './highlight';
import { EXCALIFONT_FAMILY } from '../constants';

export type MeasureText = (text: string, size: number) => number;
export type LayoutElement = Record<string, unknown> & { id: string; type: string; x: number; y: number };
const ink = '#23324b', muted = '#546781', accent = '#364e7b';
const TEXT_WIDTH = 680;
const noteColors = ['#eef4ff', '#fff6d9', '#eaf7ef', '#f5effd'];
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
/** Measure once in reading order. Only a short, self-contained set of sections
 * can be rearranged as notes, without splitting a block or shrinking type. */
export function layoutCanvasDocument(doc: CanvasDocument, measure: MeasureText, prefix: string,
  images: Record<string, { width: number; height: number; fileId: string }> = {}, allowColumns = true) {
  const elements: LayoutElement[] = [];
  let cursor = 0, serial = 0, widestBlock = TEXT_WIDTH;
  const metadata = (block?: DocumentBlock) => ({ documentCanvas: { version: 1, documentHash: doc.hash, blockId: block?.id,
    ...(block ? { kind: block.kind } : {}) } });
  const add = (type: string, x: number, y: number, properties: Record<string, unknown>, group?: string): LayoutElement => {
    if (elements.length >= 12_000) throw new Error('排版元素超过上限，请拆分文档；未部分保存');
    const value: LayoutElement = { id: `${prefix}-${serial++}`, type, x, y, roughness: type === 'text' || type === 'image' ? 0 : 1,
      strokeWidth: 1, groupIds: group ? [group] : [], customData: metadata(), ...properties };
    elements.push(value); return value;
  };
  const rect = (x: number, y: number, width: number, height: number, fill: string, group?: string) =>
    add('rectangle', x, y, { width, height, backgroundColor: fill, strokeColor: 'transparent', fillStyle: 'solid', roundness: { type: 3 } }, group);
  const text = (value: string, x: number, y: number, size: number, color = ink, group?: string) =>
    add('text', x, y, { text: value || ' ', fontSize: size, fontFamily: EXCALIFONT_FAMILY, strokeColor: color,
      lineHeight: 1.5, textAlign: 'left', verticalAlign: 'top' }, group);
  const rule = (x: number, y: number, dx: number, dy: number, color: string, group?: string, strokeWidth = 1) =>
    add('line', x, y, { width: dx, height: dy, points: [[0, 0], [dx, dy]], strokeColor: color, roughness: 0.6, strokeWidth }, group);

  const prose = (block: DocumentBlock & { text: string }, size: number, color: string, indent = 0) => {
    const quote = block.kind === 'quote';
    const inset = quote ? 19 : 0;
    const lines = wrapDocumentText(block.text, TEXT_WIDTH - indent - inset - 8, size, measure);
    const height = size * 1.5 * lines.length;
    const heading = block.kind === 'heading';
    const group = quote || heading ? `${prefix}-${block.id}` : undefined;
    if (quote) {
      rect(indent - 3, cursor - 3, TEXT_WIDTH - indent + 3, height + 6, '#e7eefa', group);
      rule(indent + 2, cursor, 0, height, '#738ec9', group, 2);
    }
    if (heading) {
      const width = Math.max(...lines.map(line => measure(line, size)));
      const marker = rect(indent - 4, cursor + height - size * .72, width + 10, size * .53, '#d7e2ff', group);
      marker.roundness = null;
      marker.roughness = 1.6;
    }
    const item = text(lines.join('\n'), indent + inset, cursor, size, color, group);
    item.customData = metadata(block);
    cursor += height + (block.kind === 'list' ? 7 : 14);
  };

  const code = (block: Extract<DocumentBlock, { kind: 'code' }>) => {
    const fontSize = 17, lineHeight = 25, padding = 22;
    const spans = codeSpans(expandCodeTabs(block.text), block.language);
    const lineWidth = (line: CodeSpan[]) => line.reduce((width, span) => width + measure(span.text, fontSize), 0);
    const width = Math.min(2000, Math.max(TEXT_WIDTH, spans.reduce((max, line) => Math.max(max, lineWidth(line) + padding * 2 + 8), 0)));
    widestBlock = Math.max(widestBlock, width);
    // Let normal code expand locally; wrap exceptional lines without dropping even whitespace.
    const lines = spans.flatMap(line => lineWidth(line) <= width - padding * 2 ? [line]
      : wrapCodeLine(line, width - padding * 2, fontSize, measure));
    const group = `${prefix}-${block.id}`, height = lines.length * lineHeight + 60;
    const card = rect(0, cursor, width, height, '#192739', group);
    card.strokeColor = '#334964'; card.roughness = .7;
    card.customData = { ...metadata(block), documentCode: { text: block.text, language: block.language } };
    text(block.language || 'CODE', padding, cursor + 11, 13, '#b9ccff', group);
    lines.forEach((line, row) => {
      let x = padding;
      line.forEach(span => {
        const item = text(span.text, x, cursor + 37 + row * lineHeight, fontSize, span.color, group);
        item.customData = metadata(block);
        x += measure(span.text, fontSize);
      });
    });
    cursor += height + 18;
  };

  const table = (block: Extract<DocumentBlock, { kind: 'table' }>) => {
    const count = Math.max(1, ...block.rows.map(row => row.length));
    const tableWidth = Math.max(TEXT_WIDTH, count * 132);
    widestBlock = Math.max(widestBlock, tableWidth);
    const widths = measureColumns(block.rows, tableWidth, measure);
    const fontSize = 18, rowLineHeight = 26;
    block.rows.forEach((cells, row) => {
      const wrapped = widths.map((width, col) => wrapDocumentText(cells[col] ?? '', width - 24, fontSize, measure));
      const height = Math.max(1, ...wrapped.map(lines => lines.length)) * rowLineHeight + 17;
      const isHeader = row === 0;
      let x = 0;
      wrapped.forEach((lines, col) => {
        const group = `${prefix}-${block.id}-${row}-${col}`;
        const cell = rect(x, cursor, widths[col], height, isHeader ? '#e9effb' : row % 2 ? '#f8fbff' : '#ffffff', group);
        cell.strokeColor = '#c0cbde'; cell.roughness = 0.6; cell.roundness = null; cell.customData = metadata(block);
        const item = text(lines.join('\n'), x + 12, cursor + 8, fontSize, isHeader ? accent : ink, group);
        item.lineHeight = rowLineHeight / fontSize;
        item.customData = metadata(block);
        x += widths[col];
      });
      cursor += height;
    });
    cursor += 18;
  };

  const first = doc.blocks[0];
  const title = first?.kind === 'heading' ? first.text : doc.name.replace(/\.[^.]+$/, '');
  const titleLines = wrapDocumentText(title, TEXT_WIDTH - 8, 40, measure);
  const titleHeight = titleLines.length * 60;
  const markerY = titleHeight - 22;
  const markerWidth = Math.min(TEXT_WIDTH, Math.max(40, measure(titleLines.at(-1) || title, 40) + 10));
  const marker = rect(0, markerY, markerWidth, 17, '#dce7fc', prefix + '-title');
  marker.roundness = null;
  marker.roughness = 1.6;
  // Use the title's marker as the source anchor. The first camera fits the prose column, not the widest object.
  marker.customData = { ...metadata(), documentNote: { layout: 'reading', index: 0, viewport:
    { dx: -16, dy: -markerY - 14, width: TEXT_WIDTH + 32, height: 592 } }, documentSource: doc };
  const titleText = text(titleLines.join('\n'), 0, 0, 40, ink, prefix + '-title');
  if (first?.kind === 'heading') titleText.customData = metadata(first);
  const filename = wrapDocumentText(doc.name, TEXT_WIDTH - 8, 15, measure);
  text(filename.join('\n'), 0, titleHeight + 9, 15, muted);
  cursor = titleHeight + 26 + filename.length * 23;

  const content = doc.blocks.slice(first?.kind === 'heading' ? 1 : 0);
  const sectionGap = 25;
  const sections: { start: number; y: number; index: number }[] = [];
  content.forEach((block, index) => {
    if (block.kind === 'heading') {
      if (block.level <= 2) {
        cursor += index > 0 ? sectionGap : 9;
        sections.push({ start: elements.length, y: cursor, index });
      } else {
        cursor += index > 0 ? 8 : 0;
      }
      prose(block, Math.max(21, 37 - (block.level - 1) * 5), '#314f9a');
    }
    else if (block.kind === 'code') code(block);
    else if (block.kind === 'table') table(block);
    else if (block.kind === 'image' && images[block.id]) {
      const image = images[block.id], width = Math.min(TEXT_WIDTH, image.width);
      const height = Math.min(600, width * image.height / image.width), fittedWidth = height * image.width / image.height;
      add('image', 0, cursor, { width: fittedWidth, height, fileId: image.fileId, status: 'saved', scale: [1, 1], customData: metadata(block) });
      cursor += height + 10;
      if (block.text) prose(block, 17, muted);
      else cursor += 12;
    }
    else if (block.kind === 'image') prose({ ...block, text: `${block.text}\n${block.url}` }, 17, muted);
    else if (block.kind === 'divider') {
      rule(0, cursor + 5, TEXT_WIDTH, 0, '#cbd7de').customData = metadata(block); cursor += 22;
    }
    else prose(block, 21, block.kind === 'quote' ? muted : ink,
      block.kind === 'list' ? Math.min(TEXT_WIDTH * .25, (block.depth || 0) * 22) : 0);
  });
  const reading = { elements, bodyWidth: TEXT_WIDTH, height: cursor };
  if (!allowColumns || sections.length < 2 || sections.length > noteColors.length || sections[0].y > 320
    || widestBlock > TEXT_WIDTH || elements.length + sections.length * 2 > 12_000) return reading;

  const pad = 32, gap = 28, top = 54, width = TEXT_WIDTH + pad * 2;
  const notes = sections.map(({ start, y, index }, i) => {
    const next = sections[i + 1];
    const parts = elements.slice(start, next?.start);
    return { y, parts, empty: (next?.index ?? content.length) === index + 1, height: (next ? next.y - sectionGap : cursor) - y + top + 14 };
  });
  if (notes.some(note => note.height > 680 || note.empty)) return reading;

  const arranged = elements.slice(0, sections[0].start);
  let rowY = sections[0].y, bottom = rowY;
  notes.forEach((note, i) => {
    // A lone last note can sit directly below the first. Pairs share a baseline.
    if (i === 2) rowY = (notes.length === 3 ? rowY + notes[0].height : bottom) + gap;
    const x = (i % 2) * (width + gap), group = `${prefix}-note-${i}`;
    const paper = rect(x - pad, rowY, width, note.height, noteColors[i], group);
    paper.strokeColor = '#b5c4d9';
    paper.strokeWidth = 1.4;
    const number = text(String(i + 1).padStart(2, '0'), x, rowY + 14, 20, '#4562bb', group);
    for (const part of note.parts) {
      part.x += x;
      part.y += rowY + top - note.y;
      (part.groupIds as string[]).push(group);
    }
    arranged.push(paper, number, ...note.parts);
    bottom = Math.max(bottom, rowY + note.height);
  });
  marker.customData = { ...metadata(), documentSource: doc, documentNote: { layout: 'reading', index: 0,
    viewport: { dx: -pad - 12, dy: -markerY - 14, width: 2 * width + gap + 24, height: bottom + 28 } } };
  return { elements: arranged, bodyWidth: TEXT_WIDTH, height: bottom };
}

function wrapCodeLine(spans: CodeSpan[], width: number, size: number, measure: MeasureText) {
  const lines: CodeSpan[][] = [[]];
  let used = 0;
  for (const span of spans) {
    let chunk = '';
    for (const char of span.text) {
      if ((used || chunk) && used + measure(chunk + char, size) > width) {
        if (chunk) lines.at(-1)!.push({ ...span, text: chunk });
        lines.push([]);
        used = 0;
        chunk = '';
      }
      chunk += char;
    }
    if (chunk) {
      lines.at(-1)!.push({ ...span, text: chunk });
      used += measure(chunk, size);
    }
  }
  return lines;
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
