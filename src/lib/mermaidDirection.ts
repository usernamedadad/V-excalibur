import type { FlowDirection } from './shared/types';
import { mermaidDiagramBody } from './mermaidMetadata';
export function supportsMermaidDirection(code: string) {
  return /^(?:graph\s|flowchart\s|classDiagram\b|erDiagram\b|stateDiagram-v2\b)/.test(mermaidDiagramBody(code));
}
export function mermaidSourceDirection(code: string): FlowDirection | undefined {
  const body = mermaidDiagramBody(code);
  if (!supportsMermaidDirection(body)) return undefined;
  const flow = body.match(/^(?:graph|flowchart)\s+(TD|TB|LR|BT|RL)\b/);
  if (flow) return flow[1] === 'TB' ? 'TD' : flow[1] as FlowDirection;
  let depth = 0;
  for (const line of body.split('\n').slice(1)) {
    if (line.trim().startsWith('%%')) continue;
    const match = !depth && line.trim().match(/^direction\s+(TD|TB|LR|BT|RL)\s*$/);
    if (match) return match[1] === 'TB' ? 'TD' : match[1] as FlowDirection;
    depth += (line.match(/\{/g)?.length || 0) - (line.match(/\}/g)?.length || 0);
  }
  return 'TD';
}
/** Only change the top-level declaration; nested subgraph/state directions remain intact. */
export function withMermaidDirection(code: string, direction: FlowDirection) {
  if (!supportsMermaidDirection(code)) return code;
  if (/^(graph|flowchart)\s/m.test(code)) return code.replace(/^(graph|flowchart)(?:[ \t]+(?:TD|TB|LR|BT|RL)\b)?/m, `$1 ${direction}`);
  const lines = code.split('\n');
  const header = lines.findIndex(line => /^(classDiagram|erDiagram|stateDiagram-v2)\b/.test(line));
  let depth = 0, found = -1;
  for (let i = header + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!depth && /^direction\s+(TB|TD|BT|LR|RL)\s*$/.test(line)) { found = i; break; }
    if (!line.startsWith('%%')) depth += (line.match(/\{/g)?.length || 0) - (line.match(/\}/g)?.length || 0);
  }
  const statement = `    direction ${direction === 'TD' ? 'TB' : direction}`;
  if (found >= 0) lines[found] = statement;
  else lines.splice(header + 1, 0, statement);
  return lines.join('\n');
}
