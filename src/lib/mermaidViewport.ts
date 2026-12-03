export interface MermaidSize { width: number; height: number }
export interface MermaidViewport { panX: number; panY: number; zoom: number }

/** Fit native SVG units, not the browser's default 300px percentage-width box. */
export function fitMermaidViewport(content: MermaidSize, canvas: MermaidSize): MermaidViewport | null {
  const padding = 48;
  const values = [content.width, content.height, canvas.width, canvas.height];
  if (values.some((value) => !Number.isFinite(value)) || content.width <= 0 || content.height <= 0 ||
    canvas.width <= padding * 2 || canvas.height <= padding * 2) return null;
  const zoom = Math.min(2, (canvas.width - padding * 2) / content.width,
    (canvas.height - padding * 2) / content.height);
  return { zoom, panX: (canvas.width - content.width * zoom) / 2,
    panY: (canvas.height - content.height * zoom) / 2 };
}

/** Keep the same diagram point under the chosen screen-space anchor. */
export function zoomMermaidViewport(view: MermaidViewport, zoom: number, anchor: { x: number; y: number }): MermaidViewport {
  if (![view.zoom, zoom, anchor.x, anchor.y, view.panX, view.panY].every(Number.isFinite) || view.zoom <= 0) return view;
  const nextZoom = Math.max(0.1, Math.min(3, zoom));
  const ratio = nextZoom / view.zoom;
  return { zoom: nextZoom, panX: anchor.x - (anchor.x - view.panX) * ratio,
    panY: anchor.y - (anchor.y - view.panY) * ratio };
}
