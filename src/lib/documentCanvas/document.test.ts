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

it('keeps one continuous table and preserves every row and the original header', () => {
  const source = '| 项目 | 金额 |\n|---|---|\n' + Array.from({ length: 80 }, (_, i) => `| 第${i}项 | ${i}.50 |`).join('\n');
  const doc: CanvasDocument = { version: 1, name: 'table.md', format: 'markdown', hash: 'a'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'test');
  const texts = layout.elements.filter(e => e.type === 'text');
  expect(texts.filter(e => e.text === '项目')).toHaveLength(1);
  const rows = texts.filter(e => /^第\d+项$/u.test(String(e.text)));
  expect(rows.map(e => e.text)).toEqual(Array.from({ length: 80 }, (_, i) => `第${i}项`));
  expect(rows.every((row, i) => !i || row.y > rows[i - 1].y)).toBe(true);
  expect(wrapDocumentText('a 中文 abc\n\n尾部', 45, 19, measure).join('')).toBe('a 中文 abc尾部');
  expect(new Set(layout.elements.map(e => e.id)).size).toBe(layout.elements.length);
  expect(layout.elements.some(e => e.type === 'arrow')).toBe(false);
  expect(texts.every(e => e.fontFamily === 5)).toBe(true);
  expect(protectedStyleIds(layout.elements as never).size).toBe(layout.elements.length);
});

