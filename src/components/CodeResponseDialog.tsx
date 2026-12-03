"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from 'react-dom';
import { Clock3, Maximize2, Minimize2, X } from "lucide-react";
import { useCopyFeedback } from '@/lib/hooks/useCopyFeedback';
import CopyFeedbackIcon from './CopyFeedbackIcon';
import { useLanguage } from "@/components/LanguageProvider";
import "./CodeResponseDialog.css";

interface Props {
  code: string;
  language: string;
  durationMs: number;
  onClose: () => void;
  title?: string;
  followOutput?: boolean;
}

export default function CodeResponseDialog({ code, language, durationMs, onClose, title, followOutput = true }: Props) {
  const { t, locale } = useLanguage();
  const { copied, copy } = useCopyFeedback(code);
  const [expanded, setExpanded] = useState(false);
  const windowRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const sourceRef = useRef<HTMLPreElement>(null), follow = useRef(true);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    windowRef.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation(); closeRef.current();
    };
    // The native canvas handles Escape globally. Capture it before the canvas
    // so the code window remains dismissible after focus has moved.
    window.addEventListener('keydown', escape, true);
    return () => { window.removeEventListener('keydown', escape, true); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useLayoutEffect(() => {
    if (!sourceRef.current) return;
    if (!followOutput) sourceRef.current.scrollTop = 0;
    else if (follow.current) sourceRef.current.scrollTop = sourceRef.current.scrollHeight;
  }, [code, followOutput]);

  const time = (durationMs / 1000).toFixed(1);
  const displayCode = useMemo(() => formatCodeForReading(code, language), [code, language]);

  return createPortal(
    <div
      className={`code-window-host ${expanded ? 'is-expanded' : ''}`}
      onMouseDown={(event) => { if (expanded && event.target === event.currentTarget) onClose(); }}
    >
      <section
        ref={windowRef} tabIndex={-1}
        role="dialog"
        aria-modal={expanded}
        aria-label={title || t("editor.codeTitle")}
        className="code-window"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
          if (event.key !== 'Tab' || !expanded) return;
          const buttons = windowRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
          const first = buttons?.[0], last = buttons?.[buttons.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === windowRef.current)) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-white">{title || t("editor.codeTitle")}</h2>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-white/10">{language}</span>
              {durationMs > 0 && <span className="inline-flex items-center gap-1"><Clock3 className="size-3" />{t("editor.responseDuration", { time })}</span>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => setExpanded(value => !value)} className="studio-icon-button" aria-label={locale === 'en' ? (expanded ? 'Restore window' : 'Maximize window') : (expanded ? '还原窗口' : '放大窗口')} title={locale === 'en' ? (expanded ? 'Restore window' : 'Maximize window') : (expanded ? '还原窗口' : '放大窗口')}>
              {expanded ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}
            </button>
            <button type="button" onClick={() => void copy()} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10">
              <CopyFeedbackIcon copied={copied}/>{t("editor.copyCode")}<span className="sr-only" role="status">{copied ? t("editor.codeCopied") : ''}</span>
            </button>
            <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white" aria-label={t("common.close")}>
              <X className="size-4" />
            </button>
          </div>
        </header>
        <pre ref={sourceRef} onScroll={event => { const node = event.currentTarget; follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 30; }} className="min-h-0 flex-1 overflow-auto bg-[#f8fafc] p-4 text-xs leading-5 text-slate-700 dark:bg-[#0b1220] dark:text-slate-200">
          <code>{displayCode}</code>
        </pre>
      </section>
    </div>, document.body
  );
}

function formatCodeForReading(code: string, language: string): string {
  if (!language.toLowerCase().includes("json") && !/^[\s]*[\[{]/.test(code)) return code;
  try {
    return JSON.stringify(JSON.parse(code), null, 2);
  } catch {
    return code;
  }
}
