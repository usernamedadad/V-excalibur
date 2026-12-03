import { mermaidDiagramConfig, type MermaidAppearance } from "./mermaidAppearance";
import { enqueueMermaidRender } from "./mermaidRenderQueue";
import { sanitizeMermaidCode } from "./mermaidUtils";
import { renderMermaidDiagram } from './renderMermaidDiagram';

/** Validate generated syntax before replacing the user's saved source or visible diagram. */
export function validateMermaidSource(code: string, appearance: MermaidAppearance, signal: AbortSignal) {
  if (typeof document !== 'undefined') return renderMermaidDiagram(code, appearance, signal)
    .catch(error => { signal.throwIfAborted(); throw new Error(`Mermaid 渲染失败，原图未更改：${(error as Error).message}`); });
  return enqueueMermaidRender(async () => {
    signal.throwIfAborted();
    const { default: mermaid } = await import("mermaid");
    signal.throwIfAborted();
    mermaid.initialize(mermaidDiagramConfig(appearance) as Parameters<typeof mermaid.initialize>[0]);
    try {
      if (!await mermaid.parse(sanitizeMermaidCode(code))) throw new Error("Invalid syntax");
    } catch {
      signal.throwIfAborted();
      throw new Error("Mermaid 代码存在语法问题，原图未更改。");
    }
    signal.throwIfAborted();
  });
}
