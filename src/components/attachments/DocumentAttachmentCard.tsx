"use client";

import { Check, FileCode2, FilePenLine, FileText, Link2, Workflow, X } from "lucide-react";
import type { HomeAttachment } from "@/lib/homeDraft";
import { supportsDocumentLayout } from "@/lib/documentCanvas/types";
import { recommendDocumentPurpose } from "@/lib/attachments/task";
import SegmentedControl from "@/components/workbench/SegmentedControl";

interface Props {
  item: HomeAttachment;
  prompt: string;
  english: boolean;
  disabled: boolean;
  compact?: boolean;
  onPurpose: (purpose: "diagram" | "layout") => void;
  onRemove: () => void;
}

export default function DocumentAttachmentCard({ item, prompt, english: en, disabled, compact = false, onPurpose, onRemove }: Props) {
  const layout = Boolean(item.file && supportsDocumentLayout(item.name));
  const purpose = item.documentPurpose || recommendDocumentPurpose(prompt);
  const extension = item.name.split('.').pop()?.toUpperCase() || 'FILE';
  const code = /\.(js|jsx|ts|tsx|py|java|c|cpp|cs|go|rs|rb|php|sh|ps1|sql|css|vue|json|ya?ml|xml|html?)$/i.test(item.name);
  const Icon = item.url ? Link2 : code ? FileCode2 : FileText;
  const size = item.file ? (item.file.size >= 1024 * 1024
    ? `${(item.file.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.ceil(item.file.size / 1024))} KB`) : '';
  const choices = [
    { value: 'diagram', label: en ? 'Turn into diagram' : '转成图表', icon: Workflow },
    { value: 'layout', label: en ? 'Hand-drawn document' : '原文手绘排版', icon: FilePenLine },
  ] as const;
  const groupLabel = `${en ? 'Document use' : '文档用途'} ${item.name}`;

  if (compact) return <div className="document-attachment">
    <div className="document-attachment-info">
      <span className="document-attachment-icon"><Icon size={17} aria-hidden="true"/></span>
      <div className="document-attachment-details">
        <span className="attachment-filename" title={item.url || item.name}>{item.name}</span>
        {layout && <SegmentedControl label={groupLabel} value={purpose} onChange={onPurpose}
          disabled={disabled} className="attachment-purpose-segments"
          options={choices.map(({ value, label, icon: PurposeIcon }) => ({
            value,
            label: <><PurposeIcon size={13} aria-hidden="true"/><span>{label}</span></>,
          }))}/>}
      </div>
      <button type="button" className="attachment-remove" disabled={disabled}
        aria-label={`${en ? 'Remove' : '移除'} ${item.name}`} onClick={onRemove}><X size={15} aria-hidden="true"/></button>
    </div>
  </div>;

  return <div className="document-attachment" data-kind={item.url ? 'link' : code ? 'code' : 'document'}>
    <div className="document-attachment-info">
      <span className="document-attachment-icon"><Icon size={20} strokeWidth={1.6} aria-hidden="true" /></span>
      <div className="document-attachment-details">
        <span className="document-attachment-name" title={item.url || item.name}>{item.name}</span>
        <span className="document-attachment-meta">{item.url ? (en ? 'Web reference' : '网页资料') : `${extension} · ${size}`}</span>
      </div>
      <button type="button" className="attachment-remove" disabled={disabled}
        aria-label={`${en ? 'Remove' : '移除'} ${item.name}`} onClick={onRemove}><X size={15} aria-hidden="true" /></button>
    </div>
    {layout && <div className="document-attachment-purpose" role="group" aria-label={groupLabel}>
      {choices.map(({ value, label, icon: PurposeIcon }) => {
        const selected = purpose === value;
        return <button type="button" key={value} disabled={disabled} aria-pressed={selected} onClick={() => onPurpose(value)}
          title={value === 'diagram' ? (en ? 'Use AI to organize the content into a diagram' : '用 AI 提炼内容并组织成图表')
            : (en ? 'Keep the content in a new Excalidraw canvas. No model needed.' : '保留内容，在新的 Excalidraw 画布中手绘排版，无需模型。')}>
          <PurposeIcon size={14} aria-hidden="true" /><span>{label}</span>
          {selected && <Check size={13} className="document-purpose-check" aria-hidden="true" />}
        </button>;
      })}
    </div>}
  </div>;
}
