interface TextRun {
  text:string; x:number; y:number; width:number; rotation:number;
  matrix:DOMMatrix; font:string; fill:string; opacity:number;
}
function textOpacity(node:Element,svg:SVGSVGElement) {
  let value=Number(getComputedStyle(node).fillOpacity);
  for(let parent:Element|null=node;parent;parent=parent.parentElement) {
    value*=Number(getComputedStyle(parent).opacity);
    if(parent===svg) break;
  }
  return value;
}
/** SVG image decoding can finish before embedded web fonts are painted. Draw text
 * using the document's loaded fonts, with positions measured by the SVG engine. */
export async function svgTextLayer(svg:SVGSVGElement) {
  const host=document.createElement('div');
  host.style.cssText='position:absolute;left:-100000px;top:0;opacity:0;pointer-events:none';
  const measured=svg.cloneNode(true) as SVGSVGElement;
  measured.style.width=`${svg.getAttribute('width')}px`;
  measured.style.height=`${svg.getAttribute('height')}px`;
  measured.style.maxWidth='none';
  host.append(measured);document.body.append(host);
  try {
    measured.getBoundingClientRect(); // Trigger font usage before awaiting readiness.
    await document.fonts.ready;
    const rect=measured.getBoundingClientRect();
    const runs:TextRun[]=[];
    for(const text of measured.querySelectorAll<SVGTextElement>('text')) {
      const spans=[...text.querySelectorAll<SVGTSpanElement>('tspan')].filter(span=>!span.querySelector('tspan'));
      for(const node of spans.length ? spans : [text]) {
        const count=node.getNumberOfChars();
        const content=(node.textContent || '').replace(/\s+/g,' ').trim();
        const transform=node.getScreenCTM();
        if(!count || !content || !transform) continue;
        const style=getComputedStyle(node);
        const position=node.getStartPositionOfChar(0);
        const opacity=textOpacity(node,measured);
        const matrix=DOMMatrix.fromMatrix(transform);
        matrix.e-=rect.left;matrix.f-=rect.top;
        runs.push({text:content,x:position.x,y:position.y,width:node.getComputedTextLength(),rotation:node.getRotationOfChar(0),matrix,
          font:`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,fill:style.fill,opacity});
      }
    }
    return runs;
  }finally{host.remove();}
}
export function paintSvgText(context:CanvasRenderingContext2D,runs:TextRun[],scale:number) {
  for(const run of runs) {
    if(run.fill==='none' || !run.opacity) continue;
    const {a,b,c,d,e,f}=run.matrix;
    context.save();context.setTransform(scale*a,scale*b,scale*c,scale*d,scale*e,scale*f);
    context.translate(run.x,run.y);context.rotate(run.rotation*Math.PI/180);
    context.font=run.font;context.textAlign='left';context.textBaseline='alphabetic';
    context.fillStyle=run.fill;context.globalAlpha=run.opacity;
    const width=context.measureText(run.text).width;
    if(width>0 && run.width>0)context.scale(run.width/width,1);
    context.fillText(run.text,0,0);context.restore();
  }
}
