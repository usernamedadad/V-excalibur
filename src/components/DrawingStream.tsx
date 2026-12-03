'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Code2, Maximize2 } from 'lucide-react';
import SourceReveal from './SourceReveal';

export default function DrawingStream({ code, en, onInspect }: { code: string; en: boolean; onInspect: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const source = useRef<HTMLPreElement>(null), follow = useRef(true);
  useLayoutEffect(() => {
    if (follow.current && source.current) source.current.scrollTop = source.current.scrollHeight;
  }, [code, expanded]);
  return <div className="drawing-stream">
    <div className="drawing-stream-heading">
      <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}><Code2 size={14}/>{en ? 'Live drawing data' : '实时绘图数据'}<ChevronDown className="source-chevron" size={12}/></button>
      <button type="button" onClick={onInspect} aria-label={en ? 'Inspect live output' : '查看实时输出'} title={en ? 'Inspect live output' : '查看实时输出'}><Maximize2 size={13}/></button>
    </div>
    <SourceReveal open={expanded}><pre id={id} ref={source} aria-label={en ? 'Live drawing data' : '实时绘图数据'} onScroll={event => {
      const node = event.currentTarget; follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 30;
    }}>{code}</pre></SourceReveal>
  </div>;
}
