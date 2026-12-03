import { mermaidDiagramConfig, type MermaidAppearance } from './mermaidAppearance';
import { enqueueMermaidRender } from './mermaidRenderQueue';
import { sanitizeMermaidCode } from './mermaidUtils';
import { loadMermaidFonts } from './mermaidFonts';
import { styleMermaidSvg } from './mermaidSvgStyle';
import { managedMermaidSource } from './mermaidColorPolicy';
export type PreparedMermaidRender = { code: string; appearance: MermaidAppearance; result: Awaited<ReturnType<typeof renderMermaidDiagram>> };
export function renderMermaidDiagram(code: string, appearance: MermaidAppearance, signal?: AbortSignal) {
  return enqueueMermaidRender(async () => {
    signal?.throwIfAborted();
    await loadMermaidFonts(code, appearance === 'sketch');
    const { default: mermaid } = await import('mermaid');
    mermaid.initialize(mermaidDiagramConfig(appearance) as Parameters<typeof mermaid.initialize>[0]);
    // Product appearance takes precedence over imported per-diagram styling.
    const source = managedMermaidSource(sanitizeMermaidCode(code).replace(/^---\s*\n[\s\S]*?\n---\s*\n/, '')
      .replace(/%%\{[\s\S]*?\}%%/g, ''));
    const rendered = await mermaid.render(`autoflow-${crypto.randomUUID()}`, source);
    signal?.throwIfAborted();
    return { ...rendered, svg: await styleMermaidSvg(rendered.svg, source, appearance) };
  });
}
