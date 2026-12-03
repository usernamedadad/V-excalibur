"use client";

import { LoaderCircle, MessageCircle } from 'lucide-react';
import type { MermaidProgress } from '@/lib/mermaidStream';
import MermaidMessageSource from './MermaidMessageSource';

export default function MermaidGenerationProgress({ value, en, reasoning }: { value: MermaidProgress; en: boolean; reasoning?: string }) {
  const labels = en ? { waiting: 'Waiting for the model', thinking: 'The model is processing', receiving: 'Generating diagram',
    validating: 'Checking diagram', saving: 'Saving diagram' }
    : { waiting: '等待模型响应', thinking: '模型正在处理', receiving: '正在生成图表', validating: '正在检查图表', saving: '正在保存图表' };
  return <div className="mermaid-generation-progress flex gap-2.5 py-2 text-xs text-slate-500" data-phase={value.phase}>
    <span className="grid size-6 shrink-0 place-items-center"><MessageCircle className="size-3.5"/></span>
    <div className="ai-message ai-message-assistant min-w-0">
    {reasoning && <div className="mb-3" data-model-reasoning><MermaidMessageSource code={reasoning} en={en} reasoning streaming/></div>}
    <div role="status" className="flex items-center gap-2"><LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true"/>{labels[value.phase]}</div>
    {value.code && <MermaidMessageSource code={value.code} en={en} streaming/>}
    </div>
  </div>;
}
