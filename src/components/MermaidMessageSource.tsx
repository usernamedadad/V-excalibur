"use client";

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Code2 } from 'lucide-react';
import SourceReveal from './SourceReveal';

/** Live output is visible immediately; completed messages keep a compact, expandable transcript. */
export default function MermaidMessageSource({ code, en, streaming = false, reasoning = false }: { code: string; en: boolean; streaming?: boolean; reasoning?: boolean }) {
  const id = useId(), source = useRef<HTMLPreElement>(null), follow = useRef(true);
  const [expanded, setExpanded] = useState<boolean | undefined>();
  const visible = expanded ?? streaming;
  const label = reasoning ? (en ? 'Model reasoning' : '模型思考') : (en ? 'Source' : '源码');
  useLayoutEffect(() => {
    if (streaming && follow.current && source.current) source.current.scrollTop = source.current.scrollHeight;
  }, [code, streaming, visible]);
  return <div className="mt-2 min-w-0">
    <button type="button" aria-expanded={visible} aria-controls={id} onClick={() => setExpanded(!visible)}
      className="editor-record-button mb-2 inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">
      <Code2 className="size-3.5"/>{visible ? (en ? 'Collapse ' : '收起') : (en ? 'Expand ' : '展开')}{label}<ChevronDown className="source-chevron size-3"/>
    </button>
    <SourceReveal open={visible}><pre id={id} ref={source} aria-label={label}
      onScroll={event => { const node = event.currentTarget;follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 40; }}
      className={`whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 ${streaming || reasoning ? 'max-h-40 overflow-auto' : ''}`}>{code}</pre></SourceReveal>
  </div>;
}
