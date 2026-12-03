"use client";

import { PanelRightOpen } from 'lucide-react';
import { createContext, useContext, type RefObject } from 'react';

export const CanvasZenContext = createContext<{
  active: boolean;
  en: boolean;
  toggle: () => void;
  buttonRef: RefObject<HTMLButtonElement | null>;
  assistantOpener?: {
    buttonRef: RefObject<HTMLButtonElement | null>;
    open: () => void;
  };
} | null>(null);

export default function CanvasZenControl() {
  const zen = useContext(CanvasZenContext);
  if (!zen) return null;
  const label = zen.en ? (zen.active ? 'Exit zen mode' : 'Enter zen mode') : (zen.active ? '退出禅模式' : '进入禅模式');
  return <button ref={zen.buttonRef} type="button" className="editor-zen-button" onClick={zen.toggle}
    title={zen.active ? `${label}（Esc）` : label} aria-label={label} aria-pressed={zen.active}>
    <span>禅</span>
  </button>;
}

export function CanvasAssistantControl() {
  const canvas = useContext(CanvasZenContext);
  if (!canvas?.assistantOpener || canvas.active) return null;
  const label = canvas.en ? 'Open drawing assistant' : '打开绘图助手';
  return <button ref={canvas.assistantOpener.buttonRef} type="button" className="editor-assistant-reopen"
    title={label} aria-label={label} aria-controls="editor-ai-panel" aria-expanded={false}
    onClick={canvas.assistantOpener.open}>
    <PanelRightOpen size={18} aria-hidden="true"/>
    <span>{canvas.en ? 'Assistant' : '绘图助手'}</span>
  </button>;
}
