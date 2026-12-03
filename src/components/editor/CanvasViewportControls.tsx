"use client";

import { Maximize, Minus, Plus } from "lucide-react";

export default function CanvasViewportControls({ zoom, onZoomChange, onFit, en, disabled = false, minZoom = .1, maxZoom = 3 }: {
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onFit: () => void;
  en: boolean;
  disabled?: boolean;
  minZoom?: number;
  maxZoom?: number;
}) {
  const zoomOut = en ? "Zoom out" : "缩小";
  const zoomIn = en ? "Zoom in" : "放大";
  const reset = en ? "Reset zoom" : "重置缩放";
  const fit = en ? "Fit to canvas" : "适应画布";
  return <div className="editor-viewport-controls" role="group" aria-label={en ? "Canvas view" : "画布视图"}>
    <button type="button" className="editor-control" aria-label={zoomOut} title={zoomOut} disabled={disabled || zoom <= minZoom} onClick={() => onZoomChange(Math.max(minZoom, zoom - .15))}><Minus size={16}/></button>
    <button type="button" className="editor-control editor-zoom-value" aria-label={reset} title={reset} disabled={disabled} onClick={() => onZoomChange(1)}>{Math.round(zoom * 100)}%</button>
    <button type="button" className="editor-control" aria-label={zoomIn} title={zoomIn} disabled={disabled || zoom >= maxZoom} onClick={() => onZoomChange(Math.min(maxZoom, zoom + .15))}><Plus size={16}/></button>
    <span className="editor-control-divider" aria-hidden="true"/>
    <button type="button" className="editor-control" aria-label={fit} title={fit} disabled={disabled} onClick={onFit}><Maximize size={16}/></button>
  </div>;
}
