import { MERMAID_COLORS, paleMermaidColor } from './mermaidPalette';
import { mermaidDiagramBody } from './mermaidMetadata';
import { planMermaidBlockColors } from './mermaidBlockColors';

const primitives = 'rect,polygon,circle,ellipse,path';
const nodeShapes = ':scope > rect,:scope > polygon,:scope > circle,:scope > ellipse,:scope > path.node-bkg,:scope > path.label-container,:scope > g.outer-path path,:scope > g.label-container path,:scope > g.row-rect-odd path,:scope > g.row-rect-even path';

function paint(shape: SVGElement, fill: string, stroke: string) {
  const style = getComputedStyle(shape);
  if ((shape.getAttribute('fill') || style.fill) !== 'none') shape.style.setProperty('fill', fill, 'important');
  const line = shape.getAttribute('stroke') || style.stroke;
  const width = shape.getAttribute('stroke-width') || style.strokeWidth;
  if (line !== 'none' && parseFloat(width) > 0) shape.style.setProperty('stroke', stroke, 'important');
}

function paintUnit(unit: SVGElement, index: number, pale = false) {
  const color = index < 0 ? { fill: '#e2e8f0', stroke: '#94a3b8' } : MERMAID_COLORS[index % MERMAID_COLORS.length];
  const shapes = unit.matches(primitives) ? [unit] : [...unit.querySelectorAll<SVGElement>(nodeShapes)];
  for (const shape of shapes) {
    const row = shape.closest('.row-rect-odd,.row-rect-even');
    paint(shape, pale || row ? paleMermaidColor(color.fill) : color.fill, color.stroke);
  }
  unit.setAttribute('data-color-subject', String(index));
}

function subject(unit: SVGElement, index: number) {
  const section = unit.getAttribute('class')?.match(/(?:section-|section-type-|task-type-|section|task)(\d+)/)?.[1];
  if (section) return `section-${section}`;
  const actor = unit.getAttribute('name');
  if (actor) return `actor-${actor}`;
  const label = unit.querySelector('.label-group,.label.name,.nodeLabel,.cluster-label,.label')?.textContent?.trim();
  return label || unit.id.replace(/^autoflow-.{36}-/, '').replace(/-\d+$/, '') || `unit-${index}`;
}

function contains(outer: DOMRect, inner: DOMRect) {
  return inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
}

/** Style rendered units, never source relationships or geometry. */
export function colorMermaidSvg(svg: SVGSVGElement, code: string) {
  const body = mermaidDiagramBody(code);
  const customClasses = [...body.matchAll(/^\s*classDef\s+([\w,-]+)\s+[^\n]*(?:fill|stroke|color)\s*:/gm)]
    .flatMap(match => match[1].split(','));
  const units = [...svg.querySelectorAll<SVGElement>('g.node,rect.actor,rect.task,rect.section,rect.journey-section')];
  const clusters = [...svg.querySelectorAll<SVGGElement>('g.cluster')].map((unit, index) => ({ unit, key: `group-${subject(unit, index)}`, bounds: unit.getBoundingClientRect() }))
    .sort((a, b) => a.bounds.width * a.bounds.height - b.bounds.width * b.bounds.height);
  const keys = units.map((unit, index) => {
    if (!/^(?:graph\s|flowchart\s|classDiagram\b|stateDiagram-v2\b)/.test(body)) return subject(unit, index);
    const group = clusters.find(cluster => contains(cluster.bounds, unit.getBoundingClientRect()));
    return group?.key || 'diagram-default';
  });
  const palette = [...new Set([...keys, ...clusters.map(cluster => cluster.key)])];
  const indexOf = (key: string) => palette.indexOf(key);
  const isCustom = (unit: SVGElement) => customClasses.some(name => unit.classList.contains(name))
    || [...unit.querySelectorAll<SVGElement>(nodeShapes)].some(shape => Boolean(shape.style.fill || shape.style.stroke));
  clusters.forEach(cluster => { if (!isCustom(cluster.unit)) paintUnit(cluster.unit, indexOf(cluster.key), true); });
  const blockColors = /^block-beta\b/.test(body) ? planMermaidBlockColors(units.map(unit => {
    const box = unit.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  })) : undefined;
  units.forEach((unit, index) => {
    const hasTaskStatus = [...unit.classList].some(name => /^(?:crit|active|done|activeCrit|doneCrit)\d*$/.test(name));
    if (isCustom(unit) || hasTaskStatus || unit.matches('.section-root') || unit.querySelector('.state-start,.state-end')) return;
    const block = blockColors?.[index];
    paintUnit(unit, block?.index ?? indexOf(keys[index]), block?.pale ?? unit.classList.contains('section'));
  });
  if (/^sequenceDiagram\b/.test(body)) colorActivations(svg);
}

function colorActivations(svg: SVGSVGElement) {
  const actors = [...svg.querySelectorAll<SVGRectElement>('rect.actor-top[data-color-subject]')];
  const activations = svg.querySelectorAll<SVGRectElement>('rect[class*="activation"]');
  activations.forEach(activation => {
    const box = activation.getBoundingClientRect();
    const center = box.left + box.width / 2;
    const actor = actors.find(actor => { const bounds = actor.getBoundingClientRect(); return center >= bounds.left && center <= bounds.right; });
    if (actor) paintUnit(activation, Number(actor.getAttribute('data-color-subject')), true);
  });
}
