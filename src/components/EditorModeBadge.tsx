import { Workflow, PencilRuler } from 'lucide-react';
import type { EditorMode } from '@/lib/shared/types';
import './EditorModeBadge.css';

export default function EditorModeBadge({ mode, compact = false }: { mode: EditorMode; compact?: boolean }) {
  const Icon = mode === 'mermaid' ? Workflow : PencilRuler;
  const label = mode === 'mermaid' ? 'Mermaid' : 'Excalidraw';
  return <span className={`editor-mode-badge${compact ? ' is-compact' : ' editor-project-mode'}`} data-mode={mode} title={compact ? undefined : label}>
    <Icon size={compact ? 14 : 17} aria-hidden="true" />
    <span>{label}</span>
  </span>;
}
