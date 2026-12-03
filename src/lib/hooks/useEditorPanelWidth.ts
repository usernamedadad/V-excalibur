"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export const DEFAULT_AI_WIDTH = 396;
export const MIN_AI_WIDTH = 330;
export const MAX_AI_WIDTH = 616;
const STORAGE_KEY = "autoflow.editor.aiWidth";

export function clampAIWidth(value: number, viewport: number) {
  const max = Math.max(MIN_AI_WIDTH, Math.min(MAX_AI_WIDTH, viewport - 600));
  return Math.round(Math.max(MIN_AI_WIDTH, Math.min(max, Number.isFinite(value) ? value : DEFAULT_AI_WIDTH)));
}

export function useEditorPanelWidth(side: "left" | "right" = "left") {
  const [width, setWidth] = useState(DEFAULT_AI_WIDTH);
  const [dragging, setDragging] = useState(false);
  const latestWidth = useRef(width); latestWidth.current = width;
  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    setWidth(clampAIWidth(stored ? Number(stored) : DEFAULT_AI_WIDTH, window.innerWidth));
    const resize = () => setWidth(value => clampAIWidth(value, window.innerWidth));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const update = (value: number, persist = true) => {
    const next = clampAIWidth(value, window.innerWidth);
    latestWidth.current = next;
    setWidth(next);
    if (persist) window.localStorage.setItem(STORAGE_KEY, String(next));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) update(side === "right" ? window.innerWidth - event.clientX : event.clientX, false);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    update(side === "right" ? window.innerWidth - event.clientX : event.clientX);
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
  };
  const endDrag = () => { setDragging(false); window.localStorage.setItem(STORAGE_KEY, String(latestWidth.current)); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) return;
    event.preventDefault();
    const delta = (event.key === "ArrowLeft" ? -20 : 20) * (side === "right" ? -1 : 1);
    update(event.key === "Home" ? DEFAULT_AI_WIDTH : width + delta);
  };
  return { width, dragging, onPointerMove, onPointerDown, onPointerUp, onPointerCancel: endDrag, onLostPointerCapture: endDrag, onKeyDown };
}
