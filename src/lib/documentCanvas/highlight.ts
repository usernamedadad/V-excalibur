import Prism from 'prismjs';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-yaml';

export interface CodeSpan { text: string; color: string }
const colors: Record<string, string> = { comment: '#94a3b8', keyword: '#c4b5fd', string: '#a7f3d0',
  number: '#fbbf24', boolean: '#fbbf24', function: '#93c5fd', 'class-name': '#67e8f9', operator: '#fda4af' };

/** Tokens remain plain strings, never HTML. Unknown languages retain all source. */
export function codeSpans(source: string, language: string): CodeSpan[][] {
  const aliases: Record<string, string> = { py: 'python', js: 'javascript', ts: 'typescript', sh: 'bash', yml: 'yaml', html: 'markup' };
  const grammar = Prism.languages[aliases[language] || language];
  const tokens = grammar ? Prism.tokenize(source, grammar) : [source];
  const lines: CodeSpan[][] = [[]];
  function append(value: string | Prism.Token | (string | Prism.Token)[], color = '#e2e8f0') {
    if (Array.isArray(value)) { value.forEach(part => append(part, color)); return; }
    if (typeof value !== 'string') { append(value.content, colors[value.type] ?? color); return; }
    value.split('\n').forEach((text, index) => {
      if (index) lines.push([]);
      if (!text) return;
      const line = lines.at(-1)!, last = line.at(-1);
      if (last?.color === color) last.text += text; else line.push({ text, color });
    });
  }
  append(tokens);
  return lines;
}
