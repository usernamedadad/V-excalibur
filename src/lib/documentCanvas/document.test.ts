import { expect, it } from 'vitest';
import { parseMarkdown } from './markdown';
import { codeSpans } from './highlight';
import { layoutCanvasDocument, wrapDocumentText } from './layout';
import { documentViewport } from './viewport';
import { readCanvasDocument } from '../server/documentCanvasReader';
import { resolveAttachmentTask } from '../attachments/task';
import { defaultAttachmentDestination } from '../attachments/destination';
import { protectedStyleIds } from '../excalidraw/style/protection';
import type { CanvasDocument } from './types';
import JSZip from 'jszip';

const signal = () => new AbortController().signal;
const measure = (s: string, size: number) => Array.from(s).length * size * .6;
const file = (source: string, name = 'notes.md') => new File([source], name, { type: 'text/plain' });
const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>原始标题</w:t></w:r></w:p>
<w:p><w:r><w:t>这是正文 42，不要摘要。</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>项目</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>数值</w:t></w:r></w:p></w:tc></w:tr>
<w:tr><w:tc><w:p><w:r><w:t>库存</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>12.50</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
</w:body></w:document>`;
async function docx(source = xml) {
  const zip = new JSZip(); zip.file('word/document.xml', source);
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  return new File([await zip.generateAsync({ type: 'uint8array' }) as Uint8Array<ArrayBuffer>], 'notes.docx');
}

it('retains source/hash and structured headings, nested list order, tables, code indentation and unknown content', async () => {
  const source = '# 知识笔记\n\n正文 **强调** 保留数值 12.50。\n\n- 父项\n  - 子项\n\n| 项目 | 数值 |\n|---|---|\n| 库存 | 42 |\n\n```python\nclass Student:\n\tdef run(self):\n\t\treturn "中文"\n\n# comment\n```\n\n> 原文引用\n\n<script>literal</script>\n';
  const doc = await readCanvasDocument(file(source), signal());
  expect(doc.source).toBe(source); expect(doc.hash).toHaveLength(64);
  expect(doc.blocks.flatMap(b => b.kind === 'list' ? [[b.text, b.depth]] : [])).toEqual([['• 父项', 0], ['• 子项', 1]]);
  expect(doc.blocks.find(b => b.kind === 'table')).toMatchObject({ rows: [['项目', '数值'], ['库存', '42']] });
  expect(doc.blocks.find(b => b.kind === 'code')).toMatchObject({ text: 'class Student:\n\tdef run(self):\n\t\treturn "中文"\n\n# comment', language: 'python' });
  expect(doc.blocks.some(b => 'text' in b && b.text.includes('<script>literal</script>'))).toBe(true);
});

it('tokenizes whole code before splitting lines, preserving all characters, empty lines and comments', () => {
  const source = 'x = """first\nsecond 中文\n"""\n\n# hello\n\treturn 42\n';
  const lines = codeSpans(source, 'python');
  expect(lines.map(line => line.map(span => span.text).join('')).join('\n')).toBe(source);
  expect(new Set(lines.flat().map(s => s.color)).size).toBeGreaterThan(2);
  expect(codeSpans(source, 'unknown').map(line => line.map(s => s.text).join('')).join('\n')).toBe(source);
});

it('splits long tables into notes without cropping source and repeats table headings', () => {
  const source = Array.from({ length: 80 }, (_, i) => `| 第${i}项 | ${i}.50 |`).join('\n');
  const blocks = parseMarkdown('| 项目 | 金额 |\n|---|---|\n' + source);
  const doc: CanvasDocument = { version: 1, name: 'table.md', format: 'markdown', hash: 'a'.repeat(64), source, blocks, warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'test');
  expect(layout.pages).toBeGreaterThan(1);
  const texts = layout.elements.filter(e => e.type === 'text').map(e => e.text);
  for (let i = 0; i < 80; i++) expect(texts).toContain(`第${i}项`);
  expect(texts.filter(t => t === '项目')).toHaveLength(layout.pages);
  expect(wrapDocumentText('a 中文 abc\n\n尾部', 45, 19, measure).join('').replaceAll('\n', '')).toBe('a 中文 abc尾部');
  expect(new Set(layout.elements.map(e => e.id)).size).toBe(layout.elements.length);
  expect(layout.elements.some(e => e.type === 'arrow')).toBe(false);
  expect(layout.elements.filter(e => e.type === 'text').every(e => e.fontFamily === 5)).toBe(true);
  expect(protectedStyleIds(layout.elements as never).size).toBe(layout.elements.length);
});

