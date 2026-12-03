import type { MermaidAppearance } from './mermaidAppearance';
import { HANDWRITING_FONT } from './mermaidFonts';
import { mermaidDiagramBody } from './mermaidMetadata';
import { mermaidRasterSvg } from './export/mermaidSvg';
import { colorMermaidSvg } from './mermaidColorSvg';
import { appendMermaidCornerNote } from './mermaidCornerNote';

const nativeSketch = /^(?:graph\s|flowchart\s|classDiagram\b|erDiagram\b|stateDiagram-v2\b)/;

/** Keep official diagram geometry; this layer only changes presentation. */
export async function styleMermaidSvg(markup: string, code: string, appearance: MermaidAppearance) {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  host.innerHTML = markup;
  document.body.append(host);
  try {
    let svg = host.querySelector('svg')!;
    if (!svg) throw new Error('Mermaid 渲染结果为空');
    if (appearance === 'soft') colorMermaidSvg(svg, code);
    if (appearance === 'sketch') {
      svg.querySelectorAll<SVGElement | HTMLElement>('text,tspan,foreignObject div,foreignObject span')
        .forEach(text => text.style.setProperty('font-family', HANDWRITING_FONT, 'important'));
      if (!nativeSketch.test(mermaidDiagramBody(code))) {
        const { Svg2Roughjs } = await import('svg2roughjs');
        const source = mermaidRasterSvg(svg);
        host.append(source);
        const target = document.createElement('div');
        host.append(target);
        const sketch = new Svg2Roughjs(target);
        sketch.svg = source;
        sketch.seed = 7;
        sketch.randomize = false;
        sketch.fontFamily = HANDWRITING_FONT;
        sketch.roughConfig = { seed:7, roughness:0.7, bowing:0.5, fillStyle:'hachure', hachureGap:8, strokeWidth:1.1 };
        const result = await sketch.sketch();
        if (!(result instanceof SVGSVGElement)) throw new Error('草图适配失败，原图未更改');
        const width=Number(result.getAttribute('width')),height=Number(result.getAttribute('height'));
        if (!(width>0 && height>0)) throw new Error('草图尺寸无效，原图未更改');
        result.setAttribute('viewBox',`0 0 ${width} ${height}`);
        svg = result;
        svg.setAttribute('data-sketch-adapter', 'vector');
      }
    }
    appendMermaidCornerNote(svg, code);
    svg.setAttribute('data-appearance', appearance);
    return svg.outerHTML;
  } finally { host.remove(); }
}

