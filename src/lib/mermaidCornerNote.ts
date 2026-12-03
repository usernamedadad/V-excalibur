const PREFIX = '%% AutoFlow corner-note: ';

/** Optional presentation metadata, not a participant or a graph edge. */
export function mermaidCornerNote(code: string): string | undefined {
  const row = code.split(/\r?\n/).find(line => line.trimStart().startsWith(PREFIX));
  if (!row || row.length > 3000) return undefined;
  try {
    const value: unknown = JSON.parse(row.trimStart().slice(PREFIX.length));
    if (typeof value !== 'string' || value.length > 500) return undefined;
    return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || undefined;
  } catch { return undefined; }
}

/** Extend the SVG canvas above the graph; never move nodes or invent layout edges. */
export function appendMermaidCornerNote(svg: SVGSVGElement, code: string) {
  const note = mermaidCornerNote(code);
  if (!note || svg.querySelector('[data-autoflow-corner-note]')) return;
  const [x, y, width, height] = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  const lines: string[] = [];
  let line = '', units = 0;
  for (const char of note) {
    const size = /[\u0000-\u007f]/.test(char) ? 1 : 2;
    if (units + size > 48) { lines.push(line); line = ''; units = 0; }
    line += char; units += size;
  }
  if (line) lines.push(line);
  const boxWidth = Math.max(160, Math.max(...lines.map(row => [...row].reduce((n, c) => n + (/[\u0000-\u007f]/.test(c) ? 7.5 : 15), 0))) + 28);
  const boxHeight = lines.length * 22 + 20, gap = 20, canvasWidth = Math.max(width, boxWidth);
  const ns = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(ns, 'g');
  group.setAttribute('data-autoflow-corner-note', 'true');
  group.setAttribute('transform', `translate(${x + canvasWidth - boxWidth} ${y - boxHeight - gap})`);
  const rect = document.createElementNS(ns, 'rect');
  Object.entries({ width: boxWidth, height: boxHeight, rx: 8, fill: '#f8fafc', stroke: '#94a3b8' })
    .forEach(([key, value]) => rect.setAttribute(key, String(value)));
  group.append(rect);
  lines.forEach((row, index) => {
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', '14'); text.setAttribute('y', String(26 + index * 22));
    text.style.cssText = 'font-family:Arial,sans-serif;font-size:14px;fill:#334155;stroke:none';
    text.textContent = row;
    group.append(text);
  });
  svg.append(group);
  svg.setAttribute('viewBox', `${x} ${y - boxHeight - gap} ${canvasWidth} ${height + boxHeight + gap}`);
  svg.setAttribute('height', String(height + boxHeight + gap));
  if (svg.getAttribute('width') !== '100%') svg.setAttribute('width', String(canvasWidth));
  svg.style.maxWidth = `${canvasWidth}px`;
}