it('keeps the title and preserves the content and grouping of each hand-drawn note', () => {
  const source = '# 学习笔记\n\n引言保留。\n\n## 属性\n\n名称与年龄。\n\n## 方法\n\n```python\ndef study():\n    return 42\n```\n\n## 练习\n\n- 写一个类\n- 创建对象';
  const doc: CanvasDocument = { version: 1, name: 'notes.md', format: 'markdown', hash: 'b'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'notes');
  const notes = layout.elements.filter(e => Boolean((e.customData as Record<string, unknown>)?.documentNote));
  expect(notes).toHaveLength(3);
  expect((notes[0].customData as Record<string, unknown>).documentSource).toEqual(doc);
  expect(notes.map(note => note.backgroundColor)).toEqual(['#f0f5ff', '#fff7df', '#edf7f1']);
  for (const note of notes) {
    const [group] = note.groupIds as string[];
    const texts = layout.elements.filter(e => e.type === 'text' && (e.groupIds as string[]).includes(group));
    expect(texts.length).toBeGreaterThan(1);
    for (const entry of texts) {
      const lines = String(entry.text).split('\n');
      const width = Math.max(...lines.map(line => measure(line, Number(entry.fontSize))));
      expect(entry.x).toBeGreaterThanOrEqual(note.x);
      expect(entry.y).toBeGreaterThanOrEqual(note.y);
      expect(entry.x + width).toBeLessThanOrEqual(note.x + Number(note.width));
      expect(entry.y + lines.length * Number(entry.fontSize) * Number(entry.lineHeight)).toBeLessThanOrEqual(note.y + Number(note.height));
    }
  }
  expect(layout.elements.filter(e => e.text === '学习笔记')).toHaveLength(1);
  expect(layout.elements.filter(e => e.text === 'notes.md')).toHaveLength(1);
  expect(layout.elements.every(e => e.type !== 'arrow')).toBe(true);
});

it('starts the third card below the shorter column instead of waiting for a taller card', () => {
  const source = [
    '# 上传交付', '', '交付说明。', '', '## 状态', '',
    '| 状态 | 操作 |', '|---|---|', '| 失败 | 重试 |', '',
    '## 校验', '', '```typescript', ...Array.from({ length: 11 }, (_, i) => `const limit${i} = 4;`), '```', '',
    '## 核对', '', '- 验证重试', '',
  ].join('\n');
  const doc: CanvasDocument = { version: 1, name: 'handoff.md', format: 'markdown', hash: 'e'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'handoff');
  const panels = layout.elements.filter(element => (element.customData as { documentNote?: unknown })?.documentNote);
  expect(panels).toHaveLength(3);
  const [reference, implementation, checklist] = panels;
  expect(reference.y).toBe(implementation.y);
  expect(implementation.x).toBeGreaterThan(reference.x + Number(reference.width));
  expect(checklist.x).toBe(reference.x);
  expect(checklist.y).toBeGreaterThan(reference.y + Number(reference.height));
  expect(checklist.y).toBeLessThan(implementation.y + Number(implementation.height));
  expect(layout.height).toBe(Math.max(...panels.map(panel => panel.y + Number(panel.height))));
  ['状态', '校验', '核对'].forEach((title, index) => {
    const heading = layout.elements.find(element => element.text === title)!;
    expect(heading.groupIds).toContain((panels[index].groupIds as string[])[0]);
  });
  expect(documentViewport(layout.elements)).toContain(reference);
  expect(documentViewport(layout.elements)).toContain(implementation);
  expect(documentViewport(layout.elements)).not.toContain(checklist);
});

it('allocates more width to the longer table column and prevents overlap between continuation cards', () => {
  const label = '状态';
  const second = '说明';
  const third = '用户可以做什么';
  const detail = '网络中断时保留原文件和当前进度，并允许用户使用同一个入口再次尝试';
  const source = `| ${label} | ${second} | ${third} |\n|---|---|---|\n`
    + Array.from({ length: 75 }, () => `| 等待 | 说明 | ${detail} |`).join('\n');
  const doc: CanvasDocument = { version: 1, name: 'table.md', format: 'markdown', hash: 'c'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'table');
  const papers = layout.elements.filter(e => Boolean((e.customData as Record<string, unknown>)?.documentNote));
  expect(papers.length).toBeGreaterThan(1);
  for (const paper of papers) {
    const following = papers.find(other => other.x === paper.x && other.y > paper.y);
    if (following) expect(following.y).toBeGreaterThan(paper.y + Number(paper.height));
  }
  const columns = [label, second, third].map(value => layout.elements.find(e => e.text === value)!.x);
  const thirdWidth = layout.pageWidth - columns[2] - (columns[0] - 24);
  expect(thirdWidth).toBeGreaterThan(columns[1] - columns[0]);
});

