'use client';
import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { CanvasDocument } from '@/lib/documentCanvas/types';
import { FileText } from 'lucide-react';
import { Button } from './ui/button';
import { ChoiceSelect } from './ui/choice-select';
import { useCopyFeedback } from '@/lib/hooks/useCopyFeedback';
import CopyFeedbackIcon from './CopyFeedbackIcon';

export default function DocumentSourceButton({ documents, en }: { documents?: CanvasDocument[]; en: boolean }) {
  const [open, setOpen] = useState(false), [index, setIndex] = useState(0);
  const document = documents?.[index] || documents?.[0];
  const content = !document ? '' : document.format === 'docx' ? document.blocks.map(block => block.kind === 'table'
    ? block.rows.map(row => row.join('\t')).join('\n') : 'text' in block ? block.text : '').join('\n\n') : document.source;
  const { copied, copy, reset } = useCopyFeedback(content);
  if (!document || !documents?.length) return null;
  return <>
    <Button variant="ghost" size="xs" onClick={() => setOpen(true)} className="editor-control"><FileText className="size-3.5" />{en ? 'Source' : '原文'}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="sm:max-w-3xl">
      <DialogHeader><DialogTitle>{en ? 'Imported document' : '导入的原文'}</DialogTitle></DialogHeader>
      <ChoiceSelect label={en ? 'Source document' : '原文文档'} placeholder={document.name} value={String(index)}
        onChange={value => { setIndex(Number(value)); reset(); }} className="max-w-full"
        options={documents.map((item, i) => ({ value: String(i), label: item.name }))} />
      <p className="text-sm text-slate-500">{en ? 'Original import; canvas edits do not change this source.' : '保留导入时的内容；画布上的编辑不会回写原文。'}</p>
      <textarea readOnly aria-label={en ? 'Original content' : '原文内容'} value={content} className="h-80 w-full resize-y rounded border bg-slate-50 p-4 font-mono text-sm whitespace-pre" />
      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={() => void copy()}><CopyFeedbackIcon copied={copied}/>{en ? 'Copy' : '复制原文'}<span className="sr-only" role="status">{copied ? en ? 'Copied' : '已复制' : ''}</span></Button>
        <Button onClick={() => {
          const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
          const link = window.document.createElement('a'); link.href = url;
          link.download = document.format === 'docx' ? `${document.name}.txt` : document.name;
          link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>{en ? 'Download source' : '下载原文'}</Button>
      </div>
    </DialogContent></Dialog>
  </>;
}
