"use client";

import { useEffect, type RefObject } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

/** Keep the same scene point at the viewport center as the assistant changes size. */
export function useCanvasResizeCenter(api: ExcalidrawImperativeAPI | null, host: RefObject<HTMLDivElement | null>, ready: boolean) {
  useEffect(() => {
    const node = host.current;
    if (!api || !node || !ready) return;
    let previous = node.getBoundingClientRect();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = node.getBoundingClientRect();
        const dx = next.width - previous.width, dy = next.height - previous.height;
        previous = next;
        if ((!dx && !dy) || !api.getSceneElements().length) return;
        const state = api.getAppState();
        api.updateScene({ appState: {
          scrollX: state.scrollX + dx / (2 * state.zoom.value),
          scrollY: state.scrollY + dy / (2 * state.zoom.value),
        }, captureUpdate: 'NEVER' });
      });
    });
    observer.observe(node);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [api, host, ready]);
}
