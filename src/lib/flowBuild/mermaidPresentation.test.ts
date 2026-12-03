import { expect, it } from 'vitest';
import { mermaidPresentation } from './mermaidPresentation';

it.each(['flowchart LR', 'sequenceDiagram', 'classDiagram', 'erDiagram', 'mindmap', 'gantt', 'journey', 'pie', 'gitGraph', 'stateDiagram-v2'])(
  'reveals validated %s in 180ms without changing the SVG or simulating model progress', code => {
    const svg = {} as SVGSVGElement;
    const result = mermaidPresentation(svg, code);
    expect(result.timeline.duration).toBe(180);expect(result.timeline.cues).toHaveLength(1);
    expect(result.items).toHaveLength(1);expect(svg).toEqual({});
  });
