import { mermaidDiagramBody } from "@/lib/mermaidMetadata";
import { domPresentation } from "./domPresentation";

/** The model has finished already: reveal the validated diagram promptly, without simulated drawing phases. */
export function mermaidPresentation(svg: SVGSVGElement, code: string) {
  const id = `mermaid:${mermaidDiagramBody(code).split(/\s/)[0]}`;
  return { ...domPresentation([{ id, role: 'node', element: svg }]),
    timeline: { duration: 180, phases: [{ phase: 'Reveal' as const, at: 0 }, { phase: 'Complete' as const, at: 180 }],
      cues: [{ id, role: 'node' as const, at: 0, duration: 180 }] } };
}