it('keeps every chapter and very long paragraphs in source order on a single reading axis', () => {
  const long = '本轮结论：校验失败应保留原文件。'.repeat(110);
  const source = `# 学习笔记\n\n引言保留。\n\n## 属性\n\n名称与年龄。\n\n## 方法\n\n${long}\n\n## 练习\n\n- 写一个类\n- 创建对象`;
  const doc: CanvasDocument = { version: 1, name: 'notes.md', format: 'markdown', hash: 'b'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const { elements } = layoutCanvasDocument(doc, measure, 'notes');
  const blocks = elements.filter(e => e.type === 'text' &&
    (e.customData as { documentCanvas?: { blockId?: string } })?.documentCanvas?.blockId);
  expect(blocks.map(e => String(e.text).replaceAll('\n', ''))).toEqual([
    '学习笔记', '引言保留。', '属性', '名称与年龄。', '方法', long, '练习', '• 写一个类', '• 创建对象',
  ]);
  expect(blocks.every((item, i) => !i || (item.x === blocks[i - 1].x && item.y > blocks[i - 1].y))).toBe(true);
  const anchors = elements.filter(e => Boolean((e.customData as Record<string, unknown>)?.documentNote));
  expect(anchors).toHaveLength(1);
  expect((anchors[0].customData as Record<string, unknown>).documentSource).toEqual(doc);
  expect(elements.filter(e => e.text === 'notes.md')).toHaveLength(1);
});

it('keeps wide table and code widths local and wraps exceptional code without losing characters', () => {
  const longCode = `const payload = "${'abcdefghijklmnopqrstuvwxyz'.repeat(17)}";`;
  const paragraph = 'A readable line remains the same when wide blocks follow it. '.repeat(4).trim();
  const header = Array.from({ length: 13 }, (_, i) => `字段${i}`);
  const row = Array.from({ length: 13 }, (_, i) => `值${i}`);
  const common = `# 测试文档\n\n${paragraph}`;
  const source = [common, '', '```javascript', longCode, '```', '',
    `|${header.join('|')}|`, `|${header.map(() => '---').join('|')}|`, `|${row.join('|')}|`].join('\n');
  const doc: CanvasDocument = { version: 1, name: 'wide.md', format: 'markdown', hash: 'e'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const blocks = layoutCanvasDocument(doc, measure, 'wide');
  const baseline = layoutCanvasDocument({ ...doc, source: common, blocks: parseMarkdown(common) }, measure, 'wide');
  const getText = (elements: typeof blocks.elements, kind: string) => elements.filter(e => e.type === 'text' &&
    (e.customData as { documentCanvas: { kind?: string } }).documentCanvas.kind === kind);
  expect(getText(blocks.elements, 'paragraph')).toEqual(getText(baseline.elements, 'paragraph'));
  expect(documentViewport(blocks.elements)).toEqual(documentViewport(baseline.elements).map(e =>
    ({ ...e, customData: { ...(e.customData as Record<string, unknown>), documentSource: doc } })));
  const code = getText(blocks.elements, 'code');
  expect(code.map(e => e.text).join('')).toBe(longCode);
  expect(new Set(code.map(e => e.y)).size).toBeGreaterThan(1);
  const lastCell = getText(blocks.elements, 'table').at(-1)!;
  expect(lastCell.text).toBe('值12');
  expect(lastCell.x).toBeGreaterThan(blocks.bodyWidth);
});

it('gives longer table cells more room and keeps each cell editable without moving the next row upward', () => {
  const detail = '网络中断时保留原文件和当前进度，并允许用户使用同一个入口再次尝试';
  const source = '| 状态 | 说明 | 用户可以做什么 |\n|---|---|---|\n'
    + Array.from({ length: 75 }, () => `| 等待 | 说明 | ${detail} |`).join('\n');
  const doc: CanvasDocument = { version: 1, name: 'table.md', format: 'markdown', hash: 'c'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'table');
  const columns = ['状态', '说明', '用户可以做什么'].map(value => layout.elements.find(e => e.text === value)!);
  const cells = columns.map(column => layout.elements.find(e => e.type === 'rectangle' &&
    (e.groupIds as string[])[0] === (column.groupIds as string[])[0])!);
  expect(Number(cells[2].width)).toBeGreaterThan(Number(cells[0].width));
  const detailRows = layout.elements.filter(e => String(e.text).replaceAll('\n', '') === detail);
  expect(detailRows).toHaveLength(75);
  expect(detailRows.every((row, i) => !i || row.y - detailRows[i - 1].y >= 43)).toBe(true);
});



it('wraps a long file name to the same width as the document', () => {
  const source = '# 文档';
  const name = '文件名称'.repeat(35) + '.md';
  const doc: CanvasDocument = { version: 1, name, format: 'markdown', hash: 'd'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] };
  const layout = layoutCanvasDocument(doc, measure, 'name');
  const file = layout.elements.find(e => e.type === 'text' && String(e.text).replaceAll('\n', '') === name)!;
  const lines = String(file.text).split('\n');
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.every(line => file.x + measure(line, Number(file.fontSize)) <= layout.bodyWidth)).toBe(true);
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
  const reading = { ...left, x: 8, y: 62, width: 95, height: 9, angle: 0,
    customData: { ...left.customData, documentNote: { layout: 'reading', viewport: { dx: -12, dy: -68, width: 712, height: 592 } } } };
  expect(documentViewport([reading, { ...next, width: 2300 }])).toEqual(
    [{ ...reading, x: -4, y: -6, width: 712, height: 592 }],
  );
  expect(reading).toMatchObject({ x: 8, y: 62, width: 95, height: 9 });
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

it('groups short chapters as ordered notes while keeping editable cells, code and a single source', () => {
  const source = ['# 标题', '引言', '## 表格', '|列名|', '|---|', '|内容|', '## 代码', '```ts', 'const a = 1;', '```',
    '## 检查', '> 引用', '## 完成', '- 保存'].join('\n');
  const doc: CanvasDocument = { version: 1, name: 'short.md', format: 'markdown', hash: 'a'.repeat(64), source,
    blocks: parseMarkdown(source), warnings: [] };
  const { elements, height } = layoutCanvasDocument(doc, measure, 'notes');
  const find = (value: string) => elements.find(e => e.text === value)!;
  const panels = elements.filter(e => e.type === 'rectangle' && (e.groupIds as string[])[0]?.startsWith('notes-note-'));
  expect(panels).toHaveLength(4);
  expect(find('表格').y).toBe(find('代码').y);
  expect(find('检查').y).toBe(find('完成').y);
  expect(find('检查').x).toBe(find('表格').x);
  expect(find('检查').y).toBeGreaterThan(find('代码').y);
  expect(find('内容').groupIds).toEqual([expect.any(String), 'notes-note-0']);
  expect(find('引用').groupIds).toContain('notes-note-2');
  expect(elements.find(e => (e.customData as Record<string, unknown>).documentCode)).toMatchObject({
    backgroundColor: '#192739', customData: { documentCode: { text: 'const a = 1;' } },
  });
  expect(elements.filter(e => (e.customData as Record<string, unknown>).documentSource)).toHaveLength(1);
  for (const panel of panels) {
    expect(panel.y + Number(panel.height)).toBeLessThanOrEqual(height);
    for (const other of panels) {
      if (panel.x !== other.x || panel.y >= other.y) continue;
      expect(panel.y + Number(panel.height)).toBeLessThan(other.y);
    }
  }
  expect(documentViewport(elements)[0].width).toBeGreaterThan(1400);
  const narrow = layoutCanvasDocument(doc, measure, 'notes', {}, false);
  expect(narrow.elements.find(e => e.text === '代码')?.x).toBe(0);
  expect(narrow.elements.some(e => e.text === '01')).toBe(false);
});

it('keeps even short chapters in one column when a table or code exceeds the note width', () => {
  for (const block of ['|a|b|c|d|e|f|\n|---|---|---|---|---|---|\n|1|2|3|4|5|6|', '```\n' + 'x'.repeat(100) + '\n```']) {
    const source = '# 文档\n\n## 一\n\n' + block + '\n\n## 二\n\n结论';
    const { elements } = layoutCanvasDocument({ version: 1, name: 'wide.md', format: 'markdown',
      hash: 'b'.repeat(64), source, blocks: parseMarkdown(source), warnings: [] }, measure, 'wide');
    expect(elements.find(e => e.text === '二')?.x).toBe(0);
    expect(documentViewport(elements)[0].width).toBe(712);
  }
});
