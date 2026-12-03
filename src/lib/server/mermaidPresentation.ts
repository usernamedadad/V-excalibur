/** Explicit presentation requests are app responsibilities, not graph participants. */
export function requestedCornerNote(prompt: string): string | undefined {
  const match = prompt.match(/右上角[^\n。]{0,24}(?:标签|标注|说明)[：:\s]*[「“"]([^」”"\n]{1,500})[」”"]/);
  return match?.[1].trim();
}

export function mermaidPresentationGuidance(prompt: string, preserveType = false): string {
  const architecture = !preserveType && /技术栈|架构图|architecture|tech(?:nology)?\s*stack/i.test(prompt)
    && !/对比|比较|comparison|compare|mindmap|思维导图|block-beta|sequenceDiagram|时序图|erDiagram|ER图/i.test(prompt);
  const note = requestedCornerNote(prompt);
  return [architecture ? '本次主体图型确定为 flowchart，用 subgraph 组织技术栈或架构。禁止 block-beta 和 mindmap；横向分层不是比较矩阵。保留用户明确指定的每条协议关系及端点。' : '',
    note ? `本次右上角独立标签由应用单独排版：${JSON.stringify(note)}。不要把这段文字或“旁路能力”再生成为节点，也不要为标签添加连线；只生成主体图。` : ''].filter(Boolean).join('\n');
}

export function attachRequestedCornerNote(code: string, prompt: string): string {
  const note = requestedCornerNote(prompt);
  if (!note) return code;
  const body = code.replace(/^\s*%% AutoFlow corner-note: [^\n]*(?:\n|$)/gm, '');
  // Put metadata after the diagram header so ordinary Mermaid readers accept it.
  return body.replace(/^(\s*(?:flowchart|graph|block-beta|sequenceDiagram|classDiagram|erDiagram|mindmap|gantt|pie|stateDiagram-v2|journey|gitGraph)\b[^\n]*)/m,
    header => `${header}\n%% AutoFlow corner-note: ${JSON.stringify(note)}`);
}
