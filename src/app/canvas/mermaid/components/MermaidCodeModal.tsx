"use client";

import CodeResponseDialog from "@/components/CodeResponseDialog";
import { useLanguage } from "@/components/LanguageProvider";

interface MermaidCodeModalProps {
  open: boolean;
  code: string;
  copied: boolean;
  onClose: () => void;
  onCopy: () => void;
}

export function MermaidCodeModal({ open, code, onClose }: MermaidCodeModalProps) {
  const { locale } = useLanguage();
  return open ? <CodeResponseDialog code={code} language="Mermaid" durationMs={0} onClose={onClose}
    title={locale === 'en' ? 'Mermaid source' : 'Mermaid 源码'} followOutput={false}/> : null;
}