it('wraps a long file name to the same width as the document', () => {
  const source = '# 文档';
  const name = '文件名称'.repeat(35) + '.md';
  const doc: CanvasDocument = { version: 1, name, format: 'markdown', hash: 'd'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'name');
  const file = layout.elements.find(e => e.type === 'text' && String(e.text).replaceAll('\n', '') === name)!;
  const lines = String(file.text).split('\n');
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.every(line => file.x + measure(line, Number(file.fontSize)) < layout.pageWidth)).toBe(true);
});

it('preserves the source while keeping Chinese closing punctuation with the preceding text', () => {
  const source = '保留文件，允许重试';
  const lines = wrapDocumentText(source, 48, 20, measure);
  expect(lines).toEqual(['保留文', '件，允许', '重试']);
  expect(lines.join('')).toBe(source);
});

it('parses DOCX structure, cells and paragraphs; rejects merged tables without silent flattening', async () => {
  const doc = await readCanvasDocument(await docx(), signal());
  expect(doc.blocks[0]).toMatchObject({ kind: 'heading', text: '原始标题' });
  expect(doc.blocks.find(b => b.kind === 'table')).toMatchObject({ rows: [['项目', '数值'], ['库存', '12.50']] });
  const merged = xml.replace('<w:tc>', '<w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>');
  await expect(readCanvasDocument(await docx(merged), signal())).rejects.toThrow('合并单元格');
});

it('opens the title and first note row while retaining old sheet and ordinary canvas behavior', () => {
  const mark = { documentCanvas: { documentHash: 'same-document' } };
  const title = { id: 'title', y: 0, customData: mark };
  const left = { id: 'left', y: 140, customData: { ...mark, documentSource: {}, documentNote: { index: 0 } } };
  const right = { id: 'right', y: 140, customData: { ...mark, documentNote: { index: 1 } } };
  const next = { id: 'next', y: 1000, customData: { ...mark, documentNote: { index: 2 } } };
  expect(documentViewport([title, left, right, next])).toEqual([title, left, right]);
  const old = { id: 'old', customData: { documentSource: {} } };
  expect(documentViewport([old, { id: 'second' }])).toEqual([old]);
  const drawing = [{ id: 'a' }, { id: 'b' }];
  expect(documentViewport(drawing)).toBe(drawing);
  const continuous = { ...left, y: 0, width: 800, height: 1200,
    customData: { ...left.customData, documentNote: { index: 0, layout: 'document' } } };
  expect(documentViewport([continuous, next])).toEqual([{ ...continuous, height: 760 }]);
  expect(continuous.height).toBe(1200);
});

it('selects layout by explicit attachment choice or intent, leaves diagrams alone, and rejects mixed tasks', () => {
  const items = [{ id: 'a', name: 'notes.md', file: file('# 标题') }];
  const layout = resolveAttachmentTask(items, '保留原文排版到画布', 'mermaid');
  expect(layout.kind).toBe('document_layout'); expect(defaultAttachmentDestination(layout)).toBe('new');
  expect(resolveAttachmentTask([{ ...items[0], documentPurpose: 'diagram' }], '保留原文排版', 'excalidraw').kind).toBe('diagram');
  expect(resolveAttachmentTask([{ ...items[0], documentPurpose: 'layout' }], '', 'excalidraw').kind).toBe('document_layout');
  const second = { id: 'second', name: 'second.md', file: file('第二份文档', 'second.md') };
  expect(() => resolveAttachmentTask([{ ...items[0], documentPurpose: 'layout' }, second], '', 'excalidraw')).toThrow('统一选择');
  expect(resolveAttachmentTask([{ ...items[0], documentPurpose: 'layout' }, second], '保留原文', 'excalidraw').kind).toBe('document_layout');
  expect(resolveAttachmentTask(items, '根据文档画架构图，排版美观', 'excalidraw').kind).toBe('diagram');
  expect(() => resolveAttachmentTask([{ id: 'pdf', name: 'notes.pdf', file: file('pdf', 'notes.pdf') }], '保留原文排版', 'excalidraw')).toThrow('单独上传');
  expect(() => resolveAttachmentTask([...items, { id: 'b', name: 'site', url: 'https://example.com' }], '排版', 'excalidraw')).toThrow('单独上传');
});

it('rejects unsupported, undecodable, oversized or aborted inputs without partial source', async () => {
  await expect(readCanvasDocument(file('fake', 'notes.pdf'), signal())).rejects.toThrow('PDF');
  await expect(readCanvasDocument(file('x'.repeat(120001)), signal())).rejects.toThrow('12 万');
  await expect(readCanvasDocument(new File([new Uint8Array([255, 254])], 'text.txt'), signal())).rejects.toThrow('UTF-8');
  const aborted = AbortSignal.abort();
  await expect(readCanvasDocument(file('hello'), aborted)).rejects.toThrow();
});
