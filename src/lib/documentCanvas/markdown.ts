import { Lexer, type Token, type Tokens } from 'marked';
import type { DocumentBlock } from './types';

// Consume tokens as data. Uploaded HTML is never inserted into the DOM.
function inline(tokens: Token[] | undefined, fallback = ''): string {
  if (!tokens) return fallback;
  return tokens.map(token => {
    if (token.type === 'br') return '\n';
    if (token.type === 'link') return `${inline(token.tokens, token.text)} (${token.href})`;
    if ('tokens' in token && Array.isArray(token.tokens)) return inline(token.tokens);
    return 'text' in token ? String(token.text) : token.raw;
  }).join('');
}
export function parseMarkdown(source: string): DocumentBlock[] {
  const blocks: DocumentBlock[] = [];
  const add = (block: Omit<DocumentBlock, 'id'>) => blocks.push({ ...block, id: `block-${blocks.length}` } as DocumentBlock);
  function walk(tokens: Token[], depth = 0) {
    if (depth > 20) throw new Error('文档层级过深，请按章节拆分');
    for (const token of tokens) visit(token, depth);
  }
  function visit(token: Token, depth: number) {
    if (depth > 20) throw new Error('文档层级过深，请按章节拆分');
    switch (token.type) {
      case 'space': return;
      case 'heading': add({ kind: 'heading', text: inline(token.tokens, token.text), level: token.depth } as DocumentBlock); return;
      case 'code': add({ kind: 'code', text: token.text, language: (token.lang || '').split(/\s/)[0] } as DocumentBlock); return;
      case 'hr': add({ kind: 'divider' }); return;
      case 'table': {
        const table = token as Tokens.Table;
        add({ kind: 'table', rows: [table.header, ...table.rows].map(row => row.map(cell => inline(cell.tokens, cell.text))) } as DocumentBlock); return;
      }
      case 'blockquote': add({ kind: 'quote', text: token.text } as DocumentBlock); return;
      case 'list': (token as Tokens.List).items.forEach((item, index) => {
        const marker = item.task ? item.checked ? '☑ ' : '☐ ' : token.ordered ? `${Number(token.start) + index}. ` : '• ';
        const children = item.tokens.filter(child => child.type !== 'list');
        add({ kind: 'list', text: marker + children.map(child => 'tokens' in child ? inline(child.tokens as Token[], 'text' in child ? String(child.text) : '') : child.raw).join('\n'), depth } as DocumentBlock);
        item.tokens.filter(child => child.type === 'list').forEach(child => visit(child, depth + 1));
      }); return;
      default: {
        const children = 'tokens' in token && Array.isArray(token.tokens) ? token.tokens as Token[] : [];
        if (children.some(child => child.type === 'image')) {
          let buffer: Token[] = [];
          const flush = () => { if (buffer.length) add({ kind: 'paragraph', text: inline(buffer) } as DocumentBlock); buffer = []; };
          children.forEach(child => {
            if (child.type !== 'image') { buffer.push(child); return; }
            flush(); add({ kind: 'image', text: child.text, url: child.href } as DocumentBlock);
          }); flush(); return;
        }
        add({ kind: 'paragraph', text: inline(children.length ? children : undefined, 'text' in token ? String(token.text) : token.raw) } as DocumentBlock);
      }
    }
  }
  walk(Lexer.lex(source, { gfm: true }));
  return blocks;
}
