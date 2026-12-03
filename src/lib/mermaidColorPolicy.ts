export type MermaidColorPolicy = 'managed' | 'preserve';
const metadata = /^\s*%% AutoFlow colors: (managed|preserve)[ \t]*$/m;
const header = /^(\s*(?:flowchart|graph|block-beta|sequenceDiagram|classDiagram|erDiagram|mindmap|gantt|pie|stateDiagram(?:-v2)?|journey|gitGraph)\b[^\n]*)/m;

export function mermaidColorPolicy(code: string): MermaidColorPolicy | undefined {
  return code.match(metadata)?.[1] as MermaidColorPolicy | undefined;
}

/** Literal colors in the user's instruction are requirements, not decorative
 * choices inferred from node names. A model forgetting metadata must not erase them. */
export function requestsMermaidColors(prompt: string): boolean {
  const instruction = prompt.replace(/(?:白色\s*背景|背景\s*(?:为|是|使用|用)?\s*白色|\bwhite\s+background\b)/gi, '');
  return /#[\da-f]{3}(?:[\da-f]{3})?\b|\brgba?\s*\(|(?:红|绿|蓝|黄|橙|紫|粉|黑|白|灰|青|棕)色|红黄绿|品牌色|\b(?:red|green|blue|yellow|orange|purple|pink|black|white|grey|gray|cyan|brand\s+colou?rs?)\b/i.test(instruction);
}

/** New AI output delegates decoration to the style selector. Existing source and
 * deliberate user colors keep their explicit styles, without guessing color meaning. */
export function withMermaidColorPolicy(code: string, currentCode?: string, preserveRequestedColors = false): string {
  const policy = preserveRequestedColors ? 'preserve' : mermaidColorPolicy(code)
    ?? (currentCode ? mermaidColorPolicy(currentCode) ?? 'preserve' : 'managed');
  const clean = code.replace(/^\s*%% AutoFlow colors: (?:managed|preserve)[ \t]*(?:\n|$)/gm, '');
  return clean.replace(header, line => `${line}\n%% AutoFlow colors: ${policy}`);
}

function splitOutside(value: string, delimiter: string): string[] {
  const parts: string[] = [];
  let quote = '', depth = 0, start = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\') { i++; continue; }
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === delimiter && depth === 0) { parts.push(value.slice(start, i)); start = i + 1; }
  }
  return [...parts, value.slice(start)];
}

const paintProperties = new Set(['fill', 'stroke', 'color', 'background', 'background-color']);

/** Only a render copy is cleaned. Preserve labels, IDs, relationships and
 * non-color styles; do not erase explicit colors in imported/manual source. */
export function managedMermaidSource(code: string): string {
  if (mermaidColorPolicy(code) !== 'managed') return code;
  return code.split('\n').map(line => splitOutside(line, ';').map(statement => {
    const match = statement.match(/^(\s*(?:(?:classDef|style)\s+[\w,-]+|linkStyle\s+(?:default|[\d, ]+))\s+)(.*)$/);
    if (!match) return statement;
    const properties = splitOutside(match[2], ',').filter(property =>
      !paintProperties.has(property.split(':', 1)[0].trim().toLowerCase()));
    return properties.some(property => property.trim()) ? match[1] + properties.join(',') : '';
  }).join(';')).join('\n');
}
