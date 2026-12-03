"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Engines supply behavior; the workspace owns the position of their controls.
export const EditorCanvasSlots = createContext<{ flow: HTMLDivElement | null }>({ flow: null });

export function EditorFlowControls({ children }: { children: ReactNode }) {
  const { flow } = useContext(EditorCanvasSlots);
  return flow ? createPortal(children, flow) : null;
}
